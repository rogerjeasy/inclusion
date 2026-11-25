// Hearth (PRV-14), the pure parts, mirroring apps/web/src/domain/hearth: the privacy ladder, the
// message envelope (format hearth-1) and its strict parsers, last-writer-wins merging, pairing
// codes and the short authentication string. Checked by packages/conformance/hearth.
import Foundation

// MARK: - Ladder

public enum JudgeRung: String, Sendable, CaseIterable { case THIS_DEVICE, FAMILY_DEVICE, CLOUD, RULES_ONLY }
public enum SkipReason: String, Sendable { case NO_MODEL, FAMILY_OFF, NO_FAMILY_HOST, NO_CONSENT, CLOUD_OFF }

public struct LadderInput: Sendable {
    public var deviceReady, familyAllowed, familyHostReady, cloudConsent, cloudAllowed: Bool
    public init(deviceReady: Bool, familyAllowed: Bool, familyHostReady: Bool, cloudConsent: Bool, cloudAllowed: Bool) {
        self.deviceReady = deviceReady; self.familyAllowed = familyAllowed; self.familyHostReady = familyHostReady
        self.cloudConsent = cloudConsent; self.cloudAllowed = cloudAllowed
    }
}

public struct LadderChoice: Sendable, Equatable {
    public let rung: JudgeRung
    public let skipped: [Skip]
    public struct Skip: Sendable, Equatable { public let rung: JudgeRung; public let reason: SkipReason }
}

public enum Ladder {
    public static func choose(_ i: LadderInput) -> LadderChoice {
        var skipped: [LadderChoice.Skip] = []
        if i.deviceReady { return LadderChoice(rung: .THIS_DEVICE, skipped: skipped) }
        skipped.append(.init(rung: .THIS_DEVICE, reason: .NO_MODEL))
        if i.familyAllowed && i.familyHostReady { return LadderChoice(rung: .FAMILY_DEVICE, skipped: skipped) }
        skipped.append(.init(rung: .FAMILY_DEVICE, reason: i.familyAllowed ? .NO_FAMILY_HOST : .FAMILY_OFF))
        if i.cloudConsent && i.cloudAllowed { return LadderChoice(rung: .CLOUD, skipped: skipped) }
        skipped.append(.init(rung: .CLOUD, reason: i.cloudConsent ? .CLOUD_OFF : .NO_CONSENT))
        return LadderChoice(rung: .RULES_ONLY, skipped: skipped)
    }
}

// MARK: - Pairing

public enum HearthPairing {
    public static let alphabet = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")
    public static let keySalt = "hearth-pair-salt"
    public static let keyInfo = "hearth-pair-key-v1"

    public static func code(fromBytes bytes: [UInt8]) -> String {
        precondition(bytes.count == 10)
        var bits = 0, acc = 0, out = ""
        for b in bytes {
            acc = (acc << 8) | Int(b); bits += 8
            while bits >= 5 { bits -= 5; out.append(alphabet[(acc >> bits) & 31]) }
            acc &= (1 << bits) - 1
        }
        return out
    }

    public static func normalize(_ raw: String) -> String? {
        let s = raw.uppercased().filter { !$0.isWhitespace && $0 != "-" }
            .replacingOccurrences(of: "O", with: "0").replacingOccurrences(of: "I", with: "1").replacingOccurrences(of: "L", with: "1")
        guard s.count == 16, s.allSatisfy({ alphabet.contains($0) }) else { return nil }
        return s
    }

    public static func format(_ code: String) -> String {
        stride(from: 0, to: code.count, by: 4).map { i -> String in
            let a = code.index(code.startIndex, offsetBy: i)
            return String(code[a..<code.index(a, offsetBy: min(4, code.count - i))])
        }.joined(separator: " ")
    }

    public static func idMaterial(_ code: String) -> String { "hearth-pair-id:\(code)" }
    public static func sasMaterial(pairId: String, ownerPub: String, ownerSig: String, joinerPub: String, joinerSig: String) -> String {
        "hearth-sas-v1:\(pairId):\(ownerPub):\(ownerSig):\(joinerPub):\(joinerSig)"
    }

