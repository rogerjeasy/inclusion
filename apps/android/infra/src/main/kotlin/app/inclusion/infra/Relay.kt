// Brief relay over Firestore (mirror apps/web/src/infra/brief): the device writes
// briefs/{id} = { ct, iv, v, createdAt, expireAt }; the clinician's browser adds answers. The id is
// 128 random bits (the capability), the 256-bit key lives only in the link's #fragment, and the id is
// bound into each ciphertext as AES-GCM associated data. Same format as the web, so the web viewer
// opens a brief shared from a phone.
package app.inclusion.infra

import app.inclusion.application.BriefRelayPort
import app.inclusion.application.ConfigPort
import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.ReportCategory
import app.inclusion.application.ReportsPort
import app.inclusion.application.SealedBriefRef
import com.google.firebase.Timestamp
import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.remoteconfig.FirebaseRemoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings
import kotlinx.coroutines.tasks.await
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import java.security.SecureRandom
import java.util.Base64
import java.util.Date
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

private const val FIRESTORE_HOST = "firestore.googleapis.com"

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

    fun unseal(key: ByteArray, ct: ByteArray, iv: ByteArray, aad: String): ByteArray {
        require(key.size == 32) { "bad-key" }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        c.updateAAD(aad.toByteArray())
        return c.doFinal(ct)
    }
}

class FirestoreRelay(private val db: FirebaseFirestore, private val ledger: LedgerPort) : BriefRelayPort {
    override suspend fun share(brief: JsonElement, ttlDays: Int): SealedBriefRef {
        val id = Sealing.b64url(Sealing.randomBytes(16))
        val key = Sealing.randomBytes(32)
        val (ct, iv) = Sealing.seal(key, brief.toString().toByteArray(Charsets.UTF_8), "brief:$id")
        val expires = Date(System.currentTimeMillis() + ttlDays * 86_400_000L - 60_000)
        ledger.append(NewLedgerEntry(FIRESTORE_HOST, LedgerPurpose.BRIEF_UPLOAD, ct.size + 12L, 0, DataClass.ENCRYPTED, true))
        db.collection("briefs").document(id).set(
            mapOf("ct" to Blob.fromBytes(ct), "iv" to Blob.fromBytes(iv), "v" to 1, "createdAt" to FieldValue.serverTimestamp(), "expireAt" to Timestamp(expires)),
        ).await()
        return SealedBriefRef(id, Sealing.b64url(key), expires.toInstant().toString())
    }

    override suspend fun answers(id: String, key: String): List<JsonElement> {
        val k = Sealing.fromB64url(key)
        val snap = db.collection("briefs").document(id).collection("answers").get().await()
        var bytes = 0L
        val out = snap.documents.mapNotNull { d ->
            val ct = d.getBlob("ct")?.toBytes() ?: return@mapNotNull null
            val iv = d.getBlob("iv")?.toBytes() ?: return@mapNotNull null
            bytes += ct.size
            // Not encrypted with this brief's key: ignore.
            runCatching { Json.parseToJsonElement(String(Sealing.unseal(k, ct, iv, "answer:$id"), Charsets.UTF_8)) }.getOrNull()
        }
        ledger.append(NewLedgerEntry(FIRESTORE_HOST, LedgerPurpose.BRIEF_ANSWERS, 0, bytes, DataClass.ENCRYPTED, false))
        return out
    }
}

/** Report a problem: public trial data only (the security rules accept nothing else). */
class FirestoreReports(private val db: FirebaseFirestore, private val ledger: LedgerPort) : ReportsPort {
    override suspend fun send(nctId: String, category: ReportCategory, comment: String?) {
        val doc = buildMap<String, Any> {
            put("nctId", nctId)
            put("category", category.name)
            comment?.trim()?.takeIf { it.isNotEmpty() }?.let { put("comment", it.take(500)) }
            put("createdAt", FieldValue.serverTimestamp())
        }
        ledger.append(NewLedgerEntry(FIRESTORE_HOST, LedgerPurpose.PROBLEM_REPORT, doc.toString().length.toLong(), 0, DataClass.PUBLIC, false))
        db.collection("problemReports").add(doc).await()
    }
}

/** Remote Config kill switches with bundled defaults (the same template for everyone). */
class RemoteConfigAdapter(private val ledger: LedgerPort) : ConfigPort {
    private val rc by lazy {
        FirebaseRemoteConfig.getInstance().apply {
            setConfigSettingsAsync(remoteConfigSettings { minimumFetchIntervalInSeconds = 3600 })
            setDefaultsAsync(mapOf("cloud_backup_enabled" to true, "shortlist_size" to 30L))
        }
    }

    override fun cloudBackupEnabled() = runCatching { rc.getBoolean("cloud_backup_enabled") }.getOrDefault(true)
    override fun shortlistSize() = runCatching { rc.getLong("shortlist_size").toInt() }.getOrDefault(30).takeIf { it in 1..200 } ?: 30

    override suspend fun refresh() {
        runCatching {
            ledger.append(NewLedgerEntry("firebaseremoteconfig.googleapis.com", LedgerPurpose.REMOTE_CONFIG, 0, 0, DataClass.PUBLIC, false))
            rc.fetchAndActivate().await()
        }
    }
}
