// Demo pack (mirror apps/web/src/application/patient/demoPack.ts): the three demo patients are
// synthetic and fixed, so the answers to their trial questions are computed in advance and published
// as public data next to the bundle. A demo screens with them first; whatever is left goes to the
// live judge. Answers are keyed by qhash, a hash of the question text, so a pack built for an earlier
// trial list still answers every question that list shares with the current one. An answer applies
// only while the model would see exactly the same input: the demo's confirmed facts are the sample's,
// and the de-identified summary (which counts whole months since each date) is byte-for-byte the one
// the pack was built from. As soon as the person edits a fact, the pack no longer applies.
package app.inclusion.application

import app.inclusion.domain.engine.Facts
import app.inclusion.domain.engine.Verdict
import app.inclusion.domain.engine.Verdicts
import app.inclusion.domain.engine.summarize
import app.inclusion.records.RecordsJson
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import java.time.Instant

const val DEMO_PACK_VERSION = 1

/**
 * A pack without the summary it was built from (the first format) is used for this long only,
 * because its date-dependent answers may have drifted.
 */
const val DEMO_PACK_MAX_AGE_DAYS = 14

/** How many earlier trial lists a demo looks back for a pack when the current one has none. */
const val DEMO_PACK_LOOKBACK = 3

data class DemoPackSample(
    /** factsSignature() of the sample's confirmed facts the answers were computed for. */
    val signature: String,
    val verdicts: Verdicts,
    /** The de-identified summary text the model was given (absent in the first format). */
    val summary: String? = null,
    /** Which model answered each question: an index into the pack's [DemoPack.models]. */
    val answeredBy: Map<String, Int> = emptyMap(),
)

data class DemoPack(
    val bundleVersion: Int,
    val builtAt: String,
    val model: String = "",
    /** Every model that answered something in this pack (see [DemoPackSample.answeredBy]). */
    val models: List<String>? = null,
    val samples: Map<String, DemoPackSample>,
)

/** /bundles/oncology-us-v{N}.demo.json, next to the bundle it was computed for. */
fun demoPackPath(bundleVersion: Int) = "/bundles/oncology-us-v$bundleVersion.demo.json"

/** The trial lists a demo tries, newest first: this one, then a few before it. */
fun demoPackVersions(bundleVersion: Int): List<Int> {
    val out = ArrayList<Int>()
    var v = bundleVersion
    while (v >= 1 && out.size <= DEMO_PACK_LOOKBACK) out += v--
    return out
}

private fun JsonElement?.string(): String? = (this as? JsonPrimitive)?.takeIf { it.isString }?.content

/** A JSON number that is a whole number (JS Number.isInteger), else null. */
private fun JsonElement?.wholeNumber(): Int? {
    val p = this as? JsonPrimitive ?: return null
    if (p.isString) return null
    p.intOrNull?.let { return it }
    val d = p.doubleOrNull ?: return null
    return if (d.isFinite() && d == Math.floor(d) && d >= Int.MIN_VALUE && d <= Int.MAX_VALUE) d.toInt() else null
}

private fun epochMs(iso: String): Long? = runCatching { Instant.parse(iso).toEpochMilli() }.getOrNull()

/** Narrows untrusted JSON; anything off means "no pack". */
fun parseDemoPack(raw: JsonElement?): DemoPack? {
    val p = raw as? JsonObject ?: return null
    if ((p["v"] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull != DEMO_PACK_VERSION) return null
    val version = p["bundleVersion"].wholeNumber() ?: return null
    val builtAt = p["builtAt"].string()?.takeIf { epochMs(it) != null } ?: return null
    val rawSamples = p["samples"] as? JsonObject ?: return null
    val samples = LinkedHashMap<String, DemoPackSample>()
    for ((id, s) in rawSamples) {
        val o = s as? JsonObject ?: continue
        val signature = o["signature"].string() ?: continue
        val rawVerdicts = o["verdicts"] as? JsonObject ?: continue
        val verdicts = rawVerdicts.mapNotNull { (q, x) -> x.string()?.let { v -> runCatching { q to Verdict.valueOf(v) }.getOrNull() } }.toMap()
        val by = (o["answeredBy"] as? JsonObject).orEmpty().mapNotNull { (q, i) ->
            i.wholeNumber()?.takeIf { it >= 0 && q in verdicts }?.let { q to it }
        }.toMap()
        samples[id] = DemoPackSample(signature, verdicts, o["summary"].string(), by)
    }
    val models = (p["models"] as? JsonArray)?.mapNotNull { it.string() }
    return DemoPack(version, builtAt, p["model"].string() ?: "", models, samples)
}

/** The model that prepared one answer, or the pack's model when the pack doesn't say. */
fun packModel(pack: DemoPack, sampleId: String, qhash: String): String =
    pack.samples[sampleId]?.answeredBy?.get(qhash)?.let { pack.models?.getOrNull(it) } ?: pack.model

/** A pack for a newer trial list than this one is never used. */
private fun packUsable(pack: DemoPack, bundleVersion: Int?): Boolean = bundleVersion != null && pack.bundleVersion <= bundleVersion

private fun withinMaxAge(pack: DemoPack, nowIso: String): Boolean {
    val now = epochMs(nowIso) ?: return false
    val built = epochMs(pack.builtAt) ?: return false
    return now - built <= DEMO_PACK_MAX_AGE_DAYS * 86_400_000L
}

/** A sample with its summary is checked against today's summary instead of an age limit. */
private fun sampleFresh(pack: DemoPack, s: DemoPackSample, nowIso: String): Boolean = s.summary != null || withinMaxAge(pack, nowIso)

/** The canonical facts text the pack is keyed by; identical to the web's (shared fixtures). */
fun factsSignature(facts: Facts): String = facts.keys.sorted().joinToString("\n") { id ->
    val f = facts.getValue(id)
    "$id=${RecordsJson.raw(f.value)}|${f.observedAt ?: ""}|${f.qualifier ?: ""}|${if (f.complete) 1 else 0}"
}

/**
 * The pack's answers for this demo, or null when they don't apply: a pack for a newer trial list,
 * an unknown sample, facts that differ from the sample's (the person edited them), a summary that
 * changed since (a month went by), or, for a pack without summaries, one older than 14 days.
 * [today] is the screening date (YYYY-MM-DD) the summary is computed for.
 */
fun packVerdicts(
    pack: DemoPack?,
    sampleId: String?,
    facts: Facts,
    bundleVersion: Int?,
    nowIso: String,
    today: String = nowIso.take(10),
): Verdicts? {
    if (pack == null || sampleId == null || !packUsable(pack, bundleVersion)) return null
    val s = pack.samples[sampleId] ?: return null
    if (s.signature != factsSignature(facts) || !sampleFresh(pack, s, nowIso)) return null
    if (s.summary != null && summarize(facts, today).text != s.summary) return null
    return s.verdicts
}

/**
 * Whether a usable pack with answers for this sample exists (whatever the facts). A pack that
 * answered nothing for the sample counts as not ready.
 */
fun packAvailable(pack: DemoPack?, bundleVersion: Int?, nowIso: String, sampleId: String? = null): Boolean {
    if (pack == null || !packUsable(pack, bundleVersion)) return false
    if (sampleId == null) return pack.samples.values.any { it.summary != null } || withinMaxAge(pack, nowIso)
    val s = pack.samples[sampleId] ?: return false
    return sampleFresh(pack, s, nowIso) && s.verdicts.isNotEmpty()
}
