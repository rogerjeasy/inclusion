// Photo inputs on iOS: the page's words are recognized on the device (a fake reader here), then the
// existing text pipelines read them; a demo photographs only its own synthetic page.
import Foundation
import InclusionDomain
import InclusionRecords
import Testing

@testable import InclusionApplication

/// A text-recognition stand-in: a "photo" is the page's text as UTF-8; it counts what it read.
final class FakePageReader: PageReaderPort, @unchecked Sendable {
    var reads = 0
    var rendered: [String] = []
    func read(_ image: Data) async -> RecognizedPage? {
        reads += 1
        guard let text = String(data: image, encoding: .utf8) else { return nil }
        return RecognizedPage(lines: text.components(separatedBy: "\n"))
    }
    func renderPage(_ text: String) -> Data? { rendered.append(text); return Data(text.utf8) }
}

@MainActor
struct PhotoTests {
    let t = PatientControllerTests()
    let reader = FakePageReader()

    func started(_ user: SessionUser, device: DeviceModelPort = NoModel(), withReader: Bool = true) async -> PatientController {
        let box = t.box
        let c = PatientController(services: PatientServices(
            openVault: { box.vaultFor($0) }, ledger: MemoryLedger(), trials: FixtureTrials(box: t.packs, bundle: t.bundle), judge: t.judge,
            device: device, relay: t.relay, reports: NoReports(), config: t.config, data: TestData(), clock: FixedClock(),
            notifications: t.notifications, random: { 0.5 }, pageReader: withReader ? reader : nil))
        c.start(); c.bindSession(user)
        for _ in 0..<100 where !(c.ready && !c.trialsLoading) { await t.settle() }
        return c
    }

    let demo = SessionUser(uid: "demo", anonymous: true)
    let person = SessionUser(uid: "u1", anonymous: false)

    @Test func aDemoPhotographsOnlyItsOwnSyntheticPage() async throws {
        let c = await started(demo)
        c.loadSample("rosa")
        #expect(await c.readReportPhoto(.photo(Data("HER2 IHC 1+".utf8)), title: "x").failure == .DEMO_ONLY)
        #expect(reader.reads == 0, "a real photo is never even opened in a demo")
        let out = try await c.readReportPhoto(.sample, title: "Biopsy photo").get()
        #expect(reader.rendered.first?.contains("(synthetic)") == true)
        #expect(out.result.facts >= 3 && out.page.page.text.contains("HER2"))
        #expect(c.state.sources.last?.kind == .PHOTO)
    }

    @Test func aPersonsPhotoIsReadLikePastedTextAndEveryModelQuoteIsOnThePage() async throws {
        let device = FakeDevice()
        // The model proposes one fact quoted from the page and one quoted from nowhere.
        device.readings[.lens] = ["facts": [["id": "er_status", "value": "POSITIVE", "quote": "ER positive (80%)"],
                                            ["id": "pdl1_tps", "value": 50, "quote": "PD-L1 TPS 50%"]]]
        let c = await started(person, device: device)
        let out = try await c.readReportPhoto(.photo(Data("Biopsy\nHER2 IHC 2+, ISH not amplified. ER positive (80%).".utf8)), title: "Biopsy").get()
        #expect(out.result.facts == 2)
        #expect(c.state.facts["pdl1_tps"] == nil, "a quote that is not on the page is dropped")
        #expect(c.state.sources.last?.kind == .PHOTO)
    }

    @Test func unreadableEmptyOffAndMissingReaderFailPlainly() async {
        let c = await started(person)
        #expect(await c.readReportPhoto(.photo(Data([0xFF, 0xD8, 0xFF])), title: "x").failure == .IMAGE_UNREADABLE)
        #expect(await c.readReportPhoto(.photo(Data("  \n ".utf8)), title: "x").failure == .NO_TEXT)
        #expect(await c.readReportPhoto(.sample, title: "x").failure == .NO_SAMPLE, "only a demo has a sample page")
        let none = await started(SessionUser(uid: "u9", anonymous: false), withReader: false)
        #expect(await none.readReportPhoto(.photo(Data("HER2 IHC 1+".utf8)), title: "x").failure == .NO_READER)
        t.config.value.featureReportSnap = false
        let off = await started(SessionUser(uid: "u8", anonymous: false))
        #expect(await off.readReportPhoto(.photo(Data("HER2 IHC 1+".utf8)), title: "x").failure == .DISABLED)
    }

    @Test func aPaperReportPhotoBecomesAnOrdinaryDelivery() async throws {
        let c = await started(demo)
        c.loadSample("rosa")
        let out = try await c.readResultsPhoto(.sample, name: "Paper CBC")
            .get()
        guard case .new(let id) = out.result else { Issue.record("no delivery: \(out.result)"); return }
        let d = try #require(c.results.deliveries.first { $0.id == id })
        #expect(d.source == .PHOTO)
        #expect(d.labs.contains { $0.code == "platelets" && $0.value == 172 })
        #expect(await c.readResultsPhoto(.photo(Data("Platelets 99".utf8)), name: "x").failure == .DEMO_ONLY)
    }

    @Test func theModelsCopyOfAPaperReportCountsOnlyWhereItIsPrinted() async throws {
        let device = FakeDevice()
        device.readings[.reportPhoto] = ["title": "CBC", "date": "2026-11-10",
                                         "labs": [["name": "Platelets", "value": 999, "unit": "x10^9/L"], ["name": "WBC", "value": 6.1, "unit": "x10^9/L"]],
                                         "impression": [], "comparison": []]
        let c = await started(person, device: device)
        let page = "CBC (synthetic)\n2026-11-10\nWBC 6.1\nPlatelets 140"
        let out = try await c.readResultsPhoto(.photo(Data(page.utf8)), name: "CBC").get()
        guard case .new(let id) = out.result, let d = c.results.deliveries.first(where: { $0.id == id }) else { Issue.record("no delivery"); return }
        #expect(device.calls == [.reportPhoto])
        #expect(d.labs.first { $0.code == "platelets" }?.value == 140, "the rules' printed number wins over a number not on the page")
    }

    @Test func anAfterVisitSummaryPhotoReadsLikeItsText() async throws {
        let c = await started(demo)
        c.loadSample("rosa"); c.confirmAllFacts()
        let loop = VisitLoopController(patient: c, hour: { 9 })
        let text = try await loop.readText(SampleAfterVisits.texts["rosa"]!, title: "AVS").get()
        let photo = try await loop.readPhoto(.sample, title: "AVS photo").get()
        #expect(photo.result.method == "PHOTO")
        #expect(photo.result.reading.medications.map(\.drug) == text.reading.medications.map(\.drug))
        #expect(photo.result.reading.answers.map(\.candidate.id) == text.reading.answers.map(\.candidate.id))
        #expect(await loop.readPhoto(.photo(Data("notes".utf8)), title: "x").failure == .DEMO_ONLY)
    }
}
