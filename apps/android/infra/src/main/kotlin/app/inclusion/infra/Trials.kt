// The trial bundle manager (mirror apps/web/src/infra/bundle): fetch the public manifest, download
// a newer bundle, verify the manifest's signature (TRI-11) and the bundle's length and SHA-256, load
// it into Firestore's local cache, and read the programs back offline. Patients never query
// Firestore for trials (ADR-03). Every download goes through the egress module.
package app.inclusion.infra

import android.content.Context
import app.inclusion.application.InstalledBundle
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.MANIFEST_PATH
import app.inclusion.application.SyncPlan
import app.inclusion.application.TrialsPort
import app.inclusion.application.TrialsSync
import app.inclusion.application.TrialsUnavailable
import app.inclusion.application.demoPackPath
import app.inclusion.application.demoPackVersions
import app.inclusion.application.installedFrom
import app.inclusion.application.installedJson
import app.inclusion.application.isStale
import app.inclusion.application.parseInstalled
import app.inclusion.application.parseManifest
import app.inclusion.application.planSync
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.Decode
import app.inclusion.infra.egress.BundleCache
import app.inclusion.infra.egress.PublicHttp
import app.inclusion.infra.egress.PublicPath
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.IOException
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
    context: Context,
    private val http: PublicHttp,
    private val cache: BundleCache,
    private val verifier: ManifestVerifier,
) : TrialsPort {
    // The installed bundle's version and hash are public (identical for everyone in scope).
    private val prefs = context.getSharedPreferences("inclusion_trials", Context.MODE_PRIVATE)

    private fun installed() = parseInstalled(prefs.getString(KEY, null)?.let { runCatching { Json.parseToJsonElement(it) }.getOrNull() })

    override suspend fun sync(): TrialsSync {
        val current = installed()
        val now = Instant.now().toString()
        fun ready(updated: Boolean, b: InstalledBundle) = TrialsSync.Ready(b, updated, isStale(b.builtAt, now))
        fun fallback(r: TrialsUnavailable) = current?.let { ready(false, it) } ?: TrialsSync.Unavailable(r)

        val manifest = try {
            val res = http.get(PublicPath.of(MANIFEST_PATH), LedgerPurpose.TRIAL_LIST_CHECK)
            if (res.status == 404) return fallback(TrialsUnavailable.NOT_PUBLISHED)
            if (res.status !in 200..299) return fallback(TrialsUnavailable.OFFLINE)
            val json = Json.parseToJsonElement(String(res.body)) as? JsonObject ?: return fallback(TrialsUnavailable.INVALID)
            // Authenticate the manifest before trusting anything in it (its hash included).
            if (verifier.check(json) is ManifestCheck.Invalid) return fallback(TrialsUnavailable.INVALID)
            parseManifest(json) ?: return fallback(TrialsUnavailable.INVALID)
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
            val res = http.get(PublicPath.of(manifest.path), LedgerPurpose.TRIAL_LIST_DOWNLOAD)
            if (res.status !in 200..299) return fallback(TrialsUnavailable.OFFLINE)
            res.body
        } catch (_: IOException) {
            return fallback(TrialsUnavailable.OFFLINE)
        }
        // Integrity: only the exact bytes buildBundle published are ever loaded.
        if (bytes.size != manifest.bytes || sha256Hex(bytes) != manifest.sha256) return fallback(TrialsUnavailable.INVALID)
        try {
            cache.load(bytes)
        } catch (_: Exception) {
            return fallback(TrialsUnavailable.INVALID)
        }
        val next = installedFrom(manifest)
        prefs.edit().putString(KEY, installedJson(next).toString()).apply()
        return ready(true, next)
    }

    override suspend fun programs(): List<CriteriaProgram> {
        val current = installed() ?: return emptyList()
        return cache.programs(current.namedQuery).mapNotNull { p ->
            runCatching { Decode.program(toJson(p) as JsonObject) }.getOrNull()
        }
    }

    /** Daily Pulse: the published triage program rides in the same bundle (named query below). */
    override suspend fun triageProgram(): JsonElement? = runCatching {
        if (installed() == null) null else cache.programs(TRIAGE_QUERY).firstOrNull()?.let(::toJson)
    }.getOrNull()

    private val packs = DemoPackFetcher { version ->
        runCatching {
            val res = http.get(PublicPath.of(demoPackPath(version)), LedgerPurpose.TRIAL_LIST_DOWNLOAD)
            if (res.status in 200..299) Json.parseToJsonElement(String(res.body)) else null
        }.getOrNull()
    }

    /** The public demo pack for a bundle version, or the newest of the few before it; null when none. */
    override suspend fun demoPack(bundleVersion: Int): JsonElement? = packs.get(bundleVersion)

    private companion object { const val KEY = "installed" }
}

/**
 * The public demo pack a demo uses (the same file for everyone, each fetched once and kept in
 * memory). When this trial list has no pack yet, the newest pack of the few lists before it is used:
 * its answers are keyed by question text, so they still answer every unchanged question.
 */
class DemoPackFetcher(private val fetchOne: suspend (bundleVersion: Int) -> JsonElement?) {
    private val files = HashMap<Int, JsonElement?>()
    private val lock = Mutex()

    private suspend fun one(version: Int): JsonElement? = lock.withLock {
        if (version in files) files[version] else fetchOne(version).also { files[version] = it }
    }

    suspend fun get(bundleVersion: Int): JsonElement? {
        for (v in demoPackVersions(bundleVersion)) one(v)?.let { return it }
        return null
    }
}

/** The bundle's named query for the Daily Pulse triage program (functions/src/bundle/paths.ts). */
const val TRIAGE_QUERY = "oncology-us-triage"
