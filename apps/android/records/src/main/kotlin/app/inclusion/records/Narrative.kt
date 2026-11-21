// Results Before the Call (RBC-04), port of apps/web/src/records/results/narrative.ts: reading a
// radiology or pathology report on the device. The output is always sentences copied verbatim from
// the report: the rules read its own section headers first, and the on-device model is asked only
// when there are none; a model sentence not found word for word in the report is dropped. Checked
// against packages/conformance/results/results.json.
package app.inclusion.records

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.util.Locale

enum class ReadingMethod { RULES, DEVICE_MODEL, NONE }

data class NarrativeReading(
    val impression: List<String> = emptyList(),
    val comparison: List<String> = emptyList(),
    val changes: List<String> = emptyList(),
    val method: ReadingMethod = ReadingMethod.NONE,
    val dropped: Int = 0,
)

val EMPTY_READING = NarrativeReading()

private val HEADER = Regex(
    "(?:^|\\n)[ \\t]*(impression|conclusions?|diagnosis|final diagnosis|comparison|findings|comment)s?[ \\t]*:",
    RegexOption.IGNORE_CASE,
)

enum class ReportSection { IMPRESSION, COMPARISON, FINDINGS, COMMENT }

private fun sectionOf(h: String): ReportSection {
    val k = h.lowercase(Locale.ROOT)
    return when {
        k.startsWith("comparison") -> ReportSection.COMPARISON
        k.startsWith("finding") -> ReportSection.FINDINGS
        k.startsWith("comment") -> ReportSection.COMMENT
        else -> ReportSection.IMPRESSION
    }
}

/** The report split into its labelled sections (text after each header, up to the next one). */
fun sectionsOf(text: String): List<Pair<ReportSection, String>> {
    val marks = HEADER.findAll(text).toList()
    return marks.mapIndexed { i, m ->
        val start = m.range.last + 1
        val end = marks.getOrNull(i + 1)?.range?.first ?: text.length
        sectionOf(m.groupValues[1]) to text.substring(start, end)
    }
}

private val LINES = Regex("\\n+")
private val SENTENCE = Regex("(?<=[.!?])\\s+(?=[A-Z0-9(])")
private val LIST_MARK = Regex("^\\s*(?:\\d{1,2}[.)]|[-•*])\\s+")

/** Sentences of a section, each a verbatim span of it (list numbers left off). */
fun sentencesOf(body: String): List<String> =
    body.split(LINES).flatMap { it.split(SENTENCE) }.map { it.replaceFirst(LIST_MARK, "").trim() }.filter { it.length >= 3 }

/** Words that state a change against an earlier study. Plain detection, no judgement. */
val CHANGE_WORDS = Regex(
    "\\b(new|newly|increas\\w*|decreas\\w*|enlarg\\w*|larger|smaller|grow\\w*|shrink\\w*|shrunk|stable|unchanged|resolv\\w*|interval|previously|prior|no longer|progress\\w*|improv\\w*|differs?|now)\\b",
    RegexOption.IGNORE_CASE,
)

/** Reads the report's own sections. Deterministic. */
fun readNarrativeRules(text: String): NarrativeReading {
    val sections = sectionsOf(text)
    fun of(s: ReportSection) = sections.filter { it.first == s }.flatMap { sentencesOf(it.second) }
    val impression = of(ReportSection.IMPRESSION)
    val comparison = of(ReportSection.COMPARISON)
    if (impression.isEmpty() && comparison.isEmpty()) return EMPTY_READING
    val changes = ((if (impression.isNotEmpty()) impression else of(ReportSection.FINDINGS)) + of(ReportSection.COMMENT))
        .filter { CHANGE_WORDS.containsMatchIn(it) }
    return NarrativeReading(impression, comparison, changes.distinct(), ReadingMethod.RULES, 0)
}

private const val MAX_REPORT_CHARS = 6000

fun narrativeSchema(): String =
    """{"type":"object","properties":{"impression":{"type":"array","items":{"type":"string"},"maxItems":12},"comparison":{"type":"array","items":{"type":"string"},"maxItems":12}},"required":["impression","comparison"]}"""

/** The on-device prompt. The report text is the only private input; the model only copies. */
fun narrativePrompt(text: String): String = listOf(
    "You read one radiology or pathology report. Copy sentences from it. Do not change any word.",
    "Copy into \"impression\" the sentences that give the report’s impression, conclusion or diagnosis.",
    "Copy into \"comparison\" the sentences that compare with an earlier study or say what changed.",
    "Do not explain, summarize or add anything. If there is none, return an empty list.",
    "",
    "REPORT",
    text.take(MAX_REPORT_CHARS),
    "",
    "Return JSON: {\"impression\":[\"...\"],\"comparison\":[\"...\"]}.",
).joinToString("\n")

/** The prompt for a photo of a paper report: copy values and sentences as printed. */
fun narrativePhotoPrompt(): String = listOf(
    "This is a photo of one page of a medical report. Copy what is printed. Do not change any word.",
    "If it lists lab tests, copy each into \"labs\" with its name, number, unit and reference range as printed.",
    "If it is a radiology or pathology report, copy its impression sentences into \"impression\"",
    "and the sentences that compare with an earlier study into \"comparison\".",
    "Do not explain or guess.",
    "Return JSON: {\"title\":\"...\",\"date\":\"YYYY-MM-DD\",\"labs\":[{\"name\":\"...\",\"value\":0,\"unit\":\"...\",\"low\":0,\"high\":0}],\"impression\":[],\"comparison\":[]}.",
).joinToString("\n")

internal fun squashReport(s: String): String = s.replace(Regex("\\s+"), " ").trim().lowercase(Locale.ROOT)

internal fun unfenceReply(text: String): String {
    val t = text.trim()
    val m = Regex("^```(?:json)?\\s*\\n?([\\s\\S]*?)\\n?```$").find(t)
    return m?.groupValues?.get(1)?.trim() ?: t
}

data class QuoteCheck(val kept: List<String>, val dropped: Int)

/**
 * Keeps only sentences found word for word in the report (whitespace and case aside). With no text
 * to check against (a photo the device cannot read the words of), every sentence is dropped.
 */
fun quoteChecked(sentences: List<String>, text: String?): QuoteCheck {
    val hay = text?.let(::squashReport)
    val kept = ArrayList<String>()
    var dropped = 0
    for (raw in sentences) {
        val s = raw.trim().take(400)
        if (hay == null || s.length < 8 || !hay.contains(squashReport(s))) dropped++
        else if (s !in kept) kept.add(s)
    }
    return QuoteCheck(kept, dropped)
}

internal fun JsonObject.stringList(key: String): List<String> =
    ((this[key] as? JsonArray) ?: JsonArray(emptyList())).mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p.isString }?.content }.take(12)

/** Validates the device model's reply against the report text. */
fun validateNarrative(reply: String, text: String?): NarrativeReading {
    val payload = try {
        Json.parseToJsonElement(unfenceReply(reply)) as? JsonObject
    } catch (_: Exception) {
        null
    } ?: return EMPTY_READING
    val imp = quoteChecked(payload.stringList("impression"), text)
    val comp = quoteChecked(payload.stringList("comparison"), text)
    val all = imp.kept + comp.kept
    return NarrativeReading(
        imp.kept,
        comp.kept,
        all.filterIndexed { i, s -> CHANGE_WORDS.containsMatchIn(s) && all.indexOf(s) == i },
        if (all.isNotEmpty()) ReadingMethod.DEVICE_MODEL else ReadingMethod.NONE,
        imp.dropped + comp.dropped,
    )
}
