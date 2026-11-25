// What this device keeps about its circle (Hearth, PRV-14), in the open workspace's encrypted vault
// as `hearth`, in the web's shape (application/hearth/state.ts): its own key pairs, the circle's
// keys, the owner's roster, its own shared documents (so their clocks stay stable) and its
// settings. One circle per workspace, so each profile has its own (REC-14). Anything off when it
// is read back means "no circle", never a half-read one.
import Foundation
import InclusionDomain

public let HEARTH_KEY = "hearth"

public enum HearthJSON {
    static func jwk(_ text: String) -> JSONValue { (try? JSONValue.parse(text)) ?? .null }

    static func field(_ f: HearthField) -> JSONValue { .object(["v": f.v, "at": .string(f.at), "by": .string(f.by)]) }

    public static func encode(_ m: HearthMembership?) -> JSONValue {
        guard let m else { return .object(["v": 1, "membership": .null]) }
        var keys = m.keys.fields
        keys["epoch"] = .number(Double(m.keys.epoch))
        var own: [String: JSONValue] = [:]
        for (kind, map) in m.own { own[kind.rawValue] = .object(map.mapValues(field)) }
        let log: [JSONValue] = m.relayLog.map {
            .object(["at": .string($0.at), "dir": .string($0.dir.rawValue), "peer": .string($0.peer), "questions": .number(Double($0.questions)),
                     "outcome": .string($0.outcome.rawValue), "rung": .string($0.rung.rawValue)])
        }
        var settings: [String: JSONValue] = ["familyRelay": .bool(m.familyRelay), "host": .bool(m.host), "autoServe": .bool(m.autoServe), "share": .bool(m.share),
                                               "sharePulse": .bool(m.sharePulse)]
        if m.simulateNoModel { settings["simulateNoModel"] = true }
        var o: [String: JSONValue] = [
            "v": 1,
            "device": .object(["pub": .string(m.device.pub), "priv": jwk(m.device.priv), "sigPub": .string(m.device.sigPub), "sigPriv": jwk(m.device.sigPriv)]),
            "deviceId": .string(m.deviceId), "deviceName": .string(m.deviceName), "keys": .object(keys), "transport": .string(m.transport.rawValue),
            "roster": .object(m.roster.mapValues(\.json)), "own": .object(own), "settings": .object(settings),
            "seenAlerts": .array(m.seenAlerts.map(JSONValue.string)), "dismissedAlerts": .array(m.dismissedAlerts.map(JSONValue.string)),
            "relayLog": .array(log), "joinedAt": .string(m.joinedAt),
        ]
        if m.awaitingRoster { o["awaitingRoster"] = true }
        return .object(["v": 1, "membership": .object(o)])
    }