    public static func sas(fromDigest d: [UInt8]) -> String {
        let n = (UInt32(d[0]) << 24) | (UInt32(d[1]) << 16) | (UInt32(d[2]) << 8) | UInt32(d[3])
        let s = String(n % 1_000_000)
        let padded = String(repeating: "0", count: 6 - s.count) + s
        return "\(padded.prefix(3)) \(padded.suffix(3))"
    }

    public static func code(fromFragment hash: String) -> String? {
        guard let r = hash.range(of: "code=") else { return nil }
        return normalize(String(hash[r.upperBound...].prefix { $0 != "&" }))
    }
}

// MARK: - Envelope

public enum CircleRole: String, Sendable, CaseIterable { case owner, caregiver, viewer }
public enum DocKind: String, Sendable, CaseIterable { case members, circle, caps, alerts, facts, results, screening, pulse }

public struct HearthField: Sendable, Equatable {
    public let v: JSONValue
    public let at: String
    public let by: String
    public init(v: JSONValue, at: String, by: String) { self.v = v; self.at = at; self.by = by }
}

public struct CircleDoc: Sendable, Equatable {
    public let kind: DocKind
    public let by: String
    public let fields: [String: HearthField]
}

public struct HearthSigned: Sendable, Equatable {
    public let m: String
    public let s: String
}

public enum HearthEnvelope {
    public static let format = 1
    public static let judgePromptPrefix = "You check one patient's facts against clinical-trial criteria."
    /** The on-device audit's prompt (buildAuditPrompt's first line): the only other prompt a host runs. */
    public static let auditPromptPrefix = "You check ONE statement about a patient against the FACTS."
    public static let maxAuditPromptChars = 4_000
    public static let maxAuditReplyChars = 1_000
    public static let boxInfo = "hearth-box-v1"
    public static let alertMessageKeys: Set<String> = ["hearth.alertMsg.redFlag", "hearth.alertMsg.test"]
    public static let boxTtlHours = ["hearthDocs": 720, "hearthInbox": 24, "hearthKeys": 720, "hearthPair": 1]

    public static func docAad(_ c: String, _ d: String, _ e: Int) -> String { "hearth-doc:\(c):\(d):\(e)" }
    public static func inboxAad(_ c: String, _ d: String) -> String { "hearth-inbox:\(c):\(d)" }
    public static func keysAad(_ c: String, _ d: String) -> String { "hearth-keys:\(c):\(d)" }
    public static func pairAad(_ p: String, _ slot: String) -> String { "hearth-pair:\(p):\(slot)" }
    public static func docLabel(_ k: DocKind, _ device: String) -> String { "hearth-doc-id:\(k.rawValue):\(device)" }
    public static func keyIdMaterial(_ pub: String) -> String { "hearth-kid:\(pub)" }
    public static func signingInput(_ aad: String, _ m: String) -> String { "hearth-sig-v1\n\(aad)\n\(m)" }

    public static func sealedWithAlertKey(_ k: DocKind) -> Bool { [.members, .circle, .caps, .alerts].contains(k) }
    public static func canRead(_ r: CircleRole, _ k: DocKind) -> Bool { r != .viewer || sealedWithAlertKey(k) }
    public static func canWrite(_ r: CircleRole, _ k: DocKind) -> Bool {
        if r == .owner { return true }
        if k == .caps { return true }
        return r == .caregiver && (k == .facts || k == .alerts)
    }

    static func matches(_ s: String?, _ pattern: String) -> Bool {
        guard let s else { return false }
        return s.range(of: pattern, options: .regularExpression) != nil
    }
    public static func str(_ v: JSONValue?) -> String? { v?.stringValue }
    public static func int(_ v: JSONValue?) -> Int? {
        if case .number(let n)? = v, n.rounded() == n, abs(n) < 1e9 { return Int(n) }
        return nil
    }
    static func bool(_ v: JSONValue?) -> Bool? { if case .bool(let b)? = v { return b }; return nil }
    static func only(_ o: [String: JSONValue], _ keys: [String]) -> Bool { o.keys.allSatisfy { keys.contains($0) } }

