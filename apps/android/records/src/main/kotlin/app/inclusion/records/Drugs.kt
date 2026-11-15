// Drug → therapy-class lookup (mirror apps/web/src/records/drugs.ts). The table itself is shared:
// packages/conformance/records/drugs.json, generated from the web table.
package app.inclusion.records

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class DrugEntry(
    /** RxNorm ingredient name, lower case. */
    val name: String,
    val rxcui: String? = null,
    /** Brand names and common spellings, lower case. */
    val aliases: List<String> = emptyList(),
    /** prior_therapy_classes members, most specific first. */
    val classes: List<String>,
)

private val CHEMO = setOf("CHEMOTHERAPY", "PLATINUM", "TAXANE", "ANTHRACYCLINE", "ANTIMETABOLITE")

fun DrugEntry.isChemotherapy(): Boolean = classes.any { it in CHEMO }

/** The most specific class of a drug, for Door Check (ADC_TOPO1 rather than ADC). */
fun DrugEntry.primaryClass(): String = classes.first()

class DrugTable(val entries: List<DrugEntry>) {
    private val byKey: Map<String, DrugEntry> = buildMap {
        for (e in this@DrugTable.entries) {
            put(e.name, e)
            for (a in e.aliases) put(a, e)
            e.rxcui?.let { put("rxcui:$it", e) }
        }
    }

    /** Longest names first, so "trastuzumab deruxtecan" wins over "trastuzumab". */
    private val keysByLength: List<Pair<String, Regex>> = byKey.keys
        .filterNot { it.startsWith("rxcui:") }
        .sortedByDescending { it.length }
        .map { it to Regex("(^|[^a-z0-9])${Regex.escape(it)}([^a-z0-9]|$)") }

    /** Exact name, alias or RxCUI, else the longest whole-word name the text contains. */
    fun find(text: String, rxcui: String? = null): DrugEntry? {
        if (rxcui != null) byKey["rxcui:$rxcui"]?.let { return it }
        val t = norm(text)
        if (t.isEmpty()) return null
        byKey[t]?.let { return it }
        for ((k, re) in keysByLength) if (re.containsMatchIn(t)) return byKey[k]
        return null
    }

    /** Suggestions for a Door Check search box: names and aliases that start with the text. */
    fun search(text: String, limit: Int = 8): List<DrugEntry> {
        val t = norm(text)
        if (t.length < 2) return emptyList()
        val out = ArrayList<DrugEntry>()
        for (e in entries) {
            if ((listOf(e.name) + e.aliases).any { it.startsWith(t) || it.contains(" $t") }) out.add(e)
            if (out.size >= limit) break
        }
        return out
    }

    companion object {
        private fun norm(s: String): String = s.lowercase().replace(Regex("[®™]"), "").replace(Regex("\\s+"), " ").trim()

        fun parse(json: String): DrugTable = DrugTable(
            Json.parseToJsonElement(json).jsonArray.map { e ->
                val o = e.jsonObject
                DrugEntry(
                    name = o.getValue("name").jsonPrimitive.content,
                    rxcui = (o["rxcui"] as? JsonPrimitive)?.content,
                    aliases = o["aliases"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty(),
                    classes = o.getValue("classes").jsonArray.map { it.jsonPrimitive.content },
                )
            },
        )
    }
}

internal fun JsonObject.drugEntry(): DrugEntry = DrugTable.parse("[$this]").entries.first()
