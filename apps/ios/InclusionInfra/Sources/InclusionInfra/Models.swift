// The models (ADR-06, PLT-01, PRV-07; AILogic.swift): one Foundation Models LanguageModelSession, on
// Apple's on-device SystemLanguageModel (Foundation Models, not Firebase) or on Firebase AI Logic's
// GeminiLanguageModel (the private cloud backup, iOS 27+, with the person's consent and the Remote
// Config kill switch off). The SDK has no hybrid mode, so the app picks the model itself. Both answer the judge through the same tools and the recordVerdicts output
// channel, so every reply is `JudgeReply.tool(args:)` and passes the fail-closed validator. Every
// DeviceTask uses guided generation (@Generable readings) in ONLY_ON_DEVICE mode.
import Foundation
import FoundationModels
import InclusionApplication
import InclusionDomain
import InclusionRecords

// MARK: - Tools (PLT-01)

/// Collects recordVerdicts' arguments: the structured output channel.
final class VerdictSink: @unchecked Sendable {
    private let lock = NSLock()
    private var items: [(id: String, verdict: String, facts: [String])] = []
    private var called = false
    func add(_ xs: [(id: String, verdict: String, facts: [String])]) { lock.lock(); called = true; items += xs; lock.unlock() }
    /// nil when the model never called recordVerdicts (the validator then fails closed).
    var payload: JSONValue? {
        lock.lock(); defer { lock.unlock() }
        // Explicitly .none: JSONValue is ExpressibleByNilLiteral, so a bare nil here would be JSON null.
        return called ? .some(JudgeTools.verdictsPayload(items)) : .none
    }
}

struct RecordVerdictsTool: Tool {
    let sink: VerdictSink
    let name = JudgeTools.recordVerdicts
    let description = "Records your answer for every question. Call it once, when you are done, with one entry per question."

    @Generable struct Entry {
        @Guide(description: "The question id, like q1") var id: String
        @Guide(description: "APPLIES, DOES_NOT_APPLY or UNKNOWN", .anyOf(JudgeTools.verdictValues)) var verdict: String
        @Guide(description: "The F numbers of the facts you used, like F12") var facts: [String]
    }

    @Generable struct Arguments {
        @Guide(description: "One entry per question") var verdicts: [Entry]
    }

    func call(arguments: Arguments) async throws -> String {
        sink.add(arguments.verdicts.map { ($0.id, $0.verdict, $0.facts) })
        return "Recorded \(arguments.verdicts.count) answers."
    }
}

struct LookUpFactTool: Tool {
    let summary: DeidentifiedSummary
    let name = JudgeTools.lookUpFact
    let description = "Returns one of the patient's facts by its F number, like F12."
    @Generable struct Arguments { @Guide(description: "The F number, like F12") var id: String }
    func call(arguments: Arguments) async throws -> String { JudgeTools.lookUpFact(summary, arguments.id) }
}

struct LatestLabTool: Tool {
    let summary: DeidentifiedSummary
    let name = JudgeTools.latestLab
    let description = "Returns the latest value of a lab or function test (like ANC, platelets, LVEF or ECOG) and how old it is."
    @Generable struct Arguments { @Guide(description: "The lab's name, like platelets") var name: String }
    func call(arguments: Arguments) async throws -> String { JudgeTools.latestLab(summary, arguments.name) }
}

struct DaysSinceTool: Tool {
    let today: String
    let name = JudgeTools.daysSince
    let description = "Counts the whole days from a date to today."
    @Generable struct Arguments { @Guide(description: "A date as YYYY-MM-DD") var date: String }
    func call(arguments: Arguments) async throws -> String { JudgeTools.daysSince(arguments.date, today: today) }
}

/// The tools for one batch. They read only the de-identified summary and today's date.
func judgeTools(_ summary: DeidentifiedSummary, today: String, sink: VerdictSink) -> [any Tool] {
    [RecordVerdictsTool(sink: sink), LookUpFactTool(summary: summary), LatestLabTool(summary: summary), DaysSinceTool(today: today)]
}

