// Brief relay (mirror apps/web/src/infra/brief): the device writes briefs/{id} = { ct, iv, v,
// createdAt, expireAt }; the clinician's browser adds answers. The id is 128 random bits (the
// capability), the 256-bit key lives only in the link's #fragment, and the id is bound into each
// ciphertext as AES-GCM associated data. Same format as the web, so the web viewer opens a brief
// shared from a phone. The brief is sealed here, on the device; the egress module only ever sees
// ciphertext.
package app.inclusion.infra

import app.inclusion.application.BriefRelayPort
import app.inclusion.application.Phi
import app.inclusion.application.ReportCategory
import app.inclusion.application.ReportsPort
import app.inclusion.application.SealedBriefRef
import app.inclusion.infra.egress.CloudStore
import app.inclusion.infra.egress.PublicReport
import app.inclusion.infra.egress.SealedRecord
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import java.security.SecureRandom
import java.util.Base64
import java.util.Date
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** AES-256-GCM sealing, byte-compatible with the web's Web Crypto (12-byte IV, 128-bit tag). */
object Sealing {
    private val random = SecureRandom()
    fun b64url(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    fun fromB64url(s: String): ByteArray = Base64.getUrlDecoder().decode(s)
    fun randomBytes(n: Int) = ByteArray(n).also(random::nextBytes)

    fun seal(key: ByteArray, plaintext: ByteArray, aad: String): Pair<ByteArray, ByteArray> {
        val iv = randomBytes(12)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        c.updateAAD(aad.toByteArray())
        return c.doFinal(plaintext) to iv
    }

    /** Seals on the device: the only way to make a SealedRecord the relay may upload. */
    internal fun sealRecord(key: ByteArray, plaintext: ByteArray, aad: String): SealedRecord =
        seal(key, plaintext, aad).let { (ct, iv) -> SealedRecord(ct, iv) }

    fun unseal(key: ByteArray, ct: ByteArray, iv: ByteArray, aad: String): ByteArray {
        require(key.size == 32) { "bad-key" }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        c.updateAAD(aad.toByteArray())
        return c.doFinal(ct)
    }
}

class FirestoreRelay(private val store: CloudStore) : BriefRelayPort {
    override suspend fun share(brief: Phi<JsonElement>, ttlDays: Int): SealedBriefRef {
        val id = Sealing.b64url(Sealing.randomBytes(16))
        val key = Sealing.randomBytes(32)
        val sealed = brief.readOnDevice { Sealing.sealRecord(key, it.toString().toByteArray(Charsets.UTF_8), "brief:" + id) }
        val expires = Date(System.currentTimeMillis() + ttlDays * 86_400_000L - 60_000)
        store.putBrief(id, sealed, expires)
        return SealedBriefRef(id, Sealing.b64url(key), expires.toInstant().toString())
    }

    override suspend fun answers(id: String, key: String): List<JsonElement> {
        val k = Sealing.fromB64url(key)
        return store.briefAnswers(id).mapNotNull { r ->
            // Not encrypted with this brief's key: ignore.
            runCatching { Json.parseToJsonElement(String(Sealing.unseal(k, r.ct, r.iv, "answer:" + id), Charsets.UTF_8)) }.getOrNull()
        }
    }
}

/** Report a problem: public trial data only (the security rules accept nothing else). */
class FirestoreReports(private val store: CloudStore) : ReportsPort {
    override suspend fun send(nctId: String, category: ReportCategory, comment: String?) =
        store.addProblemReport(PublicReport.of(nctId, category, comment))
}
