// AES-256-GCM sealing, byte-compatible with the web's Web Crypto (12-byte nonce, 128-bit tag appended
// to the ciphertext), for the brief relay; and the vault and ledger built on the same primitive.
import CryptoKit
import Foundation
import InclusionApplication
import InclusionDomain
import Security

public enum Sealing {
    public static func b64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    public static func fromB64url(_ s: String) -> Data? {
        var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while t.count % 4 != 0 { t += "=" }
        return Data(base64Encoded: t)
    }

    public static func random(_ n: Int) -> Data { Data(SymmetricKey(size: .init(bitCount: n * 8)).withUnsafeBytes { Array($0) }) }

    /// Returns (ciphertext‖tag, iv) as Web Crypto produces them.
    public static func seal(key: Data, _ plaintext: Data, aad: String) throws -> (ct: Data, iv: Data) {
        let box = try AES.GCM.seal(plaintext, using: SymmetricKey(data: key), authenticating: Data(aad.utf8))
        return (box.ciphertext + box.tag, Data(box.nonce))
    }

    public static func unseal(key: Data, ct: Data, iv: Data, aad: String) throws -> Data {
        guard key.count == 32, ct.count >= 16 else { throw CryptoKitError.incorrectKeySize }
        let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: iv), ciphertext: ct.prefix(ct.count - 16), tag: ct.suffix(16))
        return try AES.GCM.open(box, using: SymmetricKey(data: key), authenticating: Data(aad.utf8))
    }
}

/// JSONValue ⇄ JSON text (the engine's parser for reading; a compact writer for storing).
enum JSONText {
    static func write(_ v: JSONValue) -> String { RecordsJSONText.text(v) }
    static func read(_ data: Data) -> JSONValue? { (String(data: data, encoding: .utf8)).flatMap { try? JSONValue.parse($0) } }
}

/// Compact JSON writer (unsorted keys are fine here; strings are fully escaped).
enum RecordsJSONText {
    static func text(_ v: JSONValue) -> String {
        switch v {
        case .null: return "null"
        case .bool(let b): return b ? "true" : "false"
        case .number(let n): return n.rounded() == n && abs(n) < 1e15 ? String(Int64(n)) : String(n)
        case .string(let s):
            let data = try! JSONSerialization.data(withJSONObject: [s], options: [.fragmentsAllowed])
            let arr = String(decoding: data, as: UTF8.self)
            return String(arr.dropFirst().dropLast())
        case .array(let a): return "[" + a.map(text).joined(separator: ",") + "]"
        case .object(let o): return "{" + o.map { text(.string($0.key)) + ":" + text($0.value) }.joined(separator: ",") + "}"
        }
    }
}

// MARK: - Vault (PRV-09)

/// Every record sealed with AES-256-GCM under a key kept in the Keychain (this device only, never
/// synced or backed up). One vault per user, demo instance or caregiver profile (REC-14), each with
/// its own key and its own folder. Wipe deletes the key first.
public actor KeychainVault: VaultPort {
    private let account: String
    private let service: String
    private let dir: URL

    public init(owner: String, service: String = "app.inclusion.vault", base: URL? = nil) {
        let slug = SHA256.hash(data: Data(owner.utf8)).prefix(16).map { String(format: "%02x", $0) }.joined()
        account = "vault-\(slug)"
        self.service = service
        let root = base ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        dir = root.appendingPathComponent(account, isDirectory: true)
    }

    private func query() -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
    }

    /// The vault's key, created on first use. nil if the Keychain refuses: then nothing is written,
    /// because data sealed under a key that was never stored could never be read again.
    private func key() -> Data? {
        var q = query()
        q[kSecReturnData as String] = true
        var out: CFTypeRef?
        if SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data, d.count == 32 { return d }
        let fresh = Sealing.random(32)
        var add = query()
        add[kSecValueData as String] = fresh
        add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(add as CFDictionary, nil) == errSecSuccess ? fresh : nil
    }

    private func file(_ k: String) -> URL {
        dir.appendingPathComponent(SHA256.hash(data: Data(k.utf8)).prefix(16).map { String(format: "%02x", $0) }.joined() + ".bin")
    }

    public func get(_ k: String) -> InclusionDomain.JSONValue? {
        guard let blob = try? Data(contentsOf: file(k)), blob.count > 12 else { return nil }
        // Wrong key (after a wipe) or tampering: treat as absent, never as data.
        guard let key = key(), let pt = try? Sealing.unseal(key: key, ct: blob.dropFirst(12), iv: blob.prefix(12), aad: k) else { return nil }
        return JSONText.read(pt)
    }

    public func set(_ k: String, _ v: InclusionDomain.JSONValue) {
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        guard let key = key(), let (ct, iv) = try? Sealing.seal(key: key, Data(JSONText.write(v).utf8), aad: k) else { return }
        try? (iv + ct).write(to: file(k), options: [.atomic, .completeFileProtection])
    }

    /// The key can't be read while the device is locked (it is "when unlocked, this device only").
    public func isReadable() -> Bool {
        var q = query()
        q[kSecReturnData as String] = true
        var out: CFTypeRef?
        return SecItemCopyMatching(q as CFDictionary, &out) != errSecInteractionNotAllowed
    }

    public func delete(_ k: String) { try? FileManager.default.removeItem(at: file(k)) }

    public func wipe() {
        SecItemDelete(query() as CFDictionary) // the key first
        try? FileManager.default.removeItem(at: dir)
    }
}

/// The privacy ledger, append-only, inside the current vault.
public actor VaultLedger: LedgerPort {
    private var vault: VaultPort?
    private var entries: [LedgerEntry] = []
    public init() {}

    public func bind(_ v: VaultPort?) async {
        vault = v
        entries = ((await v?.get("ledger"))?.arrayValue ?? []).compactMap { j in
            guard let p = j["purpose"]?.stringValue.flatMap(LedgerPurpose.init(rawValue:)), let c = j["dataClass"]?.stringValue.flatMap(DataClass.init(rawValue:)) else { return nil }
            return LedgerEntry(id: j["id"]?.stringValue ?? "", at: j["at"]?.stringValue ?? "",
                               NewLedgerEntry(host: j["host"]?.stringValue ?? "", purpose: p, bytesOut: Int(j["bytesOut"]?.finiteNumber ?? 0),
                                              bytesIn: Int(j["bytesIn"]?.finiteNumber ?? 0), dataClass: c, carriesPatientData: j["carriesPatientData"] == true))
        }
    }

    public func append(_ e: NewLedgerEntry) async {
        entries = Array((entries + [LedgerEntry(id: UUID().uuidString, at: ISO8601DateFormatter().string(from: Date()), e)]).suffix(2000))
        await vault?.set("ledger", .array(entries.map { e in
            .object(["id": .string(e.id), "at": .string(e.at), "host": .string(e.host), "purpose": .string(e.purpose.rawValue), "bytesOut": .number(Double(e.bytesOut)),
                     "bytesIn": .number(Double(e.bytesIn)), "dataClass": .string(e.dataClass.rawValue), "carriesPatientData": .bool(e.carriesPatientData)])
        }))
    }

    public func list() -> [LedgerEntry] { entries.reversed() }
}