// MARK: - Guided generation readings (Lens, interview, Trial Q&A)

@Generable struct LensFactReading {
    @Guide(description: "The fact id", .anyOf(LENS_FACTS)) var id: String
    @Guide(description: "The value, exactly as allowed for that fact") var value: String
    @Guide(description: "The exact words from the report that state it") var quote: String
}

@Generable struct LensReading {
    @Guide(description: "Each fact the report states; empty if none") var facts: [LensFactReading]
}

@Generable struct InterviewReply {
    @Guide(description: "The value from the allowed list, or an empty string if the answer is not clear") var value: String
    @Guide(description: "The exact words from the answer that state the value") var quote: String
}

/// Hearth: a family member's judge batch answered on this device (the requester validates it).
@Generable struct RelayVerdict {
    @Guide(description: "The question id, like q1") var id: String
    @Guide(description: "The verdict", .anyOf(["APPLIES", "DOES_NOT_APPLY", "UNKNOWN"])) var verdict: String
    @Guide(description: "The facts cited, exactly as the prompt lists them; empty for UNKNOWN") var facts: [String]
}

@Generable struct RelayJudgeReply {
    @Guide(description: "One verdict per question") var verdicts: [RelayVerdict]
}

extension RelayJudgeReply {
    var json: JSONValue {
        .array(verdicts.map { ["id": .string($0.id), "verdict": .string($0.verdict), "facts": .array($0.facts.map(JSONValue.string))] })
    }
}

/// The on-device audit's reading (the domain's auditResponseSchema as guided generation): the model
/// copies the fact value and compares it before it answers; only `verdict` is used.
@Generable struct AuditReading {
    @Guide(description: "The fact value the statement depends on, copied from the facts") var value: String
    @Guide(description: "The value compared with the statement: units, at least vs more than, equal values, months vs days") var check: String
    @Guide(description: "TRUE if the facts prove the statement, FALSE if they disprove it, otherwise UNKNOWN", .anyOf(auditVerdictValues)) var verdict: String
}

extension AuditReading {
    var json: JSONValue { ["value": .string(value), "check": .string(check), "verdict": .string(verdict)] }
}

@Generable struct QaReply {
    @Guide(description: "Whether the sentences answer the question") var found: Bool
    @Guide(description: "One to three short, plain sentences, or empty") var answer: String
    @Guide(description: "The ids of the sentences used, like S3") var cites: [String]
}

/// Crossroads narrative: sentences written from the comparison table, each citing its cells.
@Generable struct NarrativeReply {
    @Generable struct Sentence {
        @Guide(description: "One short, plain sentence about the table") var text: String
        @Guide(description: "The ids of the table cells used, like A.closed") var cites: [String]
    }
    @Guide(description: "Two to five sentences") var sentences: [Sentence]
}

extension NarrativeReply {
    var json: JSONValue { ["sentences": .array(sentences.map { ["text": .string($0.text), "cites": .array($0.cites.map(JSONValue.string))] })] }
}

/// Visit Loop: the agenda's lines, reworded on the device; the caller keeps only faithful ones.
@Generable struct AgendaPolishReply {
    @Generable struct Item {
        @Guide(description: "The line's id, exactly as given in brackets") var id: String
        @Guide(description: "The line, reworded, keeping every number, date, trial ID and name") var text: String
    }
    @Guide(description: "One item per line") var items: [Item]
}

extension AgendaPolishReply {
    var json: JSONValue { ["items": .array(items.map { ["id": .string($0.id), "text": .string($0.text)] })] }
}

// Visit Loop: an After-Visit Summary in three fact groups, each item with its exact words.
@Generable struct AvsAnswerReading {
    @Guide(description: "The fact id from the allowed list") var id: String
    @Guide(description: "The value, exactly as allowed for that fact") var value: String
    @Guide(description: "The exact words from the summary that state it") var quote: String
}

@Generable struct AvsMedicationReading {
    @Guide(description: "The medicine's name as written") var name: String
    @Guide(description: "Whether it is to start, started today, continuing or stopped", .anyOf(["PLANNED", "NEW", "CURRENT", "STOPPED"])) var status: String
    @Guide(description: "The exact words from the summary that state it") var quote: String
}

