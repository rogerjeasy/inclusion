// Sample patients (REC-05): three synthetic patients, shared with web and Android
// (packages/conformance/records/patients). Every name, date and value is invented.
import Foundation
import InclusionDomain

public struct SamplePatient: Sendable {
    public let id: String
    public let name: String
    public let zip: String
    public let radiusKm: Int
    public let bundle: JSONValue
    public let intake: [Candidate]

    public static let ids = ["rosa", "daniel", "mei"]

    public static func parse(_ json: String) -> SamplePatient? {
        guard let o = RecordsJSON.parse(json), let id = o["id"]?.stringValue, let name = o["name"]?.stringValue,
              let zip = o["zip"]?.stringValue, let r = o["radiusKm"]?.finiteNumber, let bundle = o["bundle"] else { return nil }
        return SamplePatient(id: id, name: name, zip: zip, radiusKm: Int(r), bundle: bundle, intake: o["intake"]?.arrayValue?.compactMap(RecordsJSON.candidateOf) ?? [])
    }
}
