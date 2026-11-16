// Plain-language glossary (UX-03), port of apps/web/src/application/glossary/glossary.ts. The term
// patterns are shared: packages/conformance/records/glossary.json, generated from the web module,
// with the expected splits every port must reproduce. Explanations come from the string catalog.
package app.inclusion.records

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class GlossarySegment(val text: String, val term: String? = null)

class Glossary(private val terms: List<Pair<String, List<Regex>>>) {
    val ids: List<String> = terms.map { it.first }

    private data class Hit(val start: Int, val end: Int, val term: String)

    /** Splits text into plain runs and terms; the first mention of each term only, no overlaps. */
    fun segments(text: String): List<GlossarySegment> {
        if (text.isEmpty()) return emptyList()
        val source = text.take(MAX_TEXT)
        val hits = buildList {
            for ((term, patterns) in terms) for (re in patterns) for (m in re.findAll(source)) {
                if (m.value.isNotEmpty()) add(Hit(m.range.first, m.range.last + 1, term))
            }
        }.sortedWith(compareBy<Hit> { it.start }.thenByDescending { it.end })
        val seen = HashSet<String>()
        val out = ArrayList<GlossarySegment>()
        var at = 0
        for (h in hits) {
            if (h.start < at || h.term in seen) continue
            if (h.start > at) out.add(GlossarySegment(source.substring(at, h.start)))
            out.add(GlossarySegment(source.substring(h.start, h.end), h.term))
            seen.add(h.term)
            at = h.end
        }
        if (at < text.length) out.add(GlossarySegment(text.substring(at)))
        return out
    }

    fun termsIn(text: String): List<String> = segments(text).mapNotNull { it.term }

    companion object {
        private const val MAX_TEXT = 20_000

        fun parse(json: String): Glossary = Glossary(
            Json.parseToJsonElement(json).jsonObject.getValue("terms").jsonArray.map { t ->
                val o = t.jsonObject
                o.getValue("id").jsonPrimitive.content to o.getValue("patterns").jsonArray.map { p ->
                    val po = p.jsonObject
                    val options = if (po.getValue("ignoreCase").jsonPrimitive.boolean) setOf(RegexOption.IGNORE_CASE) else emptySet()
                    Regex(po.getValue("source").jsonPrimitive.content, options)
                }
            },
        )
    }
}