@Generable struct AvsProcedureReading {
    @Guide(description: "The kind of test or procedure", .anyOf(PROCEDURE_KINDS)) var kind: String
    @Guide(description: "The exact words from the summary that plan it") var quote: String
}

@Generable struct AvsReply {
    @Guide(description: "Answers to the allowed facts; empty if none") var answers: [AvsAnswerReading]
    @Guide(description: "Every medicine it names; empty if none") var medications: [AvsMedicationReading]
    @Guide(description: "Planned tests or procedures; empty if none") var procedures: [AvsProcedureReading]
    @Guide(description: "The next visit date as YYYY-MM-DD, or an empty string") var nextVisitDate: String
    @Guide(description: "The exact words that state the next visit, or an empty string") var nextVisitQuote: String
}

extension AvsReply {
    var json: JSONValue {
        var o: [String: JSONValue] = [
            "answers": .array(answers.map { ["id": .string($0.id), "value": .string($0.value), "quote": .string($0.quote)] }),
            "medications": .array(medications.map { ["name": .string($0.name), "status": .string($0.status), "quote": .string($0.quote)] }),
            "procedures": .array(procedures.map { ["kind": .string($0.kind), "quote": .string($0.quote)] }),
        ]
        if !nextVisitDate.isEmpty { o["nextVisit"] = ["date": .string(nextVisitDate), "quote": .string(nextVisitQuote)] }
        return .object(o)
    }
}

// Results Before the Call: a report's impression and comparison sentences, copied word for word.
@Generable struct ReportNarrativeReply {
    @Guide(description: "Sentences copied word for word from the report's impression, conclusion or diagnosis") var impression: [String]
    @Guide(description: "Sentences copied word for word that compare with an earlier study or say what changed") var comparison: [String]
}

/// Results Before the Call, from a photo: the recognized text of a paper report, copied.
@Generable struct ReportPhotoLab {
    @Guide(description: "The test's name as printed") var name: String
    @Guide(description: "The number as printed") var value: Double
    @Guide(description: "The unit as printed, or an empty string") var unit: String
    @Guide(description: "The low end of the printed reference range, if any") var low: Double?
    @Guide(description: "The high end of the printed reference range, if any") var high: Double?
}

@Generable struct ReportPhotoReply {
    @Guide(description: "The report's title as printed, or an empty string") var title: String
    @Guide(description: "The report date as YYYY-MM-DD, or an empty string") var date: String
    @Guide(description: "Each lab test with its number; empty if none") var labs: [ReportPhotoLab]
    @Guide(description: "Impression sentences copied word for word; empty if none") var impression: [String]
    @Guide(description: "Sentences copied word for word that compare with an earlier study; empty if none") var comparison: [String]
}

extension ReportPhotoReply {
    var json: JSONValue {
        ["title": .string(title), "date": .string(date), "impression": .array(impression.map(JSONValue.string)),
         "comparison": .array(comparison.map(JSONValue.string)),
         "labs": .array(labs.map { l in
             var o: [String: JSONValue] = ["name": .string(l.name), "value": .number(l.value), "unit": .string(l.unit)]
             if let low = l.low { o["low"] = .number(low) }
             if let high = l.high { o["high"] = .number(high) }
             return .object(o)
         })]
    }
}

extension ReportNarrativeReply {
    var json: JSONValue { ["impression": .array(impression.map(JSONValue.string)), "comparison": .array(comparison.map(JSONValue.string))] }
}

@Generable struct PulseItemReading {
    @Guide(description: "The symptom id", .anyOf(pulseSymptoms)) var symptom: String
    @Guide(description: "frequency, severity or interference", .anyOf(pulseAttributes)) var attribute: String
    @Guide(description: "The grade, 1 to 4", .range(1...4)) var value: Int
    @Guide(description: "The exact words from the entry that state it") var quote: String
}

