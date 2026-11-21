// The models (ADR-06, PLT-01, PRV-07). On iOS the on-device model is Apple's Foundation Models
// SystemLanguageModel, called directly: firebase-ios-sdk 13.2 (the newest release) has no on-device
// or hybrid inference. Firebase AI Logic is the private cloud backup only, through
// FirebaseAI.geminiLanguageModel (iOS 27+), with the person's consent and the Remote Config kill
// switch off. Both answer the judge through the same tools and the recordVerdicts output channel,
// so every reply is `JudgeReply.tool(args:)` and passes the fail-closed validator. Lens, interview
// and Trial Q&A use guided generation (@Generable readings) and never leave the device.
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
}

struct JudgeTimeout: Error {}

/// The Privacy Dial as the inference mode (PRV-01): Device only never reaches the cloud; the backup
/// needs consent, an unavailable device model and the kill switch off. Every call is bounded by
/// `judge_timeout_ms`, and every failure is an error reply (questions stay unknown), never a guess.
struct JudgeRouter: JudgePort {
    let backend: JudgeBackend
    let config: ConfigPort
    let clock: Clock

    func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode) async -> JudgeResult {
        let s = config.settings()
        let (route, fallback) = routeJudge(mode: mode, cloudEnabled: s.cloudBackupEnabled, device: backend.availability())
        let source: InferenceSource
        switch route {
        case .none(let why): return JudgeResult(reply: .error(.sdk), source: nil, fallback: why)
        case .device: source = .ON_DEVICE
        case .cloud: source = .IN_CLOUD
        }
        _ = JudgePromptVariant.of(s.judgePromptVersion) // one variant ships today: judge-1
        let today = clock.today()
        let started = Date()
        let ms = { Int(Date().timeIntervalSince(started) * 1000) }
        do {
            let args = try await withTimeout(milliseconds: s.judgeTimeoutMs) {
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

// MARK: - The real backends

func systemAvailability() -> ModelAvailability {
    switch SystemLanguageModel.default.availability {
    case .available: return .available
    case .unavailable(.modelNotReady): return .downloading
    case .unavailable(.appleIntelligenceNotEnabled): return .notEnabled
    case .unavailable(.deviceNotEligible): return .notEligible
    default: return .unavailable
    }
}

struct AppleJudgeBackend: JudgeBackend {
    let egress: Egress
    func availability() -> ModelAvailability { systemAvailability() }

    func onDevice(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String) async throws -> JSONValue? {
        let sink = VerdictSink()
        let session = LanguageModelSession(model: SystemLanguageModel.default, tools: judgeTools(summary, today: today, sink: sink))
        _ = try await session.respond(to: buildJudgeToolPrompt(summary, batch))
        await egress.ledger.append(NewLedgerEntry(host: "this device", purpose: .MODEL_ON_DEVICE, bytesOut: 0, bytesIn: 0, dataClass: .NONE, carriesPatientData: false))
        return sink.payload
    }

    func inCloud(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String, model: String) async throws -> JSONValue? {
        let sink = VerdictSink()
        try await egress.cloudJudge(summary, prompt: buildJudgeToolPrompt(summary, batch), model: model, tools: judgeTools(summary, today: today, sink: sink))
        return sink.payload
    }
}

/// Always on the device (Lens, interview, Trial Q&A): never falls back to the cloud.
struct AppleDeviceModel: DeviceModelPort {
    let ledger: LedgerPort

    func availability() async -> ModelAvailability { systemAvailability() }

    func prewarm() async {
        guard systemAvailability() == .available else { return }
        LanguageModelSession(model: SystemLanguageModel.default).prewarm()
    }

    func generate(_ task: DeviceTask, _ prompt: String) async throws -> JSONValue {
        guard systemAvailability() == .available else { throw CloudUnavailable() }
        let session = LanguageModelSession(model: SystemLanguageModel.default)
        let out: JSONValue
        switch task {
        case .lens: out = try await session.respond(to: prompt, generating: LensReading.self).content.json
        case .interview: out = try await session.respond(to: prompt, generating: InterviewReply.self).content.json
        case .qa: out = try await session.respond(to: prompt, generating: QaReply.self).content.json
        case .crossroads: out = try await session.respond(to: prompt, generating: NarrativeReply.self).content.json
        case .afterVisit: out = try await session.respond(to: prompt, generating: AvsReply.self).content.json
        // Results Before the Call: a report's sentences, copied; the caller quote-checks every one.
        case .narrative: out = try await session.respond(to: prompt, generating: ReportNarrativeReply.self).content.json
        case .pulse: out = try await session.respond(to: prompt, generating: PulseTextReading.self).content.json
        }
        await ledger.append(NewLedgerEntry(host: "this device", purpose: .MODEL_ON_DEVICE, bytesOut: 0, bytesIn: 0, dataClass: .NONE, carriesPatientData: false))
        return out
    }
}