    public static func isDeviceId(_ v: JSONValue?) -> Bool { matches(str(v), "^[A-Za-z0-9_-]{11}$") }
    public static func isPub(_ v: JSONValue?) -> Bool { matches(str(v), "^[A-Za-z0-9_-]{87}$") }
    public static func isTime(_ v: JSONValue?) -> Bool { matches(str(v), "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$") }
    static func isCircle(_ v: JSONValue?) -> Bool { matches(str(v), "^[A-Za-z0-9_-]{22}$") }
    static func isSecret(_ v: JSONValue?) -> Bool { matches(str(v), "^[A-Za-z0-9_-]{43}$") }
    static func isName(_ v: JSONValue?) -> Bool {
        guard let s = str(v) else { return false }
        return !s.trimmingCharacters(in: .whitespaces).isEmpty && s.count <= 40
    }

    public static func parseJSON(_ text: String) -> JSONValue? { try? JSONValue.parse(text) }

    public static func parseSigned(_ v: JSONValue?) -> HearthSigned? {
        guard let o = v?.objectValue, only(o, ["m", "s"]), let m = str(o["m"]), let s = str(o["s"]),
              m.count <= 200_000, matches(s, "^[A-Za-z0-9_-]{86}$") else { return nil }
        return HearthSigned(m: m, s: s)
    }

    public static func parseAlert(_ v: JSONValue?) -> Bool {
        guard let o = v?.objectValue, only(o, ["kind", "key", "params", "at"]) else { return false }
        guard ["RED_FLAG", "TEST"].contains(str(o["kind"]) ?? ""), alertMessageKeys.contains(str(o["key"]) ?? ""), isTime(o["at"]),
              let p = o["params"]?.objectValue, p.count <= 4 else { return false }
        return p.allSatisfy { matches($0.key, "^[a-z]{1,16}$") && (str($0.value)?.count ?? 99) <= 40 }
    }

    public static func parseMember(_ v: JSONValue?) -> Bool {
        guard let o = v?.objectValue, only(o, ["name", "role", "pub", "sig"]) else { return false }
        return isName(o["name"]) && CircleRole(rawValue: str(o["role"]) ?? "") != nil && isPub(o["pub"]) && isPub(o["sig"])
    }

    public static func parseCaps(_ v: JSONValue?) -> Bool {
        guard let o = v?.objectValue, only(o, ["name", "pub", "canHost", "autoServe"]) else { return false }
        return isName(o["name"]) && isPub(o["pub"]) && bool(o["canHost"]) != nil && bool(o["autoServe"]) != nil
    }

    static func count(_ v: JSONValue?) -> Bool { int(v).map { $0 >= 0 && $0 < 1_000_000 } ?? false }

    /// How many days of Daily Pulse the patient's device shares (older days are withdrawn).
    public static let pulseShareDays = 14

    /// The owner's sharing switches, in the circle document (every member reads them): shareRecords
    /// covers facts, results and the screening summary, sharePulse the Daily Pulse days. Missing
    /// means on; false means the owner withdrew that kind. Alerts are never covered.
    public static let sharingKeys: Set<String> = ["shareRecords", "sharePulse"]

    /// One day of Daily Pulse as the circle sees it: the triage level shown that day, the worst
    /// rating (1 to 4) of each symptom felt and the temperature. Never the patient's words or a note.
    public static func parsePulseDay(_ v: JSONValue?) -> Bool {
        guard let o = v?.objectValue, only(o, ["level", "worst", "temperatureC"]) else { return false }
        if o["level"] != nil, !["RED", "AMBER", "GREEN"].contains(str(o["level"]) ?? "") { return false }
        guard let worst = o["worst"]?.objectValue, worst.count <= 20,
              worst.allSatisfy({ k, n in matches(k, "^[a-z_]{1,32}$") && (int(n).map { (1...4).contains($0) } ?? false) }) else { return false }
        guard let t = o["temperatureC"] else { return true }
        guard case .number(let c) = t else { return false }
        return c >= 30 && c <= 45
    }