/// Daily Pulse: symptoms graded from the person's own words (each quoted).
@Generable struct PulseTextReading {
    @Guide(description: "Each symptom the entry states; empty if none") var items: [PulseItemReading]
}

extension PulseTextReading {
    var json: JSONValue {
        ["items": .array(items.map { ["symptom": .string($0.symptom), "attribute": .string($0.attribute), "value": .number(Double($0.value)), "quote": .string($0.quote)] })]
    }
}

extension LensReading {
    var json: JSONValue { ["facts": .array(facts.map { ["id": .string($0.id), "value": .string($0.value), "quote": .string($0.quote)] })] }
}

extension InterviewReply {
    var json: JSONValue { ["value": value.trimmingCharacters(in: .whitespaces).isEmpty ? .null : .string(value), "quote": .string(quote)] }
}

extension QaReply {
    var json: JSONValue { ["found": .bool(found), "answer": .string(answer), "cites": .array(cites.map(JSONValue.string))] }
}

// MARK: - The routing core, testable with a fake backend

/// What actually runs a judge batch. Each returns recordVerdicts' arguments, or nil if never called.
protocol JudgeBackend: Sendable {
    func availability() -> ModelAvailability
    func onDevice(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String) async throws -> JSONValue?
    func inCloud(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String, model: String) async throws -> JSONValue?
    /// The on-device audit of one question (Apple's SystemLanguageModel only; there is no cloud audit).
    func audit(_ summary: DeidentifiedSummary, _ question: JudgeQuestion) async throws -> JSONValue
}

struct JudgeTimeout: Error {}

/// On-device calls can be slow on the first prompt (session warm-up) and on long batches, so they get
/// the same 60 s as on the web and Android; `judge_timeout_ms` bounds the cloud path only.
let DEVICE_JUDGE_TIMEOUT_MS = 60_000

/// The Privacy Dial as the inference mode (PRV-01): Device only never reaches the cloud; the backup
/// needs consent, an unavailable device model and the kill switch off. Every call is bounded by
/// `judge_timeout_ms` in the cloud and `deviceTimeoutMs` on the device, and every failure is an
/// error reply (questions stay unknown), never a guess.
struct JudgeRouter: JudgePort {
    let backend: JudgeBackend
    let config: ConfigPort
    let clock: Clock
    var deviceTimeoutMs: Int = DEVICE_JUDGE_TIMEOUT_MS

    func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode) async -> JudgeResult {
        await judge(summary, batch, mode, options: JudgeOptions())
    }

    /// `options.cloud` is the hybrid retry (ONLY_IN_CLOUD): only ever a CLOUD_BACKUP call with the
    /// kill switch off; otherwise nothing answers and the questions keep the device's answers.
    func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode, options: JudgeOptions) async -> JudgeResult {
        let s = config.settings()
        let source: InferenceSource
        var fallback = RouteFallback.none
        if options.cloud {
            guard mode == .CLOUD_BACKUP else { return JudgeResult(reply: .error(.sdk), source: nil, fallback: .unavailable) }
            guard s.cloudBackupEnabled else { return JudgeResult(reply: .error(.sdk), source: nil, fallback: .disabled) }
            source = .IN_CLOUD
        } else {
            let (route, why) = routeJudge(mode: mode, cloudEnabled: s.cloudBackupEnabled, device: backend.availability())
            fallback = why
            switch route {
            case .none(let why): return JudgeResult(reply: .error(.sdk), source: nil, fallback: why)
            case .device: source = .ON_DEVICE
            case .cloud: source = .IN_CLOUD
            }
        }
        _ = JudgePromptVariant.of(s.judgePromptVersion) // one variant ships today: judge-1
        let today = clock.today()
        let started = Date()
        let ms = { Int(Date().timeIntervalSince(started) * 1000) }
        do {
            let args = try await withTimeout(milliseconds: source == .ON_DEVICE ? deviceTimeoutMs : s.judgeTimeoutMs) {
                source == .ON_DEVICE ? try await backend.onDevice(summary, batch, today: today)
                    : try await backend.inCloud(summary, batch, today: today, model: s.judgeCloudModel)
            }
            return JudgeResult(reply: .tool(args: args ?? .null), source: source, fallback: fallback, latencyMs: ms())
        } catch is JudgeTimeout {
            return JudgeResult(reply: .error(.timeout), source: nil, fallback: .timeout, latencyMs: ms())
        } catch {
            return JudgeResult(reply: .error(judgeError(error)), source: nil, fallback: fallback, latencyMs: ms())
        }
    }

    /// The audit is a second reading by THIS device's model only: ONLY_ON_DEVICE whatever the dial
    /// says, so it can never reach the cloud, and an error when there is no device model (the
    /// screening then keeps the answer out of the cache). Its prompt, like the judge's, is built only
    /// from the de-identified summary and a public question.
    func audit(_ summary: DeidentifiedSummary, _ question: JudgeQuestion) async -> JudgeResult? {
        let order = inferenceOrder(.onlyOnDevice, deviceAvailable: backend.availability() == .available, cloudAllowed: false)
        guard order == [.ON_DEVICE] else { return JudgeResult(reply: .error(.sdk), source: nil, fallback: .unavailable) }
        let started = Date()
        let ms = { Int(Date().timeIntervalSince(started) * 1000) }
        do {
            let args = try await withTimeout(milliseconds: deviceTimeoutMs) {
                try await backend.audit(summary, question)
            }
            return JudgeResult(reply: .tool(args: args), source: .ON_DEVICE, latencyMs: ms())
        } catch is JudgeTimeout {
            return JudgeResult(reply: .error(.timeout), source: nil, fallback: .timeout, latencyMs: ms())
        } catch {
            return JudgeResult(reply: .error(judgeError(error)), source: nil, latencyMs: ms())
        }
    }
}

