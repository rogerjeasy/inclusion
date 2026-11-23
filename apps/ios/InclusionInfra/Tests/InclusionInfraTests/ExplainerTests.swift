// Results Before the Call: the public test explainer route (cloud first when allowed, then the
// device, then nil for the glossary), its ledger entries, and the HealthKit anchor encoding.
import Foundation
import InclusionApplication
import InclusionDomain
import Testing
@testable import InclusionInfra

actor ExplainerLedger: LedgerPort {
    var entries: [NewLedgerEntry] = []
    func bind(_ v: VaultPort?) {}
    func append(_ e: NewLedgerEntry) { entries.append(e) }
    func list() -> [LedgerEntry] { entries.enumerated().map { LedgerEntry(id: "\($0.offset)", at: "t", $0.element) } }
}

final class ExplainerConfig: ConfigPort, @unchecked Sendable {
    var value = RemoteSettings.defaults
    func settings() -> RemoteSettings { value }
    func refresh() async {}
}

final class FakeExplainerBackend: ExplainerBackend, @unchecked Sendable {
    var device = true
    var cloudFails = false
    var cloudCalls = 0
    var deviceCalls = 0
    func deviceAvailable() -> Bool { device }
    func online() -> Bool { true }
    func inCloud(_ prompt: PublicTestPrompt, model: String) async throws -> String {
        cloudCalls += 1
        if cloudFails { throw CloudUnavailable() }
        return "CEA is a protein that some cancers make, measured in the blood."
    }
    func onDevice(_ prompt: PublicTestPrompt) async throws -> String {
        deviceCalls += 1
        return "CEA is a protein; your care team explains what a value means."
    }
}

@Suite struct ExplainerTests {
    let prompt = PublicTestPrompt.make(testId: "cea", language: "en")!

    @Test func cloudFirstWhenAllowedAndLedgeredAsPublic() async {
        let b = FakeExplainerBackend(), ledger = ExplainerLedger()
        let r = await ExplainerRouter(backend: b, ledger: ledger, config: ExplainerConfig(), cloudAllowed: { true }).explain(prompt)
        #expect(r?.source == .IN_CLOUD && b.deviceCalls == 0)
        let e = await ledger.entries
        #expect(e.count == 1 && e[0].purpose == .MODEL_PUBLIC_EXPLAINER && e[0].dataClass == .PUBLIC && !e[0].carriesPatientData)
    }

    @Test func fallsBackToTheDeviceWhenTheCloudFails() async {
        let b = FakeExplainerBackend(), ledger = ExplainerLedger()
        b.cloudFails = true
        let r = await ExplainerRouter(backend: b, ledger: ledger, config: ExplainerConfig(), cloudAllowed: { true }).explain(prompt)
        #expect(r?.source == .ON_DEVICE)
        let hosts = await ledger.entries.map(\.host)
        #expect(hosts == ["firebasevertexai.googleapis.com", "this device"], "the attempt that left is on the record too")
    }

    @Test func neverCallsTheCloudWhenNotAllowedOrSwitchedOff() async {
        let b = FakeExplainerBackend(), config = ExplainerConfig()
        _ = await ExplainerRouter(backend: b, ledger: ExplainerLedger(), config: config, cloudAllowed: { false }).explain(prompt)
        config.value.cloudBackupEnabled = false
        _ = await ExplainerRouter(backend: b, ledger: ExplainerLedger(), config: config, cloudAllowed: { true }).explain(prompt)
        #expect(b.cloudCalls == 0 && b.deviceCalls == 2)
    }

    @Test func nilMeansTheGlossaryAnswers() async {
        let b = FakeExplainerBackend()
        b.device = false
        let ledger = ExplainerLedger()
        #expect(await ExplainerRouter(backend: b, ledger: ledger, config: ExplainerConfig(), cloudAllowed: { false }).explain(prompt) == nil)
        // A demo never calls the cloud, even when the build allows it.
        #expect(await ExplainerRouter(backend: b, ledger: ledger, config: ExplainerConfig(), cloudAllowed: { true }).explain(prompt, allowCloud: false) == nil)
        #expect(await ledger.entries.isEmpty)
    }

    @Test func healthAnchorsRoundTripAsOneOpaqueString() {
        #expect(encodeHealthAnchors([:]) == nil)
        let text = encodeHealthAnchors(["HKClinicalTypeIdentifierLabResultRecord": "YWJj", "notes": "ZGVm"])
        #expect(decodeHealthAnchors(text) == ["HKClinicalTypeIdentifierLabResultRecord": "YWJj", "notes": "ZGVm"])
        #expect(decodeHealthAnchors("not json").isEmpty && decodeHealthAnchors(nil).isEmpty)
    }
}
