// The Swift records port against the web's output (packages/conformance/records, generated and
// byte-checked by apps/web/src/records/nativeFixtures.test.ts).
import Foundation
import InclusionDomain
import Testing
@testable import InclusionRecords

enum Shared {
    static let root: URL = {
        var dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        while dir.path != "/" {
            let c = dir.appendingPathComponent("packages/conformance/records")
            if FileManager.default.fileExists(atPath: c.path) { return c }
            dir = dir.deletingLastPathComponent()
        }
        fatalError("packages/conformance/records not found")
    }()
    static func text(_ p: String) -> String { try! String(contentsOf: root.appendingPathComponent(p), encoding: .utf8) }
    static func json(_ p: String) -> JSONValue { RecordsJSON.parse(text(p))! }
    static let drugs = DrugTable.parse(text("drugs.json"))
}

@Suite struct RecordsConformanceTests {
    @Test(arguments: SamplePatient.ids)
    func samplePatientMapsToTheWebCandidates(_ id: String) throws {
        let sample = try #require(SamplePatient.parse(Shared.text("patients/\(id).json")))
        let expected = Shared.json("expected/\(id).json")
        let imp = mapFhir(try resourcesOf(sample.bundle), now: expected["now"]!.stringValue!, drugs: Shared.drugs)
        let want = expected["candidates"]!.arrayValue!
        let got = imp.candidates.map(RecordsJSON.candidate)
        #expect(got.count == want.count)
        for (i, (g, w)) in zip(got, want).enumerated() { #expect(g == w, "\(id) candidate \(i)") }
        #expect(imp.timeline.metastaticLines == expected["timeline"]?["metastaticLines"]?.finiteNumber.map { Int($0) })
        #expect(imp.timeline.regimens.count == expected["timeline"]?["regimens"]?.arrayValue?.count)
        #expect(imp.notes.count == Int(expected["notes"]!.finiteNumber!))
    }

    @Test func pathologyLensRulesReadEverySharedNoteLikeTheWeb() {
        for v in Shared.json("notes.json").arrayValue! {
            let n = v["note"]!
            let doc = NoteDoc(text: n["text"]!.stringValue!, document: DocumentKind(rawValue: n["document"]!.stringValue!)!)
            #expect(JSONValue.array(readNote(doc).map(RecordsJSON.candidate)) == v["candidates"]!, "\(doc.text)")
        }
    }

    @Test func drugLookup() {
        #expect(Shared.drugs.find("Enhertu 5.4 mg/kg IV")?.name == "trastuzumab deruxtecan")
        #expect(Shared.drugs.find("", rxcui: "40048")?.name == "carboplatin")
        #expect(Shared.drugs.find("vitamin d") == nil)
    }

    @Test func zipCentroids() throws {
        let z = ZipIndex(Shared.text("zip-centroids.txt"))
        #expect(z.size == 33791)
        let c = try #require(z.lookup("43210"))
        #expect(abs(c.lat - 40.0) < 0.1 && abs(c.lon + 83.0) < 0.1)
        #expect(z.lookup("00000") == nil)
        #expect(normalizeZip(" 43210-1234 ") == "43210")
    }

    @Test func forgeKeepsThePatientAsTheAuthority() {
        func c(_ v: JSONValue, _ d: String) -> Candidate { Candidate(id: "ecog", value: v, method: .DETERMINISTIC, source: FactSource(document: .LAB_RESULT, date: d)) }
        let s = setFact([:], "ecog", FactInput(value: 1), by: .PATIENT, at: "2026-11-01T00:00:00Z")
        let n = forge(s, [c(2, "2026-11-10")], at: "t")
        #expect(n["ecog"]?.value == 1 && n["ecog"]?.status == .CONFIRMED && n["ecog"]?.conflicts.count == 1)
        let fresh = forge([:], [c(0, "2024-01-01"), c(1, "2026-01-01")], at: "t")
        #expect(fresh["ecog"]?.value == 1 && fresh["ecog"]?.conflicts.count == 1)
        #expect(confirmAll(fresh, at: "t")["ecog"]?.status == .EXTRACTED)
        #expect(RecordsJSON.storeOf(RecordsJSON.store(fresh)) == fresh)
    }

    @Test func lensValidatorDropsWhatTheReportDoesNotSay() {
        let doc = NoteDoc(text: "HER2 IHC 1+. ECOG 1.", document: .PATHOLOGY_REPORT)
        let reply = #"```json {"facts":[{"id":"her2_status","value":"low","quote":"her2 ihc 1+"},{"id":"egfr_status","value":"L858R","quote":"EGFR L858R"}]} ```"#
        let out = validateLens(reply, doc)
        #expect(out.map(\.id) == ["her2_status"])
    }
}