    public static func parseScreening(_ v: JSONValue?) -> Bool {
        guard let o = v?.objectValue, only(o, ["at", "trials", "possible", "conversation", "unknown", "rung"]) else { return false }
        return isTime(o["at"]) && count(o["trials"]) && count(o["possible"]) && count(o["conversation"]) && count(o["unknown"])
            && JudgeRung(rawValue: str(o["rung"]) ?? "") != nil
    }

    static func factValue(_ v: JSONValue?) -> Bool {
        guard let o = v?.objectValue, only(o, ["value", "observedAt", "complete", "qualifier"]) else { return false }
        let ok: Bool
        switch o["value"] {
        case .string(let s)?: ok = s.count <= 200
        case .number?, .bool?: ok = true
        case .array(let a)?: ok = a.count <= 50 && a.allSatisfy { ($0.stringValue?.count ?? 999) <= 100 }
        default: ok = false
        }
        return ok && (o["observedAt"] == nil || (str(o["observedAt"])?.count ?? 99) <= 10)
            && (o["complete"] == nil || bool(o["complete"]) != nil)
            && (o["qualifier"] == nil || (str(o["qualifier"])?.count ?? 99) <= 40)
    }

    static func validField(_ kind: DocKind, _ key: String, _ v: JSONValue?) -> Bool {
        if v == nil || v == .null { return true }
        switch kind {
        case .members: return matches(key, "^[A-Za-z0-9_-]{11}$") && parseMember(v)
        case .circle: return (key == "name" && isName(v)) || (key == "clinicPhone" && matches(str(v), "^[+0-9 ()-]{3,24}$"))
            || (sharingKeys.contains(key) && bool(v) != nil)
        case .caps: return key == "device" && parseCaps(v)
        case .alerts: return matches(key, "^[A-Za-z0-9_-]{8,22}$") && parseAlert(v)
        case .facts: return matches(key, "^[a-z][a-z0-9_]{1,63}$") && factValue(v)
        case .results: return matches(key, "^NCT\\d{8}$") && ["POSSIBLE_MATCH", "NEEDS_CONVERSATION", "NOT_A_MATCH"].contains(str(v) ?? "")
        case .screening: return key == "last" && parseScreening(v)
        case .pulse: return matches(key, "^\\d{4}-\\d{2}-\\d{2}$") && parsePulseDay(v)
        }
    }

    public static func parseCircleDoc(_ v: JSONValue?) -> CircleDoc? {
        guard let o = v?.objectValue, only(o, ["t", "kind", "by", "fields"]), str(o["t"]) == "doc", isDeviceId(o["by"]),
              let kind = DocKind(rawValue: str(o["kind"]) ?? ""), let fields = o["fields"]?.objectValue, let by = str(o["by"]) else { return nil }
        var out: [String: HearthField] = [:]
        for (k, raw) in fields.prefix(400) {
            guard let f = raw.objectValue, only(f, ["v", "at", "by"]), f.keys.contains("v"), isTime(f["at"]), isDeviceId(f["by"]),
                  validField(kind, k, f["v"]), str(f["by"]) == by else { continue }
            out[k] = HearthField(v: f["v"] ?? .null, at: str(f["at"])!, by: by)
        }
        return CircleDoc(kind: kind, by: by, fields: out)
    }

    public static func parseOffer(_ v: JSONValue?) -> [String: JSONValue]? {
        guard let o = v?.objectValue, only(o, ["t", "v", "owner", "ownerSig", "ownerName", "role", "exp"]), str(o["t"]) == "offer",
              int(o["v"]) == format, isPub(o["owner"]), isPub(o["ownerSig"]), isName(o["ownerName"]),
              ["caregiver", "viewer"].contains(str(o["role"]) ?? ""), isTime(o["exp"]) else { return nil }
        return o
    }

