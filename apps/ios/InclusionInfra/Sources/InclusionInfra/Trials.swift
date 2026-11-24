// The trial bundle (PRV-06, TRI-11): the same public download for everyone, from Firebase Hosting.
// The manifest must carry a valid signature from a key this build embeds (keys.json); then the
// bundle's bytes must match the manifest's sha256 and length; only then does Firestore load them.
import CryptoKit
import Foundation
import InclusionApplication
import InclusionDomain

/// ECDSA P-256 / SHA-256 with CryptoKit: SPKI DER public keys, DER signatures (as Cloud KMS returns).
public struct P256Verifier: SignatureVerifier {
    public init() {}
    public func verify(message: Data, signature: Data, spki: Data) -> Bool {
        guard let key = try? P256.Signing.PublicKey(derRepresentation: spki),
              let sig = try? P256.Signing.ECDSASignature(derRepresentation: signature) else { return false }
        return key.isValidSignature(sig, for: message)
    }
}

/// The keys a build trusts. A keys.json that fails to parse yields nil: nothing verifies (fail closed).
public func loadSigningKeys(_ url: URL?) -> [SigningKey]? {
    guard let url, let text = try? String(contentsOf: url, encoding: .utf8), let json = try? JSONValue.parse(text) else { return nil }
    return try? parseSigningKeys(json)
}

/// Debug and test builds may fall back to the sha256 check while no production key exists.
#if DEBUG
public let ALLOW_UNSIGNED_BUNDLE = true
#else
public let ALLOW_UNSIGNED_BUNDLE = false
#endif

public final class BundleTrials: TrialsPort, @unchecked Sendable {
    private let egress: Egress
    private let keys: [SigningKey]?
    private let allowUnsigned: Bool
    private let defaults: UserDefaults
    private let key = "inclusion.trialBundle"

    public init(egress: Egress, keys: [SigningKey]?, allowUnsigned: Bool = ALLOW_UNSIGNED_BUNDLE, defaults: UserDefaults = .standard) {
        self.egress = egress; self.keys = keys; self.allowUnsigned = allowUnsigned; self.defaults = defaults
    }

    private func installed() -> InstalledBundle? {
        guard let s = defaults.string(forKey: key), let j = try? JSONValue.parse(s), let v = j["version"]?.finiteNumber,
              let sha = j["sha256"]?.stringValue, let q = j["namedQuery"]?.stringValue, let b = j["builtAt"]?.stringValue else { return nil }
        return InstalledBundle(version: Int(v), sha256: sha, trials: Int(j["trials"]?.finiteNumber ?? 0), namedQuery: q, builtAt: b)
    }

    public func sync() async -> TrialsSync {
        let current = installed()
        let now = ISO8601DateFormatter().string(from: Date())
        func ready(_ b: InstalledBundle, _ updated: Bool) -> TrialsSync { .ready(b, updated: updated, stale: isStale(b.builtAt, nowIso: now)) }
        func fallback(_ r: TrialsUnavailable) -> TrialsSync { current.map { ready($0, false) } ?? .unavailable(r) }
        let manifest: BundleManifest
        do {
            let (code, body) = try await egress.get(MANIFEST_PATH, purpose: .TRIAL_LIST_CHECK)
            if code == 404 { return fallback(.NOT_PUBLISHED) }
            guard (200..<300).contains(code) else { return fallback(.OFFLINE) }
            guard let j = JSONText.read(body.value), let m = parseManifest(j) else { return fallback(.INVALID) }
            manifest = m
        } catch { return fallback(.OFFLINE) }
        // TRI-11: an unsigned or badly signed manifest is never used.
        guard let keys, checkManifest(manifest, keys: keys, allowUnsigned: allowUnsigned, verifier: P256Verifier()) != .rejected else {
            return fallback(.INVALID)
        }
        switch planSync(current, manifest) {
        case .rejectSchema: return fallback(.SCHEMA)
        case .keep: if let c = current { return ready(c, false) }
        case .download: break
        }
        guard let (code, bytes) = try? await egress.get(manifest.path, purpose: .TRIAL_LIST_DOWNLOAD), (200..<300).contains(code) else { return fallback(.OFFLINE) }
        // Integrity: only the exact bytes the signed manifest names are ever loaded.
        guard bytes.value.count == manifest.bytes, SHA256Hex.of(bytes.value) == manifest.sha256 else { return fallback(.INVALID) }
        do { try await egress.cacheBundle(bytes) } catch { return fallback(.INVALID) }
        let next = installedFrom(manifest)
        defaults.set(JSONText.write(.object(["version": .number(Double(next.version)), "sha256": .string(next.sha256), "trials": .number(Double(next.trials)),
                                             "namedQuery": .string(next.namedQuery), "builtAt": .string(next.builtAt)])), forKey: key)
        return ready(next, true)
    }

    private let packCache = NSCache<NSNumber, NSString>()

    /// The public demo pack for a bundle version (answers prepared in advance for the synthetic demo
    /// patients), the same file for everyone, cached in memory. When this trial list has no pack yet,
    /// the newest pack of the few lists before it is used (demoPackVersions): its answers are keyed by
    /// question text, so they still answer every unchanged question. Nil when none is published.
    public func demoPack(_ bundleVersion: Int) async -> InclusionDomain.JSONValue? {
        await firstDemoPack(demoPackVersions(bundleVersion)) { await self.demoPackFile($0) }
    }

    private func demoPackFile(_ version: Int) async -> InclusionDomain.JSONValue? {
        if let s = packCache.object(forKey: NSNumber(value: version)) { return try? JSONValue.parse(s as String) }
        guard let (code, body) = try? await egress.get(demoPackPath(version), purpose: .TRIAL_LIST_DOWNLOAD), (200..<300).contains(code),
              let text = String(data: body.value, encoding: .utf8) else { return nil }
        packCache.setObject(text as NSString, forKey: NSNumber(value: version))
        return try? JSONValue.parse(text)
    }

    /// Daily Pulse: the published triage program rides in the same bundle (TRIAGE_QUERY in functions).
    public func triageProgram() async -> InclusionDomain.JSONValue? {
        guard installed() != nil, let first = await egress.cachedPrograms(namedQuery: "oncology-us-triage").first,
              let data = try? JSONSerialization.data(withJSONObject: first) else { return nil }
        return try? JSONDecoder().decode(JSONValue.self, from: data)
    }

    public func programs() async -> [CriteriaProgram] {
        guard let current = installed() else { return [] }
        return await egress.cachedPrograms(namedQuery: current.namedQuery).compactMap { program in
            guard let data = try? JSONSerialization.data(withJSONObject: program) else { return nil }
            return try? JSONDecoder().decode(CriteriaProgram.self, from: data)
        }
    }
}

enum SHA256Hex {
    static func of(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }
}

/// The first pack found, trying `versions` in order (newest first).
func firstDemoPack(_ versions: [Int], _ fetch: (Int) async -> InclusionDomain.JSONValue?) async -> InclusionDomain.JSONValue? {
    for v in versions {
        if let pack = await fetch(v) { return pack }
    }
    return nil
}
