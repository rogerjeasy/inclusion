// Hearth: the patient's switches for what the circle sees (the web's sharing.ts). One covers facts,
// results and the screening summary, the other Daily Pulse; both are on by default. Turning one off
// withdraws what was already shared (a tombstone per value, sealed like any write) and tells the
// circle, in the circle document, so a caregiver says "Rosa isn't sharing this right now" instead
// of an empty list. Back on, the usual sharing publishes everything again. Alerts ("may need a
// call") are never covered.
import InclusionDomain

public struct HearthSharing: Sendable, Equatable {
    public var records: Bool
    public var pulse: Bool
    public init(records: Bool = true, pulse: Bool = true) { self.records = records; self.pulse = pulse }
}

public enum HearthShareSwitches {
    /// The documents each switch covers.
    public static let recordDocs: [DocKind] = [.facts, .results, .screening]
    public static let pulseDocs: [DocKind] = [.pulse]

    /// What the patient shares, as the circle document says (a missing switch means on).
    public static func sharing(_ circle: [String: HearthField]?) -> HearthSharing {
        HearthSharing(records: circle?["shareRecords"]?.v != .bool(false), pulse: circle?["sharePulse"]?.v != .bool(false))
    }

    /// What the patient's device publishes so the circle matches its switches: first a changed
    /// switch in the circle document, then, for a switch that is off, a tombstone for every value it
    /// still shares. Empty when everything matches, and always for a caregiver or a viewer.
    public static func writes(_ m: HearthMembership) -> [(kind: DocKind, fields: [String: JSONValue?])] {
        guard m.keys.role == .owner else { return [] }
        let said = sharing(m.own[.circle])
        var switches: [String: JSONValue?] = [:]
        if said.records != m.share { switches["shareRecords"] = .bool(m.share) }
        if said.pulse != m.sharePulse { switches["sharePulse"] = .bool(m.sharePulse) }
        var out: [(kind: DocKind, fields: [String: JSONValue?])] = []
        if !switches.isEmpty { out.append((.circle, switches)) }
        let off = (m.share ? [] : recordDocs) + (m.sharePulse ? [] : pulseDocs)
        for kind in off {
            let live = HearthLww.values(m.own[kind] ?? [:]).keys.sorted()
            if !live.isEmpty { out.append((kind, Dictionary(uniqueKeysWithValues: live.map { ($0, JSONValue?.some(nil)) }))) }
        }
        return out
    }
}
