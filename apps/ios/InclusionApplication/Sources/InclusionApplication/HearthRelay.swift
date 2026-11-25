// Hearth inference relay (PRV-14), rung 2 of the privacy ladder, on iOS. A phone without an
// on-device model sends the SAME de-identified judge prompt it would build anyway
// (buildJudgePrompt), sealed to a family device's public key; the reply comes back as `.text` and
// goes through the SAME fail-closed validator as any model reply. A timeout or a refusal stays
// Unknown. Also here: the host port (lending this device's model), the demo laptop's prepared
// answers, and Daily Pulse's red-flag bridge.
import Foundation
import InclusionDomain

// MARK: - Routing judge calls through the ladder (PatientController.judgeRouter)

/// Decides where each judge call runs. PatientController uses it when one is set.
@MainActor public protocol JudgeRouting: AnyObject, Sendable {
    /// The demo's simulated family laptop answers from the demo pack itself (the patient side then
    /// leaves the pack's verdicts to it, so the family rung is really used).
    var handlesDemoPack: Bool { get }
    func route(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode, local: JudgePort) async -> JudgeResult
}

/// The judge PatientController runs: the router's choice, over the local (device or cloud) judge.
public struct RoutedJudge: JudgePort {
    public let router: any JudgeRouting
    public let local: JudgePort
    public init(router: any JudgeRouting, local: JudgePort) { self.router = router; self.local = local }
    public func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode) async -> JudgeResult {
        await router.route(summary, batch, mode, local: local)
    }
    /// A hybrid retry is the cloud rung itself, so it skips the family-device ladder.
    public func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode, options: JudgeOptions) async -> JudgeResult {
        options.cloud ? await local.judge(summary, batch, mode, options: options) : await judge(summary, batch, mode)
    }
    /// The audit is this device's own second reading, so it skips the ladder too (never the cloud;
    /// a family device audits its own answers and sends the readings back with them).
    public func audit(_ summary: DeidentifiedSummary, _ question: JudgeQuestion) async -> JudgeResult? {
        await local.audit(summary, question)
    }
}

// MARK: - Lending this device's model (hosting)

/// Why this device can't lend its AI to the circle; the screen says it plainly.
public enum HostBlock: String, Sendable, CaseIterable {
    case notEligible, notEnabled, downloading, unavailable
    /// The model is here, but nothing on this platform can run another device's judge prompt yet.
    case notSupported
}

public enum HostReadiness: Sendable, Equatable { case ready, cannot(HostBlock) }

/// Runs a relayed judge prompt on this device only (never a cloud model).
public protocol HearthHostPort: Sendable {
    func readiness() async -> HostReadiness
    /// The model's reply text (the requester validates it).
    func answer(_ prompt: String) async throws -> String
    /// One relayed audit prompt read on this device (the audit reading as JSON text); nil: this
    /// host can't audit, so its answers go back unaudited.
    var audit: (@Sendable (String) async throws -> String)? { get }
}

public extension HearthHostPort {
    var audit: (@Sendable (String) async throws -> String)? { nil }
}

/**
 Hosting on iOS goes through the DeviceModelPort (Apple's on-device SystemLanguageModel). A relayed batch
 carries only the judge prompt, not the summary the tool-calling judge reads, so it needs a plain
 text reading of that prompt. `judgeText` is that reading; while the port has none (no on-device
 text task for the judge prompt yet), the device says why it can't lend its AI. The application's
 whole host path (requests, prompts, auto-answer, answers sealed back) is in HearthController.
 The app passes `relayJudgeText(device)`: the prompt runs as DeviceTask.relayJudge, on the device only.
 */
public struct DeviceModelHearthHost: HearthHostPort {
    let device: DeviceModelPort
    let judgeText: (@Sendable (String) async throws -> String)?
    let auditText: (@Sendable (String) async throws -> String)?
    public init(device: DeviceModelPort, judgeText: (@Sendable (String) async throws -> String)? = nil,
                auditText: (@Sendable (String) async throws -> String)? = nil) {
        self.device = device; self.judgeText = judgeText; self.auditText = auditText
    }

    /// The on-device audit of a relayed answer (DeviceTask.relayAudit), when this device has the task.
    public var audit: (@Sendable (String) async throws -> String)? {
        guard let auditText else { return nil }
        let device = self.device
        return { prompt in
            guard await device.availability() == .available else { throw HostUnavailable() }
            return try await auditText(prompt)
        }
    }

    public func readiness() async -> HostReadiness {
        switch await device.availability() {
        case .available: return judgeText == nil ? .cannot(.notSupported) : .ready
        case .downloading: return .cannot(.downloading)
        case .notEnabled: return .cannot(.notEnabled)
        case .notEligible: return .cannot(.notEligible)
        case .unavailable: return .cannot(.unavailable)
        }
    }

    public func answer(_ prompt: String) async throws -> String {
        guard let judgeText, await device.availability() == .available else { throw HostUnavailable() }
        return try await judgeText(prompt)
    }
}

public struct HostUnavailable: Error { public init() {} }

/// The relayed judge prompt read on this device (DeviceTask.relayJudge), as the JSON text the
/// requester's fail-closed validator expects: [{"id","verdict","facts"}].
public func relayJudgeText(_ device: DeviceModelPort) -> @Sendable (String) async throws -> String {
    { prompt in HearthCircle.text(try await device.generate(.relayJudge, prompt)) }
}

