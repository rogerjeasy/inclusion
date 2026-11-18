// Caregiver profiles (REC-14; mirror apps/web/src/application/patient/profiles.ts): several people
// on one device, such as a parent or a spouse. Each profile's facts live in their own vault, with
// their own Keychain key, so they are encrypted separately. The list of profiles, with the names the
// caregiver chose, is kept encrypted in the account's own vault. The account holder's workspace is
// the profile with id nil.
import Foundation
import InclusionDomain

public struct Profile: Sendable, Equatable, Identifiable {
    /// Random, base-36.
    public let id: String
    /// What the caregiver calls them ("Mom"). Stays on the device, encrypted.
    public var label: String
    public let createdAt: String
}

public struct ProfilesIndex: Sendable, Equatable {
    /// The open workspace; nil = the account holder's own.
    public var active: String?
    public var list: [Profile]
    public init(active: String? = nil, list: [Profile] = []) { self.active = active; self.list = list }
    public static let empty = ProfilesIndex()
}

public let PROFILES_KEY = "profiles"
public let MAX_PROFILES = 6
public let MAX_LABEL = 40

/// The vault owner for a profile: separate files, separate key.
public func profileOwner(_ owner: String, _ id: String?) -> String { id.map { "\(owner).p.\($0)" } ?? owner }

private func validId(_ s: String) -> Bool { (try? #/^[a-z0-9]{8,16}$/#.wholeMatch(in: s)) != nil }

public func parseProfiles(_ raw: JSONValue?) -> ProfilesIndex {
    guard let r = raw, r["v"]?.finiteNumber == 1, let list = r["list"]?.arrayValue else { return .empty }
    let profiles = Array(list.compactMap { p -> Profile? in
        guard let id = p["id"]?.stringValue, validId(id), let label = p["label"]?.stringValue, let at = p["createdAt"]?.stringValue else { return nil }
        return Profile(id: id, label: label, createdAt: at)
    }.prefix(MAX_PROFILES))
    let active = r["active"]?.stringValue.flatMap { a in profiles.contains { $0.id == a } ? a : nil }
    return ProfilesIndex(active: active, list: profiles)
}

public func encodeProfiles(_ idx: ProfilesIndex) -> JSONValue {
    .object(["v": 1, "active": idx.active.map(JSONValue.string) ?? .null,
             "list": .array(idx.list.map { .object(["id": .string($0.id), "label": .string($0.label), "createdAt": .string($0.createdAt)]) })])
}

public func cleanLabel(_ label: String) -> String? {
    let s = String(label.split(whereSeparator: \.isWhitespace).joined(separator: " ").prefix(MAX_LABEL))
    return s.isEmpty ? nil : s
}

/// A new random profile id from a uniform [0, 1) source.
public func newProfileId(_ random: () -> Double) -> String {
    let digits = Array("0123456789abcdefghijklmnopqrstuvwxyz")
    return String((0..<12).map { _ in digits[min(35, Int(random() * 36))] })
}

public func addProfile(_ idx: ProfilesIndex, _ label: String, id: String, at: String) -> ProfilesIndex? {
    guard let l = cleanLabel(label), idx.list.count < MAX_PROFILES, validId(id), !idx.list.contains(where: { $0.id == id }) else { return nil }
    return ProfilesIndex(active: id, list: idx.list + [Profile(id: id, label: l, createdAt: at)])
}

public func renameProfile(_ idx: ProfilesIndex, _ id: String, _ label: String) -> ProfilesIndex {
    guard let l = cleanLabel(label) else { return idx }
    return ProfilesIndex(active: idx.active, list: idx.list.map { var p = $0; if p.id == id { p.label = l }; return p })
}

public func removeProfile(_ idx: ProfilesIndex, _ id: String) -> ProfilesIndex {
    ProfilesIndex(active: idx.active == id ? nil : idx.active, list: idx.list.filter { $0.id != id })
}

public func switchProfile(_ idx: ProfilesIndex, _ id: String?) -> ProfilesIndex {
    if let id, !idx.list.contains(where: { $0.id == id }) { return idx }
    return ProfilesIndex(active: id, list: idx.list)
}
