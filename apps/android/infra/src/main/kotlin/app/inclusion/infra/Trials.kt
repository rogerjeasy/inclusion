// The trial bundle manager (mirror apps/web/src/infra/bundle): fetch the public manifest, download
// a newer bundle, verify its length and SHA-256, load it into Firestore's local cache, and read the
// programs back offline. Patients never query Firestore for trials (ADR-03).
package app.inclusion.infra

import android.content.Context
import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.MANIFEST_PATH
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.SyncPlan
import app.inclusion.application.TrialsPort
import app.inclusion.application.TrialsSync
import app.inclusion.application.TrialsUnavailable
import app.inclusion.application.installedFrom
import app.inclusion.application.installedJson
import app.inclusion.application.isStale
import app.inclusion.application.parseInstalled
import app.inclusion.application.parseManifest
import app.inclusion.application.planSync
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.Decode
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.time.Instant

/** Firestore values (maps, lists, numbers…) → JSON, for the shared program decoder. */
internal fun toJson(v: Any?): JsonElement = when (v) {
    null -> JsonNull
    is String -> JsonPrimitive(v)
    is Boolean -> JsonPrimitive(v)
    is Number -> JsonPrimitive(v)
    is Map<*, *> -> JsonObject(v.entries.associate { (k, x) -> k.toString() to toJson(x) })
    is List<*> -> JsonArray(v.map(::toJson))
    is com.google.firebase.Timestamp -> JsonPrimitive(Instant.ofEpochSecond(v.seconds, v.nanoseconds.toLong()).toString())
    else -> JsonPrimitive(v.toString())
}

internal fun sha256Hex(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

class BundleTrials(
    private val context: Context,
    private val db: FirebaseFirestore,
    private val ledger: LedgerPort,
    /** The patient web app's origin, which serves the public manifest and bundles. */
    private val baseUrl: String,
) : TrialsPort {
    // The installed bundle's version and hash are public (identical for everyone in scope).
    private val prefs = context.getSharedPreferences("inclusion_trials", Context.MODE_PRIVATE)

    private fun installed() = parseInstalled(prefs.getString(KEY, null)?.let { runCatching { Json.parseToJsonElement(it) }.getOrNull() })

    private suspend fun get(path: String, purpose: LedgerPurpose): Pair<Int, ByteArray> = withContext(Dispatchers.IO) {
        // Egress call site: both downloads are Public and identical for everyone.
        ledger.append(NewLedgerEntry(URL(baseUrl).host, purpose, 0, 0, DataClass.PUBLIC, false))
        val c = URL(baseUrl + path).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 60_000
        c.useCaches = false
        try {
            val code = c.responseCode
            code to (if (code in 200..299) c.inputStream.use { it.readBytes() } else ByteArray(0))
        } finally {
            c.disconnect()
        }
    }

    override suspend fun sync(): TrialsSync {
        val current = installed()
        val now = Instant.now().toString()
        fun ready(updated: Boolean, b: app.inclusion.application.InstalledBundle) = TrialsSync.Ready(b, updated, isStale(b.builtAt, now))
        fun fallback(r: TrialsUnavailable) = current?.let { ready(false, it) } ?: TrialsSync.Unavailable(r)

        val manifest = try {
            val (code, body) = get(MANIFEST_PATH, LedgerPurpose.TRIAL_LIST_CHECK)
            if (code == 404) return fallback(TrialsUnavailable.NOT_PUBLISHED)
            if (code !in 200..299) return fallback(TrialsUnavailable.OFFLINE)
            parseManifest(Json.parseToJsonElement(String(body))) ?: return fallback(TrialsUnavailable.INVALID)
        } catch (_: IOException) {
            return fallback(TrialsUnavailable.OFFLINE)
        } catch (_: Exception) {
            return fallback(TrialsUnavailable.INVALID)
        }
        when (planSync(current, manifest)) {
            SyncPlan.REJECT_SCHEMA -> return fallback(TrialsUnavailable.SCHEMA)
            SyncPlan.KEEP -> if (current != null) return ready(false, current)
            SyncPlan.DOWNLOAD -> Unit
        }
        val bytes = try {
            val (code, body) = get(manifest.path, LedgerPurpose.TRIAL_LIST_DOWNLOAD)
            if (code !in 200..299) return fallback(TrialsUnavailable.OFFLINE)
            body
        } catch (_: IOException) {
            return fallback(TrialsUnavailable.OFFLINE)
        }
        // Integrity: only the exact bytes buildBundle published are ever loaded.
        if (bytes.size != manifest.bytes || sha256Hex(bytes) != manifest.sha256) return fallback(TrialsUnavailable.INVALID)
        try {
            db.loadBundle(bytes).await()
        } catch (_: Exception) {
            return fallback(TrialsUnavailable.INVALID)
        }
        val next = installedFrom(manifest)
        prefs.edit().putString(KEY, installedJson(next).toString()).apply()
        return ready(true, next)
    }

    override suspend fun programs(): List<CriteriaProgram> {
        val current = installed() ?: return emptyList()
        val q = db.getNamedQuery(current.namedQuery).await() ?: return emptyList()
        return q.get(Source.CACHE).await().documents.mapNotNull { d ->
            runCatching { Decode.program(toJson(d.data?.get("program")) as JsonObject) }.getOrNull()
        }
    }

    private val packs = HashMap<Int, JsonElement?>()

    /** The public demo pack for a bundle version, cached in memory; null when not published. */
    override suspend fun demoPack(bundleVersion: Int): JsonElement? = packs.getOrPut(bundleVersion) {
        runCatching {
            val (code, body) = get(app.inclusion.application.demoPackPath(bundleVersion), LedgerPurpose.TRIAL_LIST_DOWNLOAD)
            if (code in 200..299) Json.parseToJsonElement(String(body)) else null
        }.getOrNull()
    }

    private companion object { const val KEY = "installed" }
}