/// A relayed audit prompt read on this device (DeviceTask.relayAudit), as the audit reading's JSON
/// text ({"value","check","verdict"}) that the requester's strict reader expects.
public func relayAuditText(_ device: DeviceModelPort) -> @Sendable (String) async throws -> String {
    { prompt in HearthCircle.text(try await device.generate(.relayAudit, prompt)) }
}

// MARK: - The demo's simulated laptop: answers from the prepared demo pack

/**
 A judge reply from prepared verdicts (the public demo pack, computed in advance for the synthetic
 patients), as the web's packReply: each verdict cites the known facts the prompt lists for its
 question; an unknown or missing verdict is UNKNOWN. The requester's validator still checks it all.
 */
public func hearthPackReply(_ prompt: String, _ req: RelayRequest, _ verdictOf: (String) -> Verdict?) -> String {
    let lines = prompt.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
    let unknown = Set(lines.compactMap { l -> String? in
        guard l.range(of: #"^F\d+ \S+=UNKNOWN\b"#, options: .regularExpression) != nil else { return nil }
        return l.split(separator: " ").first.map(String.init)
    })
    var factsOf: [String: [String]] = [:]
    for l in lines {
        guard l.range(of: #"^q[1-5] .*\[facts: [^\]]*\]$"#, options: .regularExpression) != nil,
              let open = l.range(of: "[facts: ", options: .backwards) else { continue }
        let label = String(l.prefix { $0 != " " })
        let list = l[open.upperBound...].dropLast()
        factsOf[label] = list.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty && !unknown.contains($0) }
    }
    let out: [JSONValue] = req.questions.map { q in
        let facts = factsOf[q.label] ?? []
        switch verdictOf(q.qhash) {
        case .applies?, .doesNotApply?:
            let v = verdictOf(q.qhash)!
            return .object(["id": .string(q.label), "verdict": .string(facts.isEmpty ? "UNKNOWN" : v.rawValue), "facts": .array(facts.map(JSONValue.string))])
        default:
            return .object(["id": .string(q.label), "verdict": "UNKNOWN", "facts": []])
        }
    }
    return HearthCircle.text(.array(out))
}

// MARK: - Daily Pulse → Hearth

/// One shared Daily Pulse day: the level shown (nil: none saved) and the worst rating per symptom.
public struct HearthPulseDay: Sendable, Equatable {
    public let date: String, level: String?, worst: [String: Int], temperatureC: Double?
}

/// One check-in as the circle sees it: never the patient's words, a quote or a note.
public func hearthPulseDay(_ c: CheckIn) -> JSONValue {
    var o: [String: JSONValue] = [:]
    if let level = c.triage?.level { o["level"] = .string(level.rawValue) }
    var worst: [String: JSONValue] = [:]
    for s in pulseSymptoms { let n = pulseWorst(c, s); if n > 0 { worst[s] = .number(Double(n)) } }
    o["worst"] = .object(worst)
    if let t = c.temperatureC { o["temperatureC"] = .number(t) }
    return .object(o)
}

/// The last two weeks' days with a check-in, by local date (the newest of a day wins).
public func hearthPulseShare(_ checkins: [CheckIn], today: String) -> [String: JSONValue] {
    let window = Set(lastDays(today, HearthEnvelope.pulseShareDays))
    var newest: [String: CheckIn] = [:]
    for c in checkins where window.contains(c.date) {
        if let prev = newest[c.date], prev.at > c.at { continue }
        newest[c.date] = c
    }
    return newest.mapValues(hearthPulseDay).filter { HearthEnvelope.parsePulseDay($0.value) }
}

/// The shared days as a caregiver reads them, newest first.
public func hearthPulseDays(_ values: [String: JSONValue]) -> [HearthPulseDay] {
    values.compactMap { date, v -> HearthPulseDay? in
        guard HearthEnvelope.parsePulseDay(v), let o = v.objectValue else { return nil }
        let worst = (o["worst"]?.objectValue ?? [:]).compactMapValues { HearthEnvelope.int($0) }
        var t: Double?
        if case .number(let n)? = o["temperatureC"] { t = n }
        return HearthPulseDay(date: date, level: HearthEnvelope.str(o["level"]), worst: worst, temperatureC: t)
    }.sorted { $0.date > $1.date }
}

/**
 Mirrors apps/web/src/application/hearth/PulseAlertBridge.tsx: a newly saved check-in that triages
 RED sends the circle one quiet alert. The first check-in seen in a workspace is the baseline (a
 relaunch or a profile switch never re-alerts), and each saved check-in fires at most once.
 */
public struct PulseAlertBridge: Sendable {
    private var seen: String??
    private var workspace: Int?
    public init() {}

    /// True when this observation is a newly saved RED check-in.
    public mutating func observe(workspace: Int, at: String?, level: TriageLevel?) -> Bool {
        if self.workspace != workspace { self.workspace = workspace; seen = .some(at); return false }
        guard case .some(let previous) = seen else { seen = .some(at); return false }
        guard let at, at != previous else { return false }
        seen = .some(at)
        return level == .RED
    }
}