    public static func decode(_ raw: JSONValue?) -> HearthMembership? {
        guard let root = raw?.objectValue, HearthEnvelope.int(root["v"]) == 1, let o = root["membership"]?.objectValue,
              let d = o["device"]?.objectValue, HearthEnvelope.isPub(d["pub"]), HearthEnvelope.isPub(d["sigPub"]),
              let priv = d["priv"], priv.objectValue != nil, let sigPriv = d["sigPriv"], sigPriv.objectValue != nil,
              let k = o["keys"]?.objectValue, var wire = Optional(k) else { return nil }
        wire["t"] = "welcome"; wire["v"] = 1
        guard HearthEnvelope.parseWelcome(.object(wire)) != nil, let keys = CircleKeys(k),
              HearthEnvelope.isDeviceId(o["deviceId"]), let deviceName = HearthEnvelope.str(o["deviceName"]) else { return nil }
        let device = DeviceKey(pub: d["pub"]!.stringValue!, priv: HearthCircle.text(priv), sigPub: d["sigPub"]!.stringValue!, sigPriv: HearthCircle.text(sigPriv))
        var m = HearthMembership(device: device, deviceId: o["deviceId"]!.stringValue!, deviceName: cleanHearthName(deviceName) ?? "Device", keys: keys)
        m.transport = HearthEnvelope.str(o["transport"]) == "DEMO" ? .DEMO : .CLOUD
        for (id, v) in o["roster"]?.objectValue ?? [:] where HearthEnvelope.isDeviceId(.string(id)) {
            if let info = MemberInfo.of(v) { m.roster[id] = info }
        }
        for (kind, map) in o["own"]?.objectValue ?? [:] {
            guard let kind = DocKind(rawValue: kind), let map = map.objectValue else { continue }
            var fields: [String: HearthField] = [:]
            for (key, f) in map {
                guard let fo = f.objectValue, let v = fo["v"], HearthEnvelope.isTime(fo["at"]), let by = HearthEnvelope.str(fo["by"]) else { continue }
                fields[key] = HearthField(v: v, at: fo["at"]!.stringValue!, by: by)
            }
            m.own[kind] = fields
        }
        let s = o["settings"]?.objectValue ?? [:]
        func flag(_ k: String, _ d: Bool) -> Bool { if case .bool(let b)? = s[k] { return b }; return d }
        m.familyRelay = flag("familyRelay", true); m.host = flag("host", false); m.autoServe = flag("autoServe", false)
        m.share = flag("share", true); m.simulateNoModel = flag("simulateNoModel", false)
        // Fails closed: a circle saved with only the one switch keeps an earlier "off" for Pulse too.
        m.sharePulse = flag("sharePulse", m.share)
        m.seenAlerts = Array((o["seenAlerts"]?.arrayValue ?? []).compactMap(\.stringValue).suffix(HearthMembership.seenAlertsMax))
        m.dismissedAlerts = Array((o["dismissedAlerts"]?.arrayValue ?? []).compactMap(\.stringValue).suffix(HearthMembership.seenAlertsMax))
        m.relayLog = Array((o["relayLog"]?.arrayValue ?? []).compactMap { e -> RelayLogEntry? in
            guard HearthEnvelope.isTime(e["at"]), let dir = RelayLogEntry.Direction(rawValue: e["dir"]?.stringValue ?? ""),
                  let outcome = RelayStatus(rawValue: e["outcome"]?.stringValue ?? ""), let q = HearthEnvelope.int(e["questions"]) else { return nil }
            return RelayLogEntry(at: e["at"]!.stringValue!, dir: dir, peer: e["peer"]?.stringValue ?? "", questions: q, outcome: outcome,
                                 rung: JudgeRung(rawValue: e["rung"]?.stringValue ?? "") ?? .FAMILY_DEVICE)
        }.suffix(HearthMembership.relayLogMax))
        m.joinedAt = HearthEnvelope.str(o["joinedAt"]) ?? ""
        m.awaitingRoster = o["awaitingRoster"] == .bool(true)
        return m
    }
}

// MARK: - Shared values, as the engine reads them

/// A fact as it travels in the circle's facts document (the web's FactInput shape).
public func hearthFactJSON(_ f: FactInput) -> JSONValue {
    var o: [String: JSONValue] = ["value": f.value]
    if let d = f.observedAt { o["observedAt"] = .string(d) }
    if f.complete { o["complete"] = true }
    if let q = f.qualifier { o["qualifier"] = .string(q) }
    return .object(o)
}

public func hearthFact(_ v: JSONValue) -> FactInput? {
    guard let o = v.objectValue, let value = o["value"], value != .null else { return nil }
    return FactInput(value: value, observedAt: o["observedAt"]?.stringValue, complete: o["complete"] == .bool(true), qualifier: o["qualifier"]?.stringValue)
}

/// The last trial check, as the circle shares it (no trial names, counts only).
public struct HearthScreening: Sendable, Equatable {
    public let at: String, trials: Int, possible: Int, conversation: Int, unknown: Int, rung: JudgeRung
    public init(at: String, trials: Int, possible: Int, conversation: Int, unknown: Int, rung: JudgeRung) {
        self.at = at; self.trials = trials; self.possible = possible; self.conversation = conversation; self.unknown = unknown; self.rung = rung
    }

    public var json: JSONValue {
        .object(["at": .string(at), "trials": .number(Double(trials)), "possible": .number(Double(possible)),
                 "conversation": .number(Double(conversation)), "unknown": .number(Double(unknown)), "rung": .string(rung.rawValue)])
    }

    public static func of(_ v: JSONValue?) -> HearthScreening? {
        guard HearthEnvelope.parseScreening(v), let o = v?.objectValue else { return nil }
        return HearthScreening(at: o["at"]!.stringValue!, trials: HearthEnvelope.int(o["trials"])!, possible: HearthEnvelope.int(o["possible"])!,
                               conversation: HearthEnvelope.int(o["conversation"])!, unknown: HearthEnvelope.int(o["unknown"])!,
                               rung: JudgeRung(rawValue: o["rung"]!.stringValue!)!)
    }
}

/// An ISO instant in the circle's format (milliseconds, Z), from any ISO 8601 the app writes.
public func hearthInstant(_ iso: String) -> String? {
    HearthHosts.instantMs(iso).map { HearthCircle.iso(Date(timeIntervalSince1970: $0 / 1000)) }
}
