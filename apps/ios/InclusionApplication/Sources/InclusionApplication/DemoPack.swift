// Demo pack (cost control; mirror apps/web/src/application/patient/demoPack.ts): the three demo
// patients are synthetic and fixed, so the answers to their trial questions are computed in advance
// (eval/scripts/build-demo-pack.ts) and published as public data next to the bundle. A demo screens
// with them first; whatever is left goes to the live judge. Answers are keyed by qhash, a hash of the
// question text, so a pack built for an earlier trial list still answers every question that list
// shares with the current one. An answer applies only while the model would see exactly the same
// input: the demo's confirmed facts are the sample's, and the de-identified summary (which counts
// whole months since each date) is byte-for-byte the one the pack was built from. As soon as the
// person edits a fact, the pack no longer applies.
import Foundation
import InclusionDomain
import InclusionRecords

public let DEMO_PACK_VERSION = 1
/// A pack without the summary it was built from (the first format) is used for this long only,
/// because its date-dependent answers may have drifted.
public let DEMO_PACK_MAX_AGE_DAYS = 14
/// How many earlier trial lists a demo looks back for a pack when the current one has none.
public let DEMO_PACK_LOOKBACK = 3

public struct DemoPackSample: Sendable, Equatable {
    /// factsSignature() of the sample's confirmed facts the answers were computed for.
    public let signature: String
    public let verdicts: Verdicts
    /// The de-identified summary text the model was given (absent in the first format).
    public let summary: String?
    /// Which model answered each question: an index into the pack's `models`.
    public let answeredBy: [String: Int]?

    public init(signature: String, verdicts: Verdicts, summary: String? = nil, answeredBy: [String: Int]? = nil) {
        self.signature = signature; self.verdicts = verdicts; self.summary = summary; self.answeredBy = answeredBy
    }
}

public struct DemoPack: Sendable, Equatable {
    public let bundleVersion: Int
    public let builtAt: String
    public let model: String
    /// Every model that answered something in this pack (see DemoPackSample.answeredBy).
    public let models: [String]?
    public let samples: [String: DemoPackSample]
}

/// /bundles/oncology-us-v{N}.demo.json, next to the bundle it was computed for.
public func demoPackPath(_ version: Int) -> String { "/bundles/oncology-us-v\(version).demo.json" }

/// Narrows untrusted JSON; anything off means "no pack".
public func parseDemoPack(_ raw: JSONValue?) -> DemoPack? {
    guard let p = raw, p["v"]?.finiteNumber == Double(DEMO_PACK_VERSION), let v = p["bundleVersion"]?.finiteNumber,
          let built = p["builtAt"]?.stringValue, iso(built) != nil, let s = p["samples"]?.objectValue else { return nil }
    var samples: [String: DemoPackSample] = [:]
    for (id, x) in s {
        guard let sig = x["signature"]?.stringValue, let vs = x["verdicts"]?.objectValue else { continue }
        let verdicts = vs.compactMapValues { $0.stringValue.flatMap(Verdict.init(rawValue:)) }
        var by: [String: Int] = [:]
        for (q, i) in x["answeredBy"]?.objectValue ?? [:] {
            if let n = i.finiteNumber, n == n.rounded(.towardZero), n >= 0, n <= Double(Int.max / 2), verdicts[q] != nil { by[q] = Int(n) }
        }
        samples[id] = DemoPackSample(signature: sig, verdicts: verdicts, summary: x["summary"]?.stringValue, answeredBy: by.isEmpty ? nil : by)
    }
    return DemoPack(bundleVersion: Int(v), builtAt: built, model: p["model"]?.stringValue ?? "",
                    models: p["models"]?.arrayValue.map { $0.compactMap(\.stringValue) }, samples: samples)
}

/// The trial lists a demo tries, newest first: this one, then a few before it.
public func demoPackVersions(_ bundleVersion: Int) -> [Int] {
    var out: [Int] = []
    var v = bundleVersion
    while v >= 1 && out.count <= DEMO_PACK_LOOKBACK { out.append(v); v -= 1 }
    return out
}

/// The model that prepared one answer, or the pack's model when the pack doesn't say.
public func packModel(_ pack: DemoPack, sampleId: String, qhash: String) -> String {
    guard let i = pack.samples[sampleId]?.answeredBy?[qhash], let models = pack.models, models.indices.contains(i) else { return pack.model }
    return models[i]
}

/// The canonical facts text the pack is keyed by; identical to the web's (shared fixtures).
public func factsSignature(_ facts: Facts) -> String {
    facts.keys.sorted().map { id in
        let f = facts[id]!
        return "\(id)=\(RecordsJSON.text(f.value))|\(f.observedAt ?? "")|\(f.qualifier ?? "")|\(f.complete ? 1 : 0)"
    }.joined(separator: "\n")
}

/// A pack for a newer trial list than this one is never used.
private func packUsable(_ pack: DemoPack, _ bundleVersion: Int?) -> Bool {
    guard let bundleVersion else { return false }
    return pack.bundleVersion <= bundleVersion
}

private func builtRecently(_ pack: DemoPack, _ nowIso: String) -> Bool {
    guard let built = iso(pack.builtAt), let now = iso(nowIso) else { return false }
    return now.timeIntervalSince(built) <= Double(DEMO_PACK_MAX_AGE_DAYS) * 86_400
}

private func sampleFresh(_ pack: DemoPack, _ s: DemoPackSample, _ nowIso: String) -> Bool {
    s.summary != nil || builtRecently(pack, nowIso)
}

/**
 The pack's answers for this demo, or nil when they don't apply: a pack for a newer trial list, an
 unknown sample, facts that differ from the sample's (the person edited them), a summary that
 changed since (a month went by), or, for a pack without summaries, one older than 14 days.
 `today` is the screening date (YYYY-MM-DD) the summary is computed for.
 */
public func packVerdicts(_ pack: DemoPack?, sampleId: String?, facts: Facts, bundleVersion: Int?, nowIso: String, today: String) -> Verdicts? {
    guard let pack, let sampleId, packUsable(pack, bundleVersion), let s = pack.samples[sampleId],
          s.signature == factsSignature(facts), sampleFresh(pack, s, nowIso) else { return nil }
    if let summary = s.summary {
        // Byte for byte: the model would have been given exactly this text.
        guard let now = try? summarize(facts, today), now.text.utf8.elementsEqual(summary.utf8) else { return nil }
    }
    return s.verdicts
}

/// Whether a usable pack with answers for this sample exists (whatever the facts). A pack that
/// answered nothing for the sample counts as not ready.
public func packAvailable(_ pack: DemoPack?, bundleVersion: Int?, nowIso: String, sampleId: String? = nil) -> Bool {
    guard let pack, packUsable(pack, bundleVersion) else { return false }
    guard let sampleId else { return pack.samples.values.contains { $0.summary != nil } || builtRecently(pack, nowIso) }
    guard let s = pack.samples[sampleId] else { return false }
    return sampleFresh(pack, s, nowIso) && !s.verdicts.isEmpty
}
