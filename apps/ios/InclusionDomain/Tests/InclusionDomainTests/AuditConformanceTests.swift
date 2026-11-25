// The on-device audit (Audit.swift) against the shared vectors in packages/conformance/audit/audit.json,
// which the web writes (apps/web/src/domain/engine/audit.test.ts): the prompt byte for byte, which
// verdicts are audited, how a reply is read and how it combines with the first verdict.
import Foundation
import Testing
@testable import InclusionDomain

private struct AuditFile: Decodable {
    struct Question: Decodable {
        let label, qhash, question: String
        let facts: [String]
        var value: JudgeQuestion { JudgeQuestion(label: label, qhash: qhash, question: question, facts: facts) }
    }
    struct Validated: Decodable {
        let label, qhash: String
        let verdict: Verdict
        let reason: ValidationReason
        let facts: [String]
        let cacheable: Bool
        var value: ValidatedVerdict {
            ValidatedVerdict(label: label, qhash: qhash, verdict: verdict, reason: reason, facts: facts, cacheable: cacheable)
        }
    }
    struct Prompt: Decodable { let question: Question; let prompt: String }
    struct Targets: Decodable { let questions: [Question]; let validated: [Validated]; let expect: [String] }
    struct Reply: Decodable { let name: String; let reply: JudgeReply; let expect: Verdict? }
    struct Combine: Decodable { let name: String; let first: Validated; let audit: Verdict?; let expect: Validated }

    let format: String
    let now: String
    let facts: [String: FactInput]
    let prompts: [Prompt]
    let targets: Targets
    let replies: [Reply]
    let combine: [Combine]
}

private let file: AuditFile = try! ConformanceFiles.decode(
    AuditFile.self, ConformanceFiles.repoRoot.appendingPathComponent("packages/conformance/audit/audit.json"))
private let summary = try! summarize(file.facts, file.now)

@Suite struct AuditConformanceTests {
    @Test func readsTheSharedFile() {
        #expect(file.format == "audit-1")
        #expect(file.prompts.count == 4 && file.replies.count == 12 && file.combine.count == 7)
    }

    @Test func buildsThePromptByteForByte() {
        for p in file.prompts {
            let got = buildAuditPrompt(summary, p.question.value)
            #expect(Array(got.utf8) == Array(p.prompt.utf8), "\(p.question.label)")
        }
    }

    @Test func showsOnlyTheFactsTheQuestionLists() throws {
        let q1 = file.prompts[0].question.value
        let p = buildAuditPrompt(summary, q1)
        let lvef = try #require(summary.lines.first { $0.factId == "lvef_percent" })
        let age = try #require(summary.lines.first { $0.factId == "age_years" })
        #expect(p.contains(lvef.text) && !p.contains(age.text))
        #expect(p.contains("STATEMENT\nThe patient's LVEF is greater than 50%."))
        #expect(buildAuditPrompt(summary, file.prompts[3].question.value).contains("FACTS\n(none)\n"))
    }

    @Test func auditsOnlyAcceptedDefiniteVerdicts() {
        let batch = JudgeBatch(questions: file.targets.questions.map(\.value))
        #expect(auditTargets(file.targets.validated.map(\.value), batch).map(\.qhash) == file.targets.expect)
    }

    @Test func readsRepliesStrictly() {
        for r in file.replies {
            #expect(readAuditReply(r.reply) == r.expect, "\(r.name)")
        }
    }

    @Test func keepsAVerdictOnlyWhenTheAuditAgrees() {
        for c in file.combine {
            #expect(applyAudit(c.first.value, c.audit) == c.expect.value, "\(c.name)")
        }
    }

    @Test func neverCachesAnAnswerWhoseAuditCouldNotBeRead() {
        let first = ValidatedVerdict(label: "q1", qhash: "h", verdict: .doesNotApply, reason: .accepted, facts: ["ecog"], cacheable: true)
        let v = applyAudit(first, nil)
        #expect(v.verdict == .unknown && v.reason == .auditFailed && !v.cacheable && v.facts.isEmpty)
        let d = applyAudit(first, .applies)
        #expect(d.verdict == .unknown && d.reason == .auditDisagreed && d.cacheable)
    }

    @Test func theSchemaListsTheThreeFieldsAndVerdictWords() {
        #expect(auditResponseSchema["required"] == ["value", "check", "verdict"])
        #expect(auditResponseSchema["properties"]?["verdict"]?["enum"] == ["TRUE", "FALSE", "UNKNOWN"])
    }
}
