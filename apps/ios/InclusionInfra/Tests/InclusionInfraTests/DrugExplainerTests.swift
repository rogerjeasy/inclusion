// Visit Loop's public drug explainer, infra side: the same cloud-first route as the test explainer,
// ledgered as public and patient-free under its own purpose.
import Foundation
import InclusionApplication
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionInfra

final class FakeDrugBackend: ExplainerBackend, @unchecked Sendable {
    var device = true
    var cloudTexts: [String] = []
    func deviceAvailable() -> Bool { device }
    func online() -> Bool { true }
    func inCloud(_ prompt: PublicTestPrompt, model: String) async throws -> String { throw CloudUnavailable() }
    func onDevice(_ prompt: PublicTestPrompt) async throws -> String { throw CloudUnavailable() }
    func inCloud(_ prompt: PublicDrugPrompt, model: String) async throws -> String {
        cloudTexts.append(prompt.text)
        return "Capecitabine is a chemotherapy pill that some cancers are treated with."
    }
    func onDevice(_ prompt: PublicDrugPrompt) async throws -> String { "Capecitabine is a chemotherapy medicine taken by mouth." }
}

@Suite struct DrugExplainerTests {
    let table = DrugTable([DrugEntry(name: "capecitabine", rxcui: "194000", aliases: ["xeloda"], classes: ["ANTIMETABOLITE", "CHEMOTHERAPY"])])

    @Test func aDrugQuestionGoesToTheCloudAsPublicTextOnTheRecordFirst() async throws {
        let prompt = try #require(PublicDrugPrompt.make(drug: "capecitabine", language: "en", table: table))
        let b = FakeDrugBackend(), ledger = ExplainerLedger()
        let r = await ExplainerRouter(backend: b, ledger: ledger, config: ExplainerConfig(), cloudAllowed: { true }).explain(prompt, allowCloud: true)
        #expect(r?.source == .IN_CLOUD)
        #expect(b.cloudTexts.first?.contains("RxNorm ingredient: 194000") == true)
        let e = await ledger.entries
        #expect(e.count == 1 && e[0].purpose == .MODEL_PUBLIC_DRUG_EXPLAINER && e[0].dataClass == .PUBLIC && !e[0].carriesPatientData && e[0].bytesOut > 0)
    }

    @Test func aDemoAnswersOnTheDeviceSendingNothing() async throws {
        let prompt = try #require(PublicDrugPrompt.make(drug: "capecitabine", language: "en", table: table))
        let b = FakeDrugBackend(), ledger = ExplainerLedger()
        let r = await ExplainerRouter(backend: b, ledger: ledger, config: ExplainerConfig(), cloudAllowed: { true }).explain(prompt, allowCloud: false)
        #expect(r?.source == .ON_DEVICE && b.cloudTexts.isEmpty)
        #expect(await ledger.entries.map(\.bytesOut) == [0])
    }

    @Test func onlyAnExactTableNameBuildsAPrompt() {
        #expect(PublicDrugPrompt.make(drug: "xeloda", language: "en", table: table) == nil)
        #expect(PublicDrugPrompt.make(drug: "capecitabine 1000 mg", language: "en", table: table) == nil)
        #expect(PublicDrugPrompt.make(drug: "capecitabine", language: "pt", table: table) == nil)
    }
}
