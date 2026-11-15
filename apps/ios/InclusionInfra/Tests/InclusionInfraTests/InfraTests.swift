import Foundation
import InclusionDomain
import Testing
@testable import InclusionInfra

@Suite struct SealingTests {
    // Sealed by Web Crypto in Node (AES-GCM, 12-byte IV, AAD "brief:abc"): what the web viewer reads.
    let key = "JthXGYZkL1OyWqpMZisPqjTXiKjpH_hTbpWrbEzuO50"
    let iv = "KK7ctAthEQXrONmT"
    let ct = "M4Gfwi44e3f67PxmdqvcIw_GPUOeBCbffvMfvnA4T0XRk4AAOqmI4A"

    @Test func opensWhatTheWebSealedAndSealsWhatItCanOpen() throws {
        let k = try #require(Sealing.fromB64url(key))
        let pt = try Sealing.unseal(key: k, ct: Sealing.fromB64url(ct)!, iv: Sealing.fromB64url(iv)!, aad: "brief:abc")
        #expect(String(decoding: pt, as: UTF8.self) == #"{"v":1,"note":"Grüße"}"#)
        let (c2, iv2) = try Sealing.seal(key: k, Data("hello".utf8), aad: "answer:abc")
        #expect(iv2.count == 12)
        #expect(String(decoding: try Sealing.unseal(key: k, ct: c2, iv: iv2, aad: "answer:abc"), as: UTF8.self) == "hello")
    }

    @Test func aCiphertextCannotBeReplayedUnderAnotherBrief() throws {
        let k = try #require(Sealing.fromB64url(key))
        #expect(throws: (any Error).self) { try Sealing.unseal(key: k, ct: Sealing.fromB64url(ct)!, iv: Sealing.fromB64url(iv)!, aad: "brief:other") }
    }

    @Test func jsonWriterRoundTrips() throws {
        let v: InclusionDomain.JSONValue = ["a": "x\"y", "n": 3, "f": 1.5, "l": [true, nil]]
        #expect(try InclusionDomain.JSONValue.parse(RecordsJSONText.text(v)) == v)
    }
}
