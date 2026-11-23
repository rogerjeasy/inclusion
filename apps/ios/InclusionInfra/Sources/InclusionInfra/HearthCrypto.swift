// Hearth cryptography on CryptoKit (format hearth-1), byte-compatible with the web's Web Crypto and
// Android (checked by packages/conformance/hearth/crypto.json): ECDH P-256 boxes (ephemeral key,
// HKDF-SHA256 salted with the ephemeral point, info "hearth-box-v1", AES-256-GCM, ct = point ‖
// ciphertext ‖ tag), ECDSA P-256 / SHA-256 signatures as 64-byte r‖s, HMAC-SHA256 document ids.
// Private keys are kept as JWK-style JSON {kty, crv, d, x, y} inside the encrypted vault only.
import CryptoKit
import Foundation
import InclusionApplication
import InclusionDomain

public struct HearthCrypto: HearthCryptoPort {
    public init() {}

    private func b64(_ d: Data) -> String { Sealing.b64url(d) }
    private func unb64(_ s: String) -> Data? { Sealing.fromB64url(s) }

    private func jwk(_ raw: Data, x963 pub: Data) -> String {
        let x = pub.subdata(in: 1..<33), y = pub.subdata(in: 33..<65)
        return #"{"crv":"P-256","d":"\#(b64(raw))","kty":"EC","x":"\#(b64(x))","y":"\#(b64(y))"}"#
    }

    private func d(_ jwkText: String) -> Data? {
        guard let v = try? InclusionDomain.JSONValue.parse(jwkText), let d = v["d"]?.stringValue else { return nil }
        return unb64(d)
    }

    public func newDeviceKey() -> DeviceKey {
        let box = P256.KeyAgreement.PrivateKey()
        let sig = P256.Signing.PrivateKey()
        return DeviceKey(pub: b64(box.publicKey.x963Representation), priv: jwk(box.rawRepresentation, x963: box.publicKey.x963Representation),
                         sigPub: b64(sig.publicKey.x963Representation), sigPriv: jwk(sig.rawRepresentation, x963: sig.publicKey.x963Representation))
    }

    private func sha(_ s: String) -> Data { Data(SHA256.hash(data: Data(s.utf8))) }

    public func keyId(_ pub: String) -> String { b64(sha(HearthEnvelope.keyIdMaterial(pub)).prefix(8)) }
    public func randomId() -> String { b64(Sealing.random(16)) }
    public func newSecret() -> String { b64(Sealing.random(32)) }
    public func newPairCode() -> String { HearthPairing.code(fromBytes: [UInt8](Sealing.random(10))) }

    public func pairKeys(_ code: String) -> (pairId: String, key: String) {
        let key = HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: Data(code.utf8)), salt: Data(HearthPairing.keySalt.utf8),
                                         info: Data(HearthPairing.keyInfo.utf8), outputByteCount: 32)
        return (b64(sha(HearthPairing.idMaterial(code)).prefix(16)), b64(key.withUnsafeBytes { Data($0) }))
    }

    public func sas(pairId: String, ownerPub: String, ownerSig: String, joinerPub: String, joinerSig: String) -> String {
        HearthPairing.sas(fromDigest: [UInt8](sha(HearthPairing.sasMaterial(pairId: pairId, ownerPub: ownerPub, ownerSig: ownerSig,
                                                                              joinerPub: joinerPub, joinerSig: joinerSig))))
    }

    public func docId(alertKey: String, label: String) -> String {
        let mac = HMAC<SHA256>.authenticationCode(for: Data(label.utf8), using: SymmetricKey(data: unb64(alertKey) ?? Data()))
        return b64(Data(mac).prefix(16))
    }

    public func sign(_ sigPriv: String, _ text: String) -> String? {
        guard let raw = d(sigPriv), let key = try? P256.Signing.PrivateKey(rawRepresentation: raw),
              let s = try? key.signature(for: Data(text.utf8)) else { return nil }
        return b64(s.rawRepresentation)
    }

    public func verify(_ sigPub: String, _ text: String, _ sig: String) -> Bool {
        guard let pub = unb64(sigPub), let key = try? P256.Signing.PublicKey(x963Representation: pub),
              let raw = unb64(sig), raw.count == 64, let s = try? P256.Signing.ECDSASignature(rawRepresentation: raw) else { return false }
        return key.isValidSignature(s, for: Data(text.utf8))
    }

    private func text(_ v: InclusionDomain.JSONValue) -> Data {
        let e = JSONEncoder()
        e.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return (try? e.encode(v)) ?? Data("null".utf8)
    }

    struct HearthCryptoError: Error {}

    public func seal(key: String, aad: String, _ value: InclusionDomain.JSONValue) throws -> SealedBox {
        guard let k = unb64(key), k.count == 32 else { throw HearthCryptoError() }
        let (ct, iv) = try Sealing.seal(key: k, text(value), aad: aad)
        return SealedBox(ct: ct, iv: iv)
    }

    public func open(key: String, aad: String, _ box: SealedBox) throws -> InclusionDomain.JSONValue {
        guard let k = unb64(key) else { throw HearthCryptoError() }
        let pt = try Sealing.unseal(key: k, ct: box.ct, iv: box.iv, aad: aad)
        return try InclusionDomain.JSONValue.parse(String(decoding: pt, as: UTF8.self))
    }

    private func boxKey(_ shared: SharedSecret, eph: Data) -> Data {
        shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: eph, sharedInfo: Data(HearthEnvelope.boxInfo.utf8), outputByteCount: 32)
            .withUnsafeBytes { Data($0) }
    }

    public func sealTo(pub: String, aad: String, _ value: InclusionDomain.JSONValue) throws -> SealedBox {
        guard let raw = unb64(pub) else { throw HearthCryptoError() }
        let peer = try P256.KeyAgreement.PublicKey(x963Representation: raw)
        let eph = P256.KeyAgreement.PrivateKey()
        let ephRaw = eph.publicKey.x963Representation
        let (ct, iv) = try Sealing.seal(key: boxKey(try eph.sharedSecretFromKeyAgreement(with: peer), eph: ephRaw), text(value), aad: aad)
        return SealedBox(ct: ephRaw + ct, iv: iv)
    }

    public func openWith(priv: String, aad: String, _ box: SealedBox) throws -> InclusionDomain.JSONValue {
        guard box.ct.count > 65 + 16, let raw = d(priv) else { throw HearthCryptoError() }
        let me = try P256.KeyAgreement.PrivateKey(rawRepresentation: raw)
        let ephRaw = box.ct.prefix(65)
        let peer = try P256.KeyAgreement.PublicKey(x963Representation: ephRaw)
        let pt = try Sealing.unseal(key: boxKey(try me.sharedSecretFromKeyAgreement(with: peer), eph: Data(ephRaw)),
                                    ct: Data(box.ct.dropFirst(65)), iv: box.iv, aad: aad)
        return try InclusionDomain.JSONValue.parse(String(decoding: pt, as: UTF8.self))
    }
}
