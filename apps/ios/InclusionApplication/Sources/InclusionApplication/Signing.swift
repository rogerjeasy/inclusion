// Signed trial bundle (TRI-11, contract C1; packages/conformance/signing/README.md). buildBundle
// signs each manifest with an ECDSA P-256 / SHA-256 key held in Cloud KMS; the app embeds the public
// keys (keys.json) and refuses a manifest, and therefore a bundle, whose signature does not verify.
// The decisions live here; the signature check itself is CryptoKit, in InclusionInfra.
import Foundation
import InclusionDomain

public struct SigningKey: Sendable, Equatable {
    public let keyId: String
    /// SubjectPublicKeyInfo, DER.
    public let spki: Data
    public init(keyId: String, spki: Data) { self.keyId = keyId; self.spki = spki }
}

public struct SigningKeysError: Error, Equatable, Sendable { public let message: String }

/// keys.json: `{"keys":[{"keyId","alg":"ECDSA_P256_SHA256","spki"}]}`. An entry that fails to parse
/// is an error, never silently dropped (C1).
public func parseSigningKeys(_ json: JSONValue?) throws(SigningKeysError) -> [SigningKey] {
    guard let list = json?["keys"]?.arrayValue else { throw SigningKeysError(message: "keys.json has no keys array") }
    var out: [SigningKey] = []
    for (i, k) in list.enumerated() {
        guard let id = k["keyId"]?.stringValue, !id.isEmpty, k["alg"]?.stringValue == "ECDSA_P256_SHA256",
              let b64 = k["spki"]?.stringValue, let der = Data(base64Encoded: b64), !der.isEmpty else {
            throw SigningKeysError(message: "keys.json entry \(i) is not a P-256 public key")
        }
        guard !out.contains(where: { $0.keyId == id }) else { throw SigningKeysError(message: "keys.json repeats \(id)") }
        out.append(SigningKey(keyId: id, spki: der))
    }
    return out
}

/// The exact UTF-8 text buildBundle signs: fields joined with "\n", no trailing newline.
public func manifestMessage(_ m: BundleManifest) -> String {
    ["inclusion-bundle-manifest-1", m.scope, String(m.version), m.path, m.sha256, String(m.bytes), String(m.trials),
     m.schemaVersion, m.namedQuery, m.builtAt].joined(separator: "\n")
}

public protocol SignatureVerifier: Sendable {
    /// ECDSA P-256 over SHA-256 of `message`, with a DER signature and an SPKI DER public key.
    func verify(message: Data, signature: Data, spki: Data) -> Bool
}

public enum ManifestTrust: Sendable, Equatable {
    /// Signed by a key this build trusts.
    case verified(keyId: String)
    /// No production key is embedded and this is a debug or test build: the sha256 check alone.
    case unsignedDevelopment
    case rejected
}

/// Whether a manifest may be used at all. With at least one trusted key, an unsigned or badly
/// signed manifest is rejected. Without keys, only debug and test builds (`allowUnsigned`) fall back
/// to today's sha256 check; a release build rejects everything (and refuses to build, see project.yml).
public func checkManifest(_ m: BundleManifest, keys: [SigningKey], allowUnsigned: Bool, verifier: SignatureVerifier) -> ManifestTrust {
    if keys.isEmpty { return allowUnsigned ? .unsignedDevelopment : .rejected }
    guard let id = m.keyId, let key = keys.first(where: { $0.keyId == id }), let b64 = m.signature,
          let sig = Data(base64Encoded: b64), !sig.isEmpty else { return .rejected }
    return verifier.verify(message: Data(manifestMessage(m).utf8), signature: sig, spki: key.spki) ? .verified(keyId: id) : .rejected
}
