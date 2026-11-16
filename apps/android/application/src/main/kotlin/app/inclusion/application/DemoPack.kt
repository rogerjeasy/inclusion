// Demo pack (mirror apps/web/src/application/patient/demoPack.ts): answers prepared in advance, once
// per trial bundle, for the synthetic demo patients. A demo screens with them and never calls a
// cloud model; they apply only while the demo's confirmed facts are exactly the sample's.
package app.inclusion.application

import app.inclusion.domain.engine.Facts
import app.inclusion.domain.engine.Verdict
import app.inclusion.domain.engine.Verdicts
import app.inclusion.records.RecordsJson
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import java.time.Instant

const val DEMO_PACK_MAX_AGE_DAYS = 14

data class DemoPack(val bundleVersion: Int, val builtAt: String, val samples: Map<String, Pair<String, Verdicts>>)

fun demoPackPath(bundleVersion: Int) = "/bundles/oncology-us-v$bundleVersion.demo.json"

/** Narrows untrusted JSON; anything off means "no pack". */
fun parseDemoPack(raw: JsonElement?): DemoPack? {
    val p = raw as? JsonObject ?: return null
    if ((p["v"] as? JsonPrimitive)?.intOrNull != 1) return null
    val version = (p["bundleVersion"] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull ?: return null
    val builtAt = (p["builtAt"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf { runCatching { Instant.parse(it) }.isSuccess } ?: return null
    val samples = (p["samples"] as? JsonObject ?: return null).mapNotNull { (id, s) ->
        val o = s as? JsonObject ?: return@mapNotNull null
        val sig = (o["signature"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return@mapNotNull null
        val v = (o["verdicts"] as? JsonObject ?: return@mapNotNull null).mapNotNull { (q, x) ->
            (x as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { runCatching { q to Verdict.valueOf(it) }.getOrNull() }
        }.toMap()
        id to (sig to v)
    }.toMap()
    return DemoPack(version, builtAt, samples)
}

/** The canonical facts text the pack is keyed by; identical to the web's (shared fixtures). */
fun factsSignature(facts: Facts): String = facts.keys.sorted().joinToString("\n") { id ->
    val f = facts.getValue(id)
    "$id=${RecordsJson.raw(f.value)}|${f.observedAt ?: ""}|${f.qualifier ?: ""}|${if (f.complete) 1 else 0}"
}

/** The pack's answers for this demo, or null when they don't apply. */
fun packVerdicts(pack: DemoPack?, sampleId: String?, facts: Facts, bundleVersion: Int?, nowIso: String): Verdicts? {
    if (pack == null || sampleId == null || pack.bundleVersion != bundleVersion) return null
    if (Instant.parse(nowIso).toEpochMilli() - Instant.parse(pack.builtAt).toEpochMilli() > DEMO_PACK_MAX_AGE_DAYS * 86_400_000L) return null
    val (signature, verdicts) = pack.samples[sampleId] ?: return null
    return if (signature == factsSignature(facts)) verdicts else null
}
