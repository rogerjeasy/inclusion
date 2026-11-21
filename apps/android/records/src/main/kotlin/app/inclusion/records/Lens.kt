// Pathology Lens, model half, and Report Snap (mirror apps/web/src/records/notes/lens.ts). The
// on-device model proposes facts from a closed list, each with a quote. Nothing it says is trusted:
// the value must be in the fact's domain, and for text the quote must be in the report.
package app.inclusion.records

import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.factDef
import app.inclusion.domain.generated.FactKind
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull

val LENS_FACTS = listOf(
    "histology", "stage", "er_status", "pr_status", "her2_status", "germline_brca", "pik3ca_status",
    "esr1_status", "egfr_status", "alk_status", "ros1_status", "kras_g12c_status", "braf_v600e_status",
    "met_exon14_status", "ret_status", "ntrk_status", "erbb2_status", "pdl1_tps_percent", "brain_mets_status",
    "ecog", "lvef_percent",
)

private const val MAX_REPORT_CHARS = 6000

private fun allowedValues(): String = LENS_FACTS.joinToString("\n") { id ->
    val d = factDef(id) ?: return@joinToString id
    if (d.kind == FactKind.ENUM) "$id: one of ${d.domain.joinToString(", ")}" else "$id: a number${d.unit?.let { " in $it" } ?: ""}"
}

private const val HER2_RULE = "HER2: IHC 0 is NEGATIVE, IHC 1+ is LOW, IHC 2+ with negative ISH is LOW, IHC 3+ or positive ISH is POSITIVE."
private const val RETURN_RULE = "Return JSON: {\"facts\":[{\"id\":\"...\",\"value\":\"...\",\"quote\":\"...\"}]}. Return {\"facts\":[]} if none."

/** The prompt for one report. The report text is the only private input. */
fun lensPrompt(text: String): String = listOf(
    "You read one medical report and copy facts from it. Do not guess.",
    "Only report a fact if the report states it. Copy the exact words that state it into \"quote\".",
    HER2_RULE,
    "ER: under 1% is NEGATIVE, 1 to 10% is LOW, over 10% is POSITIVE.",
    "",
    "ALLOWED FACTS AND VALUES",
    allowedValues(),
    "",
    "REPORT",
    text.take(MAX_REPORT_CHARS),
    "",
    RETURN_RULE,
).joinToString("\n")

fun photoPrompt(): String = listOf(
    "This is a photo of one page of a medical report. Copy facts that the page states. Do not guess.",
    "For each fact copy the exact words from the page into \"quote\".",
    HER2_RULE,
    "",
    "ALLOWED FACTS AND VALUES",
    allowedValues(),
    "",
    RETURN_RULE,
).joinToString("\n")

private fun squash(s: String) = s.replace(Regex("\\s+"), " ").trim().lowercase()

private fun unfence(text: String): String {
    val t = text.trim()
    return Regex("""^```(?:json)?\s*\n?([\s\S]*?)\n?```$""").find(t)?.groupValues?.get(1)?.trim() ?: t
}

internal fun coerce(id: String, value: JsonPrimitive?): RawValue? {
    val d = factDef(id) ?: return null
    value ?: return null
    return when (d.kind) {
        FactKind.ENUM -> {
            val v = if (value.isString) value.content.trim().uppercase().replace(Regex("[\\s-]+"), "_") else ""
            if (v in d.domain) RawValue.Text(v) else null
        }
        FactKind.INTEGER, FactKind.NUMBER -> {
            val n = (if (value.isString) value.content.replace(Regex("[^\\d.]"), "").toDoubleOrNull() else value.doubleOrNull) ?: return null
            if (!n.isFinite() || (d.kind == FactKind.INTEGER && n % 1.0 != 0.0)) return null
            if ((d.minimum != null && n < d.minimum!!) || (d.maximum != null && n > d.maximum!!)) return null
            RawValue.Num(n)
        }
        else -> null
    }
}

data class LensResult(val candidates: List<Candidate>, val rejected: Int)

/** Validates the model's reply; for text, each quote must appear in the report (case and spacing aside). */
fun validateLens(reply: String, document: DocumentKind, title: String? = null, date: String? = null, ref: String? = null, text: String? = null): LensResult {
    val payload = runCatching { Json.parseToJsonElement(unfence(reply)) }.getOrNull() as? JsonObject ?: return LensResult(emptyList(), 0)
    val list = payload["facts"] as? JsonArray ?: return LensResult(emptyList(), 0)
    val haystack = text?.let(::squash)
    val out = ArrayList<Candidate>()
    var rejected = 0
    for (item in list.take(40)) {
        val o = item as? JsonObject
        val id = (o?.get("id") as? JsonPrimitive)?.takeIf { it.isString }?.content
        val quote = (o?.get("quote") as? JsonPrimitive)?.takeIf { it.isString }?.content
        if (id == null || id !in LENS_FACTS || quote == null) { rejected++; continue }
        val v = coerce(id, o["value"] as? JsonPrimitive)
        val q = quote.trim().take(300)
        if (v == null || q.isEmpty() || (haystack != null && !haystack.contains(squash(q)))) { rejected++; continue }
        out += Candidate(
            id = id,
            value = v,
            method = FactMethod.DEVICE_MODEL,
            source = FactSource(document, title = title, date = date, quote = q, ref = ref),
            observedAt = if (date != null && (id == "ecog" || id == "lvef_percent")) date else null,
        )
    }
    return LensResult(out, rejected)
}

/** Facts the rules already found in this report: the model's copy of them is redundant. */
fun newOnly(rules: List<Candidate>, model: List<Candidate>): List<Candidate> {
    val seen = rules.map { it.id }.toSet()
    return model.filter { it.id !in seen }
}
