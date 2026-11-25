// The screening orchestrator: rules settle what they can first, every verdict keeps its source, and
// with the cloud backup on what a device answered badly is asked again in the cloud (mirror
// apps/web/src/application/patient/screening.test.ts).
import Foundation
@testable import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

enum Screening {
    /// The core fixtures (NCT + digits only), as the web's screening tests use.
    static let programs: [CriteriaProgram] = {
        let dir = Files.conformance.appendingPathComponent("fixtures")
        return try! FileManager.default.contentsOfDirectory(atPath: dir.path)
            .filter { $0.range(of: #"^NCT\d+\.json$"#, options: .regularExpression) != nil }.sorted()
            .map { try! JSONDecoder().decode(CriteriaProgram.self, from: Data(contentsOf: dir.appendingPathComponent($0))) }
    }()
    static let facts: Facts = factsFromJSON(RecordsJSON.parse(Files.text("fixtures/personas/rosa.json"))?["facts"]?.objectValue ?? [:])
    static let now = "2026-11-15"

    static func run(
        _ judge: JudgePort, mode: PrivacyMode, programs: [CriteriaProgram] = programs, verdicts: Verdicts = [:]
    ) async throws -> ScreeningOutput {
        try await runScreening(facts: facts, programs: programs, profile: nil, verdicts: verdicts, now: now, mode: { mode }, judge: judge)
    }
}

/// A judge that answers every question, citing its known facts (Unknown when it can cite none).
final class AnsweringJudge: JudgePort, @unchecked Sendable {
    let verdict: Verdict
    let source: InferenceSource
    var rung: JudgeRung?
    /// What the first (not cloud-only) call returns instead, when set: a device answering badly.
    var deviceReply: JudgeReply?
    private(set) var asked: [String] = []
    private(set) var cloudCalls = 0
    private(set) var options: [JudgeOptions] = []
    /// The on-device audit's answer to each question, when set (nil: this judge has no audit).
    var auditAnswer: ((JudgeQuestion) -> JudgeResult)?
    private(set) var audits: [JudgeQuestion] = []
    /// A family host's own audit readings sent with its answers: a verdict for every question, ""
    /// for none at all, nil for a host that ran no audit.
    var familyReading: String?

    init(_ verdict: Verdict, _ source: InferenceSource = .ON_DEVICE) { self.verdict = verdict; self.source = source }

    func audit(_ s: DeidentifiedSummary, _ q: JudgeQuestion) async -> JudgeResult? {
        guard let auditAnswer else { return nil }
        audits.append(q)
        return auditAnswer(q)
    }

    func judge(_ s: DeidentifiedSummary, _ b: JudgeBatch, _ m: PrivacyMode) async -> JudgeResult {
        await judge(s, b, m, options: JudgeOptions())
    }

    func judge(_ s: DeidentifiedSummary, _ b: JudgeBatch, _ m: PrivacyMode, options o: JudgeOptions) async -> JudgeResult {
        options.append(o)
        asked += b.questions.map(\.qhash)
        if o.cloud {
            cloudCalls += 1
            return JudgeResult(reply: reply(s, b), source: .IN_CLOUD)
        }
        if let deviceReply { return JudgeResult(reply: deviceReply, source: .ON_DEVICE, rung: rung) }
        let readings = familyReading.map { v in
            v.isEmpty ? [:] : Dictionary(b.questions.map { ($0.qhash, JudgeReply.text(#"{"value":"x","check":"x","verdict":"\#(v)"}"#)) }, uniquingKeysWith: { a, _ in a })
        }
        return JudgeResult(reply: reply(s, b), source: source, rung: rung, audits: readings)
    }

    private func reply(_ s: DeidentifiedSummary, _ b: JudgeBatch) -> JudgeReply {
        var labelOf: [String: String] = [:]
        for l in s.lines where !l.unknown { labelOf[l.factId] = l.label }
        let items: [JSONValue] = b.questions.map { q in
            let cite = q.facts.compactMap { labelOf[$0] }
            return ["id": .string(q.label), "verdict": .string(cite.isEmpty ? "UNKNOWN" : verdict.rawValue), "facts": .array(cite.map(JSONValue.string))]
        }
        return .text(RecordsJSON.text(.array(items)))
    }
}

struct NoModelJudge: JudgePort {
    func judge(_ s: DeidentifiedSummary, _ b: JudgeBatch, _ m: PrivacyMode) async -> JudgeResult { JudgeResult(reply: .error(.sdk), source: nil) }
}

@Suite struct SettledScreeningTests {
    static let ecogQhash = "sha256:settle-ecog-0-2"
    static let question = "The patient has an ECOG performance status of 0-2, or a Lansky or Karnofsky performance status of at least 50%."
    static let withEcogQuestion: [CriteriaProgram] = Screening.programs.map { p in
        guard p.nctId == "NCT99000002" else { return p }
        return p.with(soft: p.soft + [SoftQuestion(
            id: "s9", kind: .inclusion, span: "ECOG 0-2, or Lansky/Karnofsky >= 50%", question: question, plainQuestion: question,
            facts: ["ecog"], qhash: ecogQhash)])
    }

    @Test func answersThemByRulesBeforeAnyModelCallAndReportsWhich() async throws {
        let judge = AnsweringJudge(.unknown)
        let out = try await Screening.run(judge, mode: .DEVICE_ONLY, programs: Self.withEcogQuestion)
        #expect(out.verdicts[Self.ecogQhash] == .applies)
        #expect(!judge.asked.contains(Self.ecogQhash) && !judge.asked.isEmpty)
        #expect(out.settledByRules == [Self.ecogQhash] && out.stats.settledByRules == 1)
        #expect(out.stats.questions == judge.asked.count)
        #expect(out.sources[Self.ecogQhash] == .RULES)
    }

    @Test func settlesThemEvenWhenNoModelIsAvailable() async throws {
        let out = try await Screening.run(NoModelJudge(), mode: .DEVICE_ONLY, programs: Self.withEcogQuestion)
        #expect(out.stats.rulesOnly)
        #expect(out.verdicts == [Self.ecogQhash: .applies])
    }

    @Test func settlesACachedUnknownButNeverARealAnswer() async throws {
        let out = try await Screening.run(AnsweringJudge(.unknown), mode: .DEVICE_ONLY, programs: Self.withEcogQuestion, verdicts: [Self.ecogQhash: .unknown])
        #expect(out.verdicts[Self.ecogQhash] == .applies && out.settledByRules == [Self.ecogQhash])
        #expect(out.sources[Self.ecogQhash] == .RULES)
        let kept = try await Screening.run(
            AnsweringJudge(.unknown), mode: .DEVICE_ONLY, programs: Self.withEcogQuestion, verdicts: [Self.ecogQhash: .doesNotApply])
        #expect(kept.verdicts[Self.ecogQhash] == .doesNotApply && kept.settledByRules.isEmpty && kept.sources[Self.ecogQhash] == nil)
    }
}

@Suite struct HybridRetryTests {
    @Test func asksTheCloudAgainForWhatTheDeviceAnsweredBadlyWhenTheBackupIsOn() async throws {
        let judge = AnsweringJudge(.applies)
        judge.deviceReply = .text("not json")
        let out = try await Screening.run(judge, mode: .CLOUD_BACKUP)
        #expect(out.stats.questions > 0)
        #expect(out.stats.retriedInCloud == out.stats.questions && out.stats.judgedInCloud == out.stats.questions)
        #expect(Set(out.sources.values) == [.IN_CLOUD])
        #expect(!out.verdicts.isEmpty)
    }

    @Test func neverRetriesInTheCloudWithDeviceOnly() async throws {
        let judge = AnsweringJudge(.applies)
        judge.deviceReply = .text("not json")
        let out = try await Screening.run(judge, mode: .DEVICE_ONLY)
        #expect(out.stats.retriedInCloud == nil && judge.cloudCalls == 0)
        #expect(judge.options.allSatisfy { !$0.cloud })
    }

    @Test func aGoodDeviceAnswerIsNeverAskedAgain() async throws {
        let judge = AnsweringJudge(.applies)
        let out = try await Screening.run(judge, mode: .CLOUD_BACKUP)
        #expect(out.stats.judgedOnDevice == out.stats.questions && out.stats.questions > 0)
        // Every answer the device gave passed the checks, or it could not tell from unknown facts.
        #expect(out.stats.retriedInCloud == nil && judge.cloudCalls == 0)
    }

    @Test func aJudgeWithoutACloudPathRetriesNothing() async throws {
        let judge = FakeJudge()
        let out = try await Screening.run(judge, mode: .CLOUD_BACKUP)
        #expect(out.stats.retriedInCloud == nil && out.stats.judgedInCloud == 0)
    }

    @Test func labelsEachVerdictWithTheDeviceThatAnsweredIt() async throws {
        let out = try await Screening.run(AnsweringJudge(.applies), mode: .DEVICE_ONLY)
        #expect(!out.sources.isEmpty && Set(out.sources.values) == [.ON_DEVICE])
        let family = AnsweringJudge(.applies)
        family.rung = .FAMILY_DEVICE
        let viaFamily = try await Screening.run(family, mode: .DEVICE_ONLY)
        #expect(Set(viaFamily.sources.values) == [.FAMILY_DEVICE])
        #expect(viaFamily.stats.judgedOnFamily == viaFamily.stats.questions && viaFamily.stats.judgedOnDevice == 0)
    }
}

/// An audit that answers every question with `verdict`, from `source` (nil: not on the device).
func auditReply(_ verdict: String, _ source: InferenceSource? = .ON_DEVICE) -> (JudgeQuestion) -> JudgeResult {
    { _ in JudgeResult(reply: .text(#"{"value":"x","check":"x","verdict":"\#(verdict)"}"#), source: source) }
}

@Suite struct OnDeviceAuditTests {
    @Test func keepsADeviceAnswerTheAuditConfirmsAskingOneQuestionAtATime() async throws {
        let plain = try await Screening.run(AnsweringJudge(.applies), mode: .DEVICE_ONLY)
        let judge = AnsweringJudge(.applies)
        judge.auditAnswer = auditReply("TRUE")
        let out = try await Screening.run(judge, mode: .DEVICE_ONLY)
        #expect(out.verdicts == plain.verdicts)
        #expect(plain.verdicts.values.filter { $0 != .unknown }.count > 0)
        #expect(judge.audits.count == out.stats.audited && out.stats.auditDropped == 0)
        // One question per audit call, each one a definite device answer.
        #expect(judge.audits.allSatisfy { !$0.question.isEmpty && plain.verdicts[$0.qhash] == .applies })
        #expect(plain.stats.audited == nil)
    }

    @Test func turnsAnAnswerTheAuditContradictsIntoUnknown() async throws {
        let judge = AnsweringJudge(.applies)
        judge.auditAnswer = auditReply("FALSE")
        let out = try await Screening.run(judge, mode: .DEVICE_ONLY)
        #expect((out.stats.audited ?? 0) > 0 && out.stats.auditDropped == out.stats.audited)
        #expect(out.verdicts.values.allSatisfy { $0 == .unknown })
    }

    @Test func neverCachesAnAnswerWhoseAuditDidNotRunOnTheDevice() async throws {
        let judge = AnsweringJudge(.applies)
        judge.auditAnswer = auditReply("TRUE", nil)
        let out = try await Screening.run(judge, mode: .DEVICE_ONLY)
        #expect((out.stats.audited ?? 0) > 0 && out.stats.auditDropped == out.stats.audited)
        #expect(!out.verdicts.values.contains(.applies))
    }

    @Test func sendsWhatTheAuditDroppedToTheCloudWhenTheBackupIsOn() async throws {
        let judge = AnsweringJudge(.applies)
        judge.auditAnswer = auditReply("FALSE")
        let out = try await Screening.run(judge, mode: .CLOUD_BACKUP)
        #expect((out.stats.auditDropped ?? 0) > 0)
        #expect((out.stats.retriedInCloud ?? 0) >= (out.stats.auditDropped ?? 0))
        #expect(Set(out.sources.values).contains(.IN_CLOUD))
    }

    @Test func doesNotAuditCloudAnswers() async throws {
        let judge = AnsweringJudge(.applies, .IN_CLOUD)
        judge.auditAnswer = auditReply("FALSE")
        let out = try await Screening.run(judge, mode: .CLOUD_BACKUP)
        #expect(judge.audits.isEmpty && out.stats.audited == nil)
    }

    @Test func keepsAFamilyAnswerItsHostsAuditConfirmsWithoutAskingThisDevice() async throws {
        let judge = AnsweringJudge(.applies)
        judge.rung = .FAMILY_DEVICE
        judge.familyReading = "TRUE"
        judge.auditAnswer = auditReply("FALSE")
        let out = try await Screening.run(judge, mode: .DEVICE_ONLY)
        #expect((out.stats.audited ?? 0) > 0 && out.stats.auditDropped == 0)
        #expect(judge.audits.isEmpty, "this device's model is never asked about a family answer")
        #expect(out.verdicts.values.contains(.applies))
    }

    @Test func aFamilyAnswerItsHostsAuditContradictsOrLeftUnreadBecomesUnknown() async throws {
        let no = AnsweringJudge(.applies)
        no.rung = .FAMILY_DEVICE
        no.familyReading = "FALSE"
        let a = try await Screening.run(no, mode: .DEVICE_ONLY)
        #expect((a.stats.audited ?? 0) > 0 && a.stats.auditDropped == a.stats.audited)
        #expect(!no.asked.contains { a.verdicts[$0] == .applies })
        let unread = AnsweringJudge(.applies)
        unread.rung = .FAMILY_DEVICE
        unread.familyReading = ""
        let b = try await Screening.run(unread, mode: .DEVICE_ONLY)
        #expect(b.stats.auditDropped == b.stats.audited)
        #expect(!unread.asked.contains { b.verdicts[$0] == .applies })
    }

    @Test func doesNotAuditAFamilyDevicesAnswers() async throws {
        let judge = AnsweringJudge(.applies)
        judge.rung = .FAMILY_DEVICE
        judge.auditAnswer = auditReply("FALSE")
        let out = try await Screening.run(judge, mode: .DEVICE_ONLY)
        #expect(judge.audits.isEmpty && out.stats.audited == nil)
        #expect(out.verdicts.values.contains(.applies))
    }
}

@Suite struct NeedsCloudRetryTests {
    let summary = try! summarize(Screening.facts, "2026-11-15")
    var known: String { summary.lines.first { !$0.unknown }?.factId ?? "" }
    var unknownFact: String { summary.lines.first { $0.unknown }?.factId ?? "" }
    func q(_ facts: [String]) -> JudgeQuestion { JudgeQuestion(label: "q1", qhash: "h", question: "Q?", facts: facts) }
    func v(_ reason: ValidationReason, _ verdict: Verdict = .unknown) -> ValidatedVerdict {
        ValidatedVerdict(label: "q1", qhash: "h", verdict: verdict, reason: reason, facts: [], cacheable: true)
    }

    @Test func keepsAcceptedAnswers() { #expect(!needsCloudRetry(v(.accepted, .applies), q([known]), summary)) }

    @Test func retriesAnythingTheValidatorRejectedOrAMissingAnswer() {
        #expect(needsCloudRetry(v(.uncited), q([known]), summary))
        #expect(needsCloudRetry(nil, q([known]), summary))
    }

    @Test func retriesUnknownOnlyWhenEveryFactTheQuestionNeedsIsKnown() {
        #expect(!known.isEmpty && !unknownFact.isEmpty)
        #expect(needsCloudRetry(v(.modelUnknown), q([known]), summary))
        #expect(!needsCloudRetry(v(.modelUnknown), q([known, unknownFact]), summary))
        #expect(!needsCloudRetry(v(.modelUnknown), q([]), summary))
    }
}

@MainActor final class CountingRouter: JudgeRouting {
    var routed = 0
    var handlesDemoPack: Bool { false }
    func route(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode, local: JudgePort) async -> JudgeResult {
        routed += 1
        return await local.judge(summary, batch, mode)
    }
}

@MainActor @Suite struct RoutedJudgeTests {
    @Test func aHybridRetrySkipsTheFamilyLadderAndGoesToTheLocalJudgesCloud() async throws {
        let router = CountingRouter()
        let local = AnsweringJudge(.applies)
        let judge = RoutedJudge(router: router, local: local)
        let summary = try summarize(Screening.facts, Screening.now)
        let batch = JudgeBatch(questions: [JudgeQuestion(label: "q1", qhash: "h", question: "Q?", facts: ["ecog"])])
        let retry = await judge.judge(summary, batch, .CLOUD_BACKUP, options: JudgeOptions(cloud: true))
        #expect(retry.source == .IN_CLOUD && router.routed == 0 && local.cloudCalls == 1)
        let plain = await judge.judge(summary, batch, .CLOUD_BACKUP)
        #expect(plain.source == .ON_DEVICE && router.routed == 1)
    }

    @Test func theAuditSkipsTheFamilyLadderAndRunsOnTheLocalJudge() async throws {
        let router = CountingRouter()
        let local = AnsweringJudge(.applies)
        local.auditAnswer = auditReply("TRUE")
        let judge = RoutedJudge(router: router, local: local)
        let summary = try summarize(Screening.facts, Screening.now)
        let q = JudgeQuestion(label: "q1", qhash: "h", question: "Q?", facts: ["ecog"])
        let a = await judge.audit(summary, q)
        #expect(a?.source == .ON_DEVICE && router.routed == 0 && local.audits == [q])
        let none = await RoutedJudge(router: router, local: AnsweringJudge(.applies)).audit(summary, q)
        #expect(none == nil)
    }
}
