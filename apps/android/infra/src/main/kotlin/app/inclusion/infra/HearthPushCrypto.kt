// Hearth push formats on Android (packages/conformance/hearth/push.json), byte-compatible with the
// web adapter and the hearthPing function:
//   pushAuthKey = HKDF-SHA256(ikm = alertKey, salt = "", info = "inclusion-hearth-push-v1", 32 bytes);
//   registration MAC = HMAC-SHA256(pushAuthKey, "reg\n<slot>\n<SHA-256(token)>\n<ts>")[0..16];
//   ping MAC = HMAC-SHA256(pushAuthKey, "ping\n<pingId>\n<slot>\n<ts>")[0..16]; all base64url.
package app.inclusion.infra

import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

object HearthPushCrypto {
    const val INFO = "inclusion-hearth-push-v1"

    private fun hmac(key: ByteArray, data: ByteArray): ByteArray =
        Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(data) }

    /** RFC 5869 with an empty salt (HashLen zero bytes), one 32-byte block. */
    fun pushAuthKey(alertKey: String): String {
        val prk = hmac(ByteArray(32), Sealing.fromB64url(alertKey))
        return Sealing.b64url(hmac(prk, INFO.toByteArray() + byteArrayOf(1)))
    }

    fun tokenHash(token: String): String = Sealing.b64url(MessageDigest.getInstance("SHA-256").digest(token.toByteArray()))

    private fun mac16(key: String, text: String) = Sealing.b64url(hmac(Sealing.fromB64url(key), text.toByteArray()).copyOf(16))

    fun registrationMac(key: String, slot: String, token: String, ts: Long) = mac16(key, "reg\n$slot\n${tokenHash(token)}\n$ts")

    fun pingMac(key: String, pingId: String, slot: String, ts: Long) = mac16(key, "ping\n$pingId\n$slot\n$ts")
}
