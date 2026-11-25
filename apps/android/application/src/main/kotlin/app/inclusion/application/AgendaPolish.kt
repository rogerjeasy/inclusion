// Optional polishing of the agenda's wording, ON THE DEVICE (mirror
// apps/web/src/application/patient/agendaPolish.ts). The lines carry the patient's facts, so the
// prompt goes only to the device-only port. The validator fails closed, line by line: a rewrite is
// kept only when it keeps every number and every protected value of the original, adds no promise
// of eligibility and stays short; otherwise the original wording stands. The shared brief never
// carries polished text. Conformance: packages/conformance/visits/agenda-polish.json.
package app.inclusion.application

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** One agenda line as the patient reads it, and the shown values a rewrite must keep verbatim. */
data class AgendaLine(val id: String, val text: String, val keep: List<String>)

val POLISH_LANGUAGES = mapOf("en" to "English", "fr" to "French", "es" to "Spanish", "de" to "German", "it" to "Italian")
const val MAX_POLISH_LINES = 20
const val MIN_POLISHED_CHARS = 8
const val MAX_POLISHED_CHARS = 280

/** Words a rewrite may not introduce (invariant I7: never "eligible", never a guarantee). */
private val BANNED_STEMS = listOf("eligib", "éligib", "elegib", "berechtigt", "guarant", "garant")
private val SPACES = Regex("[ \\t\\r\\n]+")
private val DIGITS = Regex("[0-9]+")
private val MARKUP = Regex("[{}<>]")

/** The device-only prompt; null when there is nothing to polish or the language is unknown. */
fun polishPrompt(lines: List<AgendaLine>, language: String): String? {
    val name = POLISH_LANGUAGES[language] ?: return null
    val use = lines.take(MAX_POLISH_LINES)
    if (use.isEmpty()) return null
    return (listOf(
        "You polish the wording of a patient's questions for a medical visit, in $name.",
        "Rewrite each line so it sounds warm, clear and natural, at a grade 6 to 8 reading level.",
        "Keep the meaning of each line. Keep every number, date, trial ID, test name and medicine name exactly as written.",
        "Do not add facts, advice or new questions. Do not say that anyone is eligible.",
        "Answer with JSON only: {\"items\":[{\"id\":\"...\",\"text\":\"...\"}]}, one item per line, with the same ids.",
        "Lines:",
    ) + use.map { "[${it.id}] ${it.text}" }).joinToString("\n")
}

private fun digitRuns(s: String): Set<String> = DIGITS.findAll(s).map { it.value }.toSet()

/** The rewrites that keep everything the original says, by line ID. Never throws. */
fun validatePolish(lines: List<AgendaLine>, reply: JsonElement?): Map<String, String> {
    val out = LinkedHashMap<String, String>()
    val items = ((reply as? JsonObject)?.get("items") as? JsonArray) ?: return out
    val byId = lines.take(MAX_POLISH_LINES).associateBy { it.id }
    for (it in items) {
        val o = it as? JsonObject ?: continue
        val id = (o["id"] as? JsonPrimitive)?.takeIf { p -> p.isString }?.content ?: continue
        val raw = (o["text"] as? JsonPrimitive)?.takeIf { p -> p.isString }?.content ?: continue
        val line = byId[id] ?: continue
        if (id in out) continue
        val text = raw.replace(SPACES, " ").trim()
        if (text.length < MIN_POLISHED_CHARS || text.length > MAX_POLISHED_CHARS) continue
        if (MARKUP.containsMatchIn(text)) continue
        if (digitRuns(text) != digitRuns(line.text)) continue
        val lower = text.lowercase()
        if (!line.keep.all { k -> k.isEmpty() || lower.contains(k.lowercase()) }) continue
        val before = line.text.lowercase()
        if (BANNED_STEMS.any { s -> lower.contains(s) && !before.contains(s) }) continue
        out[id] = text
    }
    return out
}
