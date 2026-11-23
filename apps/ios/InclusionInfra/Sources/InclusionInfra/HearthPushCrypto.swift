// Hearth push formats on iOS (packages/conformance/hearth/push.json), byte-compatible with the web
// and Android adapters and the hearthPing function:
//   pushAuthKey = HKDF-SHA256(ikm = alertKey, salt = "", info = "inclusion-hearth-push-v1", 32 bytes);
//   registration MAC = HMAC-SHA256(pushAuthKey, "reg\n<slot>\n<SHA-256(token)>\n<ts>")[0..16];
//   ping MAC = HMAC-SHA256(pushAuthKey, "ping\n<pingId>\n<slot>\n<ts>")[0..16]; all base64url.
import CryptoKit
import Foundation

public enum HearthPushCrypto {
    public static let info = "inclusion-hearth-push-v1"

    public static func pushAuthKey(alertKey: String) -> String {
        let key = HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: unb64(alertKey) ?? Data()), salt: Data(),
                                         info: Data(info.utf8), outputByteCount: 32)
        return b64(key.withUnsafeBytes { Data($0) })
    }

    public static func tokenHash(_ token: String) -> String { b64(Data(SHA256.hash(data: Data(token.utf8)))) }

    private static func mac16(_ key: String, _ text: String) -> String {
        b64(Data(HMAC<SHA256>.authenticationCode(for: Data(text.utf8), using: SymmetricKey(data: unb64(key) ?? Data()))).prefix(16))
    }

    public static func registrationMac(key: String, slot: String, token: String, ts: Int64) -> String {
        mac16(key, "reg\n\(slot)\n\(tokenHash(token))\n\(ts)")
    }

    public static func pingMac(key: String, pingId: String, slot: String, ts: Int64) -> String {
        mac16(key, "ping\n\(pingId)\n\(slot)\n\(ts)")
    }

    static func b64(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    static func unb64(_ s: String) -> Data? {
        var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while t.count % 4 != 0 { t += "=" }
        return Data(base64Encoded: t)
    }
}
