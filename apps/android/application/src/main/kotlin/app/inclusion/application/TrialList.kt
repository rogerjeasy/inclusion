// Pure decisions for the trial bundle (mirror apps/web/src/application/trials/sync.ts): validate
// the manifest, choose what to do, judge staleness.
package app.inclusion.application

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put
import java.time.Instant

/** facts-onc-1: the schema this app understands. */
const val EXPECTED_SCHEMA = "facts-onc-1"
const val BUNDLE_MAX_AGE_DAYS = 21
const val MANIFEST_PATH = "/bundles/oncology-us.json"

data class BundleManifest(
    val version: Int,
    val path: String,
    val sha256: String,
    val bytes: Int,
    val trials: Int,
    val schemaVersion: String,
    val namedQuery: String,
    val builtAt: String,
)

private val BUNDLE_PATH = Regex("""^/bundles/oncology-us-v[1-9][0-9]{0,6}\.bundle$""")
private val SHA = Regex("^[0-9a-f]{64}$")
private val NAME = Regex("^[a-z0-9-]{1,64}$")

private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
private fun JsonObject.int(k: String, min: Int) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull?.takeIf { it >= min }

/** Narrows an untrusted manifest. Anything off means "don't download". */
fun parseManifest(json: JsonElement): BundleManifest? {
    val m = json as? JsonObject ?: return null
    if (m.str("scope") != "oncology-us") return null
    val version = m.int("version", 1) ?: return null
    val bytes = m.int("bytes", 1) ?: return null
    val trials = m.int("trials", 0) ?: return null
    val path = m.str("path")?.takeIf { BUNDLE_PATH.matches(it) && it == "/bundles/oncology-us-v$version.bundle" } ?: return null
    val sha = m.str("sha256")?.takeIf { SHA.matches(it) } ?: return null
    val schema = m.str("schemaVersion") ?: return null
    val named = m.str("namedQuery")?.takeIf { NAME.matches(it) } ?: return null
    val builtAt = m.str("builtAt")?.takeIf { runCatching { Instant.parse(it) }.isSuccess } ?: return null
    return BundleManifest(version, path, sha, bytes, trials, schema, named, builtAt)
}

enum class SyncPlan { KEEP, DOWNLOAD, REJECT_SCHEMA }

fun planSync(installed: InstalledBundle?, manifest: BundleManifest): SyncPlan = when {
    manifest.schemaVersion != EXPECTED_SCHEMA -> SyncPlan.REJECT_SCHEMA
    installed == null -> SyncPlan.DOWNLOAD
    installed.version == manifest.version && installed.sha256 == manifest.sha256 -> SyncPlan.KEEP
    else -> SyncPlan.DOWNLOAD
}

fun isStale(builtAt: String, nowIso: String, maxAgeDays: Int = BUNDLE_MAX_AGE_DAYS): Boolean {
    val t = runCatching { Instant.parse(builtAt) }.getOrNull() ?: return true
    return Instant.parse(nowIso).toEpochMilli() - t.toEpochMilli() > maxAgeDays * 86_400_000L
}

fun installedFrom(m: BundleManifest) = InstalledBundle(m.version, m.sha256, m.trials, m.namedQuery, m.builtAt)

fun installedJson(b: InstalledBundle): JsonObject = buildJsonObject {
    put("version", b.version); put("sha256", b.sha256); put("trials", b.trials); put("namedQuery", b.namedQuery); put("builtAt", b.builtAt)
}

/** Narrows the stored record of the installed bundle (local storage is untrusted too). */
fun parseInstalled(json: JsonElement?): InstalledBundle? {
    val m = json as? JsonObject ?: return null
    return InstalledBundle(
        version = m.int("version", 1) ?: return null,
        sha256 = m.str("sha256")?.takeIf { SHA.matches(it) } ?: return null,
        trials = m.int("trials", 0) ?: return null,
        namedQuery = m.str("namedQuery")?.takeIf { NAME.matches(it) } ?: return null,
        builtAt = m.str("builtAt") ?: return null,
    )
}