func judgeError(_ error: Error) -> JudgeError {
    if let e = error as? LanguageModelSession.GenerationError {
        switch e {
        case .rateLimited: return .quota
        case .concurrentRequests: return .busy
        default: return .sdk
        }
    }
    let text = "\(error)"
    if text.localizedCaseInsensitiveContains("quota") || text.contains("429") { return .quota }
    if text.localizedCaseInsensitiveContains("timeout") || text.localizedCaseInsensitiveContains("timed out") { return .timeout }
    if text.localizedCaseInsensitiveContains("busy") { return .busy }
    return .sdk
}

/// Runs `op`, or throws JudgeTimeout after `milliseconds` (and cancels `op`).
func withTimeout<T: Sendable>(milliseconds: Int, _ op: @escaping @Sendable () async throws -> T) async throws -> T {
    try await withThrowingTaskGroup(of: T.self) { group in
        group.addTask { try await op() }
        group.addTask {
            try await Task.sleep(nanoseconds: UInt64(max(1, milliseconds)) * 1_000_000)
            throw JudgeTimeout()
        }
        defer { group.cancelAll() }
        guard let first = try await group.next() else { throw JudgeTimeout() }
        return first
    }
}

// MARK: - The real backends (Apple's SystemLanguageModel on the device, GeminiLanguageModel in the cloud)

struct AILogicJudgeBackend: JudgeBackend {
    let egress: Egress
    private var device: OnDeviceJudge { OnDeviceJudge(ledger: egress.ledger) }

    func availability() -> ModelAvailability { OnDeviceModel.availability() }

    func onDevice(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String) async throws -> JSONValue? {
        try await device.judge(summary, batch, today: today)
    }

    func inCloud(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String, model: String) async throws -> JSONValue? {
        let sink = VerdictSink()
        try await egress.cloudJudge(summary, prompt: buildJudgeToolPrompt(summary, batch), model: model, tools: judgeTools(summary, today: today, sink: sink))
        return sink.payload
    }

    func audit(_ summary: DeidentifiedSummary, _ question: JudgeQuestion) async throws -> JSONValue {
        try await device.audit(summary, question)
    }
}

/// The judge's device half: Apple's on-device model with the judge tools (the answer is
/// recordVerdicts' arguments), and the audit as guided generation, never GeminiLanguageModel. It
/// needs only the ledger, so the on-device evaluation runner (DeviceRunE3) runs exactly this.
struct OnDeviceJudge: Sendable {
    let ledger: LedgerPort