    public static func parseAnswer(_ v: JSONValue?) -> [String: JSONValue]? {
        guard let o = v?.objectValue, only(o, ["t", "v", "pub", "sig", "name"]), str(o["t"]) == "answer", int(o["v"]) == format,
              isPub(o["pub"]), isPub(o["sig"]), isName(o["name"]) else { return nil }
        return o
    }

    static let keyFields = ["t", "v", "circle", "epoch", "role", "alertKey", "fullKey", "owner", "ownerSig", "name"]

    static func keysOK(_ o: [String: JSONValue]) -> Bool {
        guard isCircle(o["circle"]), (int(o["epoch"]) ?? 0) >= 1, let role = CircleRole(rawValue: str(o["role"]) ?? ""),
              isSecret(o["alertKey"]), isDeviceId(o["owner"]), isPub(o["ownerSig"]), isName(o["name"]) else { return false }
        return role == .viewer ? o["fullKey"] == nil : isSecret(o["fullKey"])
    }

    public static func parseWelcome(_ v: JSONValue?) -> [String: JSONValue]? {
        guard let o = v?.objectValue, only(o, keyFields), str(o["t"]) == "welcome", int(o["v"]) == format, keysOK(o) else { return nil }
        return o
    }

    public static func parseRekey(_ v: JSONValue?) -> [String: JSONValue]? {
        guard let o = v?.objectValue, only(o, keyFields + ["from"]), str(o["t"]) == "rekey", int(o["v"]) == format,
              isCircle(o["from"]), keysOK(o) else { return nil }
        return o
    }

    public static func parseRequest(_ v: JSONValue?) -> [String: JSONValue]? {
        guard let o = v?.objectValue, only(o, ["t", "v", "id", "from", "name", "prompt", "questions", "at", "audits"]), str(o["t"]) == "judge-req",
              int(o["v"]) == format, matches(str(o["id"]), "^[A-Za-z0-9_-]{22}$"), isPub(o["from"]), isName(o["name"]), isTime(o["at"]),
              let prompt = str(o["prompt"]), prompt.count <= 12_000, prompt.hasPrefix(judgePromptPrefix),
              let qs = o["questions"]?.arrayValue, !qs.isEmpty, qs.count <= 5 else { return nil }
        let ok = qs.allSatisfy { q in
            guard let qo = q.objectValue, only(qo, ["label", "qhash"]) else { return false }
            return matches(str(qo["label"]), "^q[1-5]$") && matches(str(qo["qhash"]), "^[A-Za-z0-9:_-]{1,80}$")
        }
        guard ok else { return nil }
        guard let audits = o["audits"] else { return o }
        let labels = Set(qs.compactMap { str($0.objectValue?["label"]) })
        return auditsOK(audits, labels) ? o : nil
    }

    /** 1 to 5 audit prompts, at most one per question of the batch, each a real audit prompt. */
    static func auditsOK(_ v: JSONValue, _ labels: Set<String>) -> Bool {
        guard let list = v.arrayValue, !list.isEmpty, list.count <= 5 else { return false }
        var seen = Set<String>()
        return list.allSatisfy { a in
            guard let ao = a.objectValue, only(ao, ["label", "prompt"]), let label = str(ao["label"]), labels.contains(label),
                  seen.insert(label).inserted, let prompt = str(ao["prompt"]), prompt.count <= maxAuditPromptChars,
                  prompt.hasPrefix(auditPromptPrefix) else { return false }
            return true
        }
    }

    /** The host's audit readings: an object of at most 5 labels, each a string of at most 1000 characters. */
    static func auditRepliesOK(_ v: JSONValue) -> Bool {
        guard let o = v.objectValue, o.count <= 5 else { return false }
        return o.allSatisfy { k, r in matches(k, "^q[1-5]$") && (str(r)?.count ?? Int.max) <= maxAuditReplyChars }
    }

