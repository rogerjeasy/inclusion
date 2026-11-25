// Hearth's pure parts against the shared vectors (packages/conformance/hearth), like the web and
// Android runners.
import Foundation
import Testing
@testable import InclusionDomain

private func hearth(_ name: String) throws -> JSONValue {
    let url = ConformanceFiles.repoRoot.appendingPathComponent("packages/conformance/hearth/\(name).json")
    return try JSONValue.parse(String(contentsOf: url, encoding: .utf8))
}

@Suite struct HearthConformanceTests {
    @Test func ladder() throws {
        let cases = try hearth("ladder")["cases"]?.arrayValue ?? []
        #expect(cases.count == 32)
        for c in cases {
            let i = c["input"]!
            func b(_ k: String) -> Bool { if case .bool(let x)? = i[k] { return x }; return false }
            let got = Ladder.choose(LadderInput(deviceReady: b("deviceReady"), familyAllowed: b("familyAllowed"),
                                                familyHostReady: b("familyHostReady"), cloudConsent: b("cloudConsent"), cloudAllowed: b("cloudAllowed")))
            #expect(got.rung.rawValue == c["expect"]?["rung"]?.stringValue)
            let skipped = (c["expect"]?["skipped"]?.arrayValue ?? []).map { "\($0["rung"]!.stringValue!):\($0["reason"]!.stringValue!)" }
            #expect(got.skipped.map { "\($0.rung.rawValue):\($0.reason.rawValue)" } == skipped)
        }
    }

    @Test func hosts() throws {
        let v = try hearth("hosts")
        let now = HearthHosts.instantMs(v["now"]!.stringValue!)!
        for c in v["cases"]?.arrayValue ?? [] {
            let cands = (c["candidates"]?.arrayValue ?? []).map {
                HostCandidate(deviceId: $0["deviceId"]!.stringValue!, role: CircleRole(rawValue: $0["role"]!.stringValue!)!,
                              canHost: $0["canHost"] == .bool(true), at: $0["at"]!.stringValue!)
            }
            #expect(HearthHosts.select(cands, selfId: v["self"]!.stringValue!, nowMs: now) == c["expect"]?.stringValue, "\(c["name"]?.stringValue ?? "")")
        }
    }

    @Test func relayAuditLabels() throws {
        let cases = try hearth("envelope")["auditLabels"]?["cases"]?.arrayValue ?? []
        #expect(!cases.isEmpty)
        for c in cases {
            let want = c["labels"]?.arrayValue?.compactMap(\.stringValue) ?? []
            #expect(HearthEnvelope.relayAuditLabels(c["text"]?.stringValue ?? "") == want, "\(c["name"]?.stringValue ?? "")")
        }
    }

    @Test func envelope() throws {
        let v = try hearth("envelope")
        for c in v["cases"]?.arrayValue ?? [] {
            let input = c["input"]
            let name = c["name"]?.stringValue ?? ""
            var fields: [String]?
            let valid: Bool
            switch c["parser"]?.stringValue {
            case "doc": let d = HearthEnvelope.parseCircleDoc(input); valid = d != nil; fields = d.map { Array($0.fields.keys).sorted() }
            case "alert": valid = HearthEnvelope.parseAlert(input)
            case "offer": valid = HearthEnvelope.parseOffer(input) != nil
            case "answer": valid = HearthEnvelope.parseAnswer(input) != nil
            case "welcome": valid = HearthEnvelope.parseWelcome(input) != nil
            case "rekey": valid = HearthEnvelope.parseRekey(input) != nil
            case "request": valid = HearthEnvelope.parseRequest(input) != nil
            case "response": valid = HearthEnvelope.parseResponse(input) != nil
            case "signed": valid = HearthEnvelope.parseSigned(input) != nil
            default: Issue.record("unknown parser"); continue
            }
            #expect(valid == (c["valid"] == .bool(true)), "\(name)")
            if let want = c["fields"]?.arrayValue {
                #expect(fields == want.compactMap(\.stringValue).sorted(), "\(name)")
            }
        }
        let aad = v["aad"]!
        let doc = aad["doc"]!.arrayValue!
        #expect(HearthEnvelope.docAad(doc[0].stringValue!, doc[1].stringValue!, HearthEnvelope.int(doc[2])!) == doc[3].stringValue)
        let label = aad["docLabel"]!.arrayValue!
        #expect(HearthEnvelope.docLabel(DocKind(rawValue: label[0].stringValue!)!, label[1].stringValue!) == label[2].stringValue)
    }

    @Test func lww() throws {
        for c in try hearth("lww")["cases"]?.arrayValue ?? [] {
            let maps = (c["maps"]?.arrayValue ?? []).map { m in
                (m.objectValue ?? [:]).mapValues { f in HearthField(v: f["v"] ?? .null, at: f["at"]!.stringValue!, by: f["by"]!.stringValue!) }
            }
            let want = c["expect"]?.objectValue ?? [:]
            #expect(HearthLww.values(HearthLww.merge(maps)) == want)
            #expect(HearthLww.values(HearthLww.merge(maps.reversed())) == want)
        }
    }

    @Test func pairing() throws {
        let v = try hearth("pairing")
        for p in v["normalize"]?.arrayValue ?? [] {
            #expect((HearthPairing.normalize(p.arrayValue![0].stringValue!) ?? "") == p.arrayValue![1].stringValue!)
        }
        for p in v["display"]?.arrayValue ?? [] {
            #expect(HearthPairing.format(p.arrayValue![0].stringValue!) == p.arrayValue![1].stringValue!)
        }
        for p in v["sasFromDigest"]?.arrayValue ?? [] {
            let bytes = p.arrayValue![0].arrayValue!.map { UInt8(HearthEnvelope.int($0)!) }
            #expect(HearthPairing.sas(fromDigest: bytes) == p.arrayValue![1].stringValue!)
        }
        let crypto = try hearth("crypto")
        let bytes = crypto["pairCode"]!["bytes"]!.arrayValue!.map { UInt8(HearthEnvelope.int($0)!) }
        #expect(HearthPairing.code(fromBytes: bytes) == crypto["pairCode"]!["code"]!.stringValue)
        let si = crypto["signingInput"]!
        #expect(HearthEnvelope.signingInput(si["aad"]!.stringValue!, si["m"]!.stringValue!) == si["text"]!.stringValue)
        #expect(HearthPairing.code(fromFragment: "#code=K7Q29MXAB3ZD4WTC") == "K7Q29MXAB3ZD4WTC")
    }
}