    func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String) async throws -> JSONValue? {
        let sink = VerdictSink()
        _ = try await OnDeviceModel.session(tools: judgeTools(summary, today: today, sink: sink)).respond(to: buildJudgeToolPrompt(summary, batch))
        await ledger.append(onDeviceLedgerEntry)
        return sink.payload
    }

    func audit(_ summary: DeidentifiedSummary, _ question: JudgeQuestion) async throws -> JSONValue {
        let reading = try await OnDeviceModel.session().respond(to: buildAuditPrompt(summary, question), generating: AuditReading.self).content
        await ledger.append(onDeviceLedgerEntry)
        return reading.json
    }
}

/// What runs one device task's guided generation; a fake in tests. It has no cloud method at all.
protocol DeviceGenerator: Sendable {
    func availability() -> ModelAvailability
    func prewarm()
    func generate(_ task: DeviceTask, _ prompt: String) async throws -> JSONValue
}

/// Private text (Lens, interview, Trial Q&A, Crossroads, After-Visit Summary, report narrative,
/// report photo text, Daily Pulse) in the ONLY_ON_DEVICE mode, on Apple's SystemLanguageModel: the
/// order is the device or nothing, so it can never fall back to the cloud. Each answer is on the ledger as
/// answered on this device, with nothing sent.
struct AILogicDeviceModel: DeviceModelPort {
    let generator: DeviceGenerator
    let ledger: LedgerPort
    static let mode = InferenceMode.onlyOnDevice

    func availability() async -> ModelAvailability { generator.availability() }

    func prewarm() async { generator.prewarm() }

    func generate(_ task: DeviceTask, _ prompt: String) async throws -> JSONValue {
        let order = inferenceOrder(Self.mode, deviceAvailable: generator.availability() == .available, cloudAllowed: false)
        guard order == [.ON_DEVICE] else { throw CloudUnavailable() }
        let out = try await generator.generate(task, prompt)
        await ledger.append(onDeviceLedgerEntry)
        return out
    }
}

/// Apple's on-device model in a Foundation Models session, one @Generable reading per task.
struct FoundationModelsGenerator: DeviceGenerator {
    func availability() -> ModelAvailability { OnDeviceModel.availability() }
    func prewarm() { OnDeviceModel.prewarm() }

    func generate(_ task: DeviceTask, _ prompt: String) async throws -> JSONValue {
        let session = OnDeviceModel.session()
        switch task {
        case .lens: return try await session.respond(to: prompt, generating: LensReading.self).content.json
        case .interview: return try await session.respond(to: prompt, generating: InterviewReply.self).content.json
        case .qa: return try await session.respond(to: prompt, generating: QaReply.self).content.json
        case .crossroads: return try await session.respond(to: prompt, generating: NarrativeReply.self).content.json
        case .afterVisit: return try await session.respond(to: prompt, generating: AvsReply.self).content.json
        // Results Before the Call: a report's sentences, copied; the caller quote-checks every one.
        case .narrative: return try await session.respond(to: prompt, generating: ReportNarrativeReply.self).content.json
        // A photographed report's recognized text, copied; the caller checks it against the text.
        case .reportPhoto: return try await session.respond(to: prompt, generating: ReportPhotoReply.self).content.json
        case .pulse: return try await session.respond(to: prompt, generating: PulseTextReading.self).content.json
        // Hearth: a relayed judge batch, answered here for a family member (ONLY_ON_DEVICE).
        case .relayJudge: return try await session.respond(to: prompt, generating: RelayJudgeReply.self).content.json
        // Visit Loop: the agenda's wording, polished here; the caller validates every line.
        case .agendaPolish: return try await session.respond(to: prompt, generating: AgendaPolishReply.self).content.json
        // Hearth: the audit of a relayed answer, read here for a family member (ONLY_ON_DEVICE).
        case .relayAudit: return try await session.respond(to: prompt, generating: AuditReading.self).content.json
        }
    }
}