    /**
     * The host's side of the relayed audit: the labels its own judge reply answered APPLIES or
     * DOES_NOT_APPLY, read loosely (the requester's validator decides what counts), sorted.
     */
    public static func relayAuditLabels(_ text: String) -> [String] {
        var t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.hasPrefix("```"), t.hasSuffix("```"), t.count >= 6 {
            t = String(t.dropFirst(3).dropLast(3))
            if t.hasPrefix("json") { t = String(t.dropFirst(4)) }
            t = t.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let payload = parseJSON(t)
        let list = payload?.objectValue?["verdicts"] ?? payload
        guard let items = list?.arrayValue else { return [] }
        var out = Set<String>()
        for item in items {
            guard let io = item.objectValue, let id = str(io["id"]), matches(id, "^q[1-5]$") else { continue }
            if let v = str(io["verdict"]), v == "APPLIES" || v == "DOES_NOT_APPLY" { out.insert(id) }
        }
        return out.sorted()
    }

    public static func parseResponse(_ v: JSONValue?) -> [String: JSONValue]? {
        guard let o = v?.objectValue, only(o, ["t", "v", "id", "status", "text", "audits"]), str(o["t"]) == "judge-res", int(o["v"]) == format,
              matches(str(o["id"]), "^[A-Za-z0-9_-]{22}$") else { return nil }
        switch str(o["status"]) {
        case "OK": return (str(o["text"])?.count ?? Int.max) <= 4_000 && (o["audits"].map(auditRepliesOK) ?? true) ? o : nil
        case "DECLINED", "UNAVAILABLE": return o["text"] == nil && o["audits"] == nil ? o : nil
        default: return nil
        }
    }
}

// MARK: - Last-writer-wins

public enum HearthLww {
    public static func newer(_ a: HearthField, _ b: HearthField?) -> Bool {
        guard let b else { return true }
        return a.at != b.at ? a.at > b.at : a.by > b.by
    }

    public static func merge(_ maps: [[String: HearthField]]) -> [String: HearthField] {
        var out: [String: HearthField] = [:]
        for m in maps { for (k, f) in m where newer(f, out[k]) { out[k] = f } }
        return out
    }

    public static func values(_ map: [String: HearthField]) -> [String: JSONValue] {
        map.filter { $0.value.v != .null }.mapValues(\.v)
    }
}

// MARK: - Host selection (packages/conformance/hearth/hosts.json)

public struct HostCandidate: Sendable {
    public let deviceId: String
    public let role: CircleRole
    public let canHost: Bool
    public let at: String
    public init(deviceId: String, role: CircleRole, canHost: Bool, at: String) {
        self.deviceId = deviceId; self.role = role; self.canHost = canHost; self.at = at
    }
}

public enum HearthHosts {
    public static let freshMs: Double = 15 * 60_000
    public static let skewMs: Double = 5 * 60_000

    /// ISO 8601 with or without fractional seconds, as milliseconds since 1970; nil when unreadable.
    public static func instantMs(_ s: String) -> Double? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: s) { return (d.timeIntervalSince1970 * 1000).rounded() }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: s).map { $0.timeIntervalSince1970 * 1000 }
    }

    /// Owner or caregiver only (never a viewer); recent and not from the future; compared as instants.
    public static func select(_ candidates: [HostCandidate], selfId: String, nowMs: Double) -> String? {
        var best: (id: String, t: Double)?
        for c in candidates where c.deviceId != selfId && c.canHost && (c.role == .owner || c.role == .caregiver) {
            guard let t = instantMs(c.at), t <= nowMs + skewMs, nowMs - t <= freshMs else { continue }
            if let b = best, t < b.t || (t == b.t && c.deviceId <= b.id) { continue }
            best = (c.deviceId, t)
        }
        return best?.id
    }
}
