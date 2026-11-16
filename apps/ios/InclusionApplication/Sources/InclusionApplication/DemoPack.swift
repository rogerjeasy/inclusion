// Demo pack (mirror apps/web/src/application/patient/demoPack.ts): answers prepared in advance, once
// per trial bundle, for the synthetic demo patients. A demo screens with them and never calls a
// cloud model; they apply only while the demo's confirmed facts are exactly the sample's.
import Foundation
import InclusionDomain
import InclusionRecords

public let DEMO_PACK_MAX_AGE_DAYS = 14

public struct DemoPack: Sendable {
    public let bundleVersion: Int
    public let builtAt: String
    public let samples: [String: (signature: String, verdicts: Verdicts)]
}

public func demoPackPath(_ version: Int) -> String { "/bundles/oncology-us-v\(version).demo.json" }

public func parseDemoPack(_ raw: JSONValue?) -> DemoPack? {
    guard let p = raw, p["v"]?.finiteNumber == 1, let v = p["bundleVersion"]?.finiteNumber,
          let built = p["builtAt"]?.stringValue, iso(built) != nil, let s = p["samples"]?.objectValue else { return nil }
    var samples: [String: (signature: String, verdicts: Verdicts)] = [:]
    for (id, x) in s {
        guard let sig = x["signature"]?.stringValue, let vs = x["verdicts"]?.objectValue else { continue }
        samples[id] = (sig, vs.compactMapValues { $0.stringValue.flatMap(Verdict.init(rawValue:)) })
    }
    return DemoPack(bundleVersion: Int(v), builtAt: built, samples: samples)
}

/// The canonical facts text the pack is keyed by; identical to the web's (shared fixtures).
public func factsSignature(_ facts: Facts) -> String {
    facts.keys.sorted().map { id in
        let f = facts[id]!
        return "\(id)=\(RecordsJSON.text(f.value))|\(f.observedAt ?? "")|\(f.qualifier ?? "")|\(f.complete ? 1 : 0)"
    }.joined(separator: "\n")
}

public func packVerdicts(_ pack: DemoPack?, sampleId: String?, facts: Facts, bundleVersion: Int?, nowIso: String) -> Verdicts? {
    guard let pack, let sampleId, pack.bundleVersion == bundleVersion, let built = iso(pack.builtAt), let now = iso(nowIso),
          now.timeIntervalSince(built) <= Double(DEMO_PACK_MAX_AGE_DAYS) * 86_400, let s = pack.samples[sampleId],
          s.signature == factsSignature(facts) else { return nil }
    return s.verdicts
}
