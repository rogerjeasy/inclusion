// Hearth cryptography on Android (format hearth-1), byte-compatible with the web's Web Crypto and
// iOS CryptoKit (checked by packages/conformance/hearth/crypto.json):
//   - ECDH P-256 for boxes (ephemeral key, HKDF-SHA256 with the ephemeral public key as salt and
//     "hearth-box-v1" as info, AES-256-GCM; ct = ephemeral point ‖ ciphertext);
//   - ECDSA P-256 / SHA-256 signatures as 64-byte r‖s (converted from and to Java's DER);
//   - public keys as 65-byte uncompressed points, private keys as JWKs {kty, crv, d, x, y}.
// The circle keys live only inside the workspace's Tink-encrypted vault. The Android Keystore can't
// hold them: the protocol needs the same raw keys on every platform and ECDH with ephemeral peers
// on every supported API level, so the vault's own Keystore-backed key protects them instead.
package app.inclusion.infra

import app.inclusion.application.DeviceKey
import app.inclusion.application.HearthCryptoPort
import app.inclusion.application.SealedBox
import app.inclusion.domain.hearth.Envelope
import app.inclusion.domain.hearth.Pairing
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class HearthCrypto(private val random: SecureRandom = SecureRandom()) : HearthCryptoPort {
    private val params: ECParameterSpec = AlgorithmParameters.getInstance("EC").run {
        init(ECGenParameterSpec("secp256r1"))
        getParameterSpec(ECParameterSpec::class.java)
    }
    private val b64 = Sealing::b64url
    private val unb64 = Sealing::fromB64url

    private fun bytes(n: Int) = ByteArray(n).also(random::nextBytes)
    private fun sha256(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b)
    private fun hmac(key: ByteArray, data: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(data) }
    private fun hkdf(ikm: ByteArray, salt: ByteArray, info: String): ByteArray =
        hmac(hmac(salt, ikm), info.toByteArray() + byteArrayOf(1)).copyOf(32)

    private fun fixed(n: BigInteger): ByteArray {
        val b = n.toByteArray()
        return when {
            b.size == 32 -> b
            b.size > 32 -> b.copyOfRange(b.size - 32, b.size)
            else -> ByteArray(32 - b.size) + b
        }
    }

    private fun rawPub(k: ECPublicKey) = byteArrayOf(4) + fixed(k.w.affineX) + fixed(k.w.affineY)
    private fun pubOf(raw: ByteArray): PublicKey {
        require(raw.size == 65 && raw[0] == 4.toByte()) { "bad-point" }
        val point = ECPoint(BigInteger(1, raw.copyOfRange(1, 33)), BigInteger(1, raw.copyOfRange(33, 65)))
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(point, params))
    }
    private fun privOf(jwk: JsonObject): PrivateKey =
        KeyFactory.getInstance("EC").generatePrivate(ECPrivateKeySpec(BigInteger(1, unb64(jwk["d"]!!.jsonPrimitive.content)), params))

    private fun pair(): Pair<String, JsonObject> {
        val kp = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1"), random) }.generateKeyPair()
        val pub = kp.public as ECPublicKey
        val jwk = buildJsonObject {
            put("kty", "EC"); put("crv", "P-256")
            put("d", b64(fixed((kp.private as ECPrivateKey).s)))
            put("x", b64(fixed(pub.w.affineX))); put("y", b64(fixed(pub.w.affineY)))
        }
        return b64(rawPub(pub)) to jwk
    }

    override fun newDeviceKey(): DeviceKey {
        val (pub, priv) = pair()
        val (sigPub, sigPriv) = pair()
        return DeviceKey(pub, priv, sigPub, sigPriv)
    }

    override fun keyId(pub: String) = b64(sha256(Envelope.keyIdMaterial(pub).toByteArray()).copyOf(8))
    override fun newSecret() = b64(bytes(32))
    override fun randomId() = b64(bytes(16))
    override fun newPairCode() = Pairing.codeFromBytes(bytes(10))
    override fun pairKeys(code: String) =
        b64(sha256(Pairing.idMaterial(code).toByteArray()).copyOf(16)) to b64(hkdf(code.toByteArray(), Pairing.KEY_SALT.toByteArray(), Pairing.KEY_INFO))
    override fun sas(pairId: String, ownerPub: String, ownerSig: String, joinerPub: String, joinerSig: String) =
        Pairing.sasFromDigest(sha256(Pairing.sasMaterial(pairId, ownerPub, ownerSig, joinerPub, joinerSig).toByteArray()))
    override fun docId(alertKey: String, label: String) = b64(hmac(unb64(alertKey), label.toByteArray()).copyOf(16))

    override fun sign(sigPriv: JsonObject, text: String): String {
        val der = Signature.getInstance("SHA256withECDSA").run { initSign(privOf(sigPriv)); update(text.toByteArray()); sign() }
        return b64(derToRaw(der))
    }

    override fun verify(sigPub: String, text: String, sig: String): Boolean = runCatching {
        val raw = unb64(sig)
        raw.size == 64 && Signature.getInstance("SHA256withECDSA").run {
            initVerify(pubOf(unb64(sigPub))); update(text.toByteArray()); verify(rawToDer(raw))
        }
    }.getOrDefault(false)

    override fun seal(key: String, aad: String, value: JsonElement): SealedBox {
        val (ct, iv) = Sealing.seal(unb64(key).also { require(it.size == 32) }, value.toString().toByteArray(), aad)
        return SealedBox(ct, iv)
    }

    override fun open(key: String, aad: String, box: SealedBox): JsonElement =
        Envelope.parseJson(String(Sealing.unseal(unb64(key), box.ct, box.iv, aad), Charsets.UTF_8)) ?: error("not-json")

    override fun sealTo(pub: String, aad: String, value: JsonElement): SealedBox {
        val eph = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1"), random) }.generateKeyPair()
        val ephRaw = rawPub(eph.public as ECPublicKey)
        val z = KeyAgreement.getInstance("ECDH").run { init(eph.private); doPhase(pubOf(unb64(pub)), true); generateSecret() }
        val (ct, iv) = Sealing.seal(hkdf(z, ephRaw, Envelope.BOX_INFO), value.toString().toByteArray(), aad)
        return SealedBox(ephRaw + ct, iv)
    }

    override fun openWith(priv: JsonObject, aad: String, box: SealedBox): JsonElement {
        require(box.ct.size > 65 + 16) { "short-box" }
        val ephRaw = box.ct.copyOfRange(0, 65)
        val z = KeyAgreement.getInstance("ECDH").run { init(privOf(priv)); doPhase(pubOf(ephRaw), true); generateSecret() }
        val pt = Sealing.unseal(hkdf(z, ephRaw, Envelope.BOX_INFO), box.ct.copyOfRange(65, box.ct.size), box.iv, aad)
        return Envelope.parseJson(String(pt, Charsets.UTF_8)) ?: error("not-json")
    }

    companion object {
        /** DER SEQUENCE { INTEGER r, INTEGER s } → 64 bytes r‖s. */
        fun derToRaw(der: ByteArray): ByteArray {
            var i = 2
            if (der[1].toInt() and 0x80 != 0) i += der[1].toInt() and 0x7f
            fun int(): ByteArray {
                require(der[i] == 0x02.toByte())
                val len = der[i + 1].toInt() and 0xff
                val v = der.copyOfRange(i + 2, i + 2 + len)
                i += 2 + len
                val t = v.dropWhile { it == 0.toByte() }.toByteArray()
                return ByteArray(32 - t.size) + t
            }
            return int() + int()
        }

        /** 64 bytes r‖s → DER. */
        fun rawToDer(raw: ByteArray): ByteArray {
            fun enc(x: ByteArray): ByteArray {
                var v = x.dropWhile { it == 0.toByte() }.toByteArray()
                if (v.isEmpty()) v = byteArrayOf(0)
                if (v[0].toInt() and 0x80 != 0) v = byteArrayOf(0) + v
                return byteArrayOf(0x02, v.size.toByte()) + v
            }
            val body = enc(raw.copyOfRange(0, 32)) + enc(raw.copyOfRange(32, 64))
            return byteArrayOf(0x30, body.size.toByte()) + body
        }
    }
}
