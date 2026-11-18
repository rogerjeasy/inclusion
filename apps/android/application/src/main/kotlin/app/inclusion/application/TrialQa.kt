// Trial Q&A (TRI-10, mirror apps/web/src/application/patient/trialQa.ts): ask one question about
// one trial, answered by the on-device model from that trial's public text only, with the
// sentences it relied on. It is scoped to the trial and is not a health chat: the model may only
// answer from numbered public sentences, must cite them, and says "not found" otherwise. Nothing it
// says is trusted: an answer without valid citations, or any malformed reply, becomes NOT_FOUND
// (fail closed, like MAT-03). It always runs ONLY_ON_DEVICE, because the question itself could
// contain personal details.
package app.inclusion.application

import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.CriterionKind
import app.inclusion.domain.engine.SiteStatus
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

const val QA_MAX_QUESTION = 300
private const val QA_MAX_ANSWER = 700
private const val MAX_SOURCES = 80
private const val MAX_SOURCE_CHARS = 400

enum class QaSourceKind(val label: String) {
    SUMMARY("summary"), INCLUSION("who can join"), EXCLUSION("who cannot join"), QUESTION("rule"), BURDEN("what the study asks"), SITES("sites"),
}

data class QaSource(val id: String, val kind: QaSourceKind, val text: String)

sealed interface QaResult {
    data class Answer(val answer: String, val cites: List<QaSource>) : QaResult
    data object NotFound : QaResult
    /** No on-device model here (or the switch is off): the feature is hidden behind a plain note. */
    data object Unavailable : QaResult
    data object Empty : QaResult
}

private fun clip(s: String) = s.replace(Regex("\\s+"), " ").trim().take(MAX_SOURCE_CHARS)

/** The trial's public sentences, numbered. Only these can reach the prompt besides the question. */
fun qaSources(p: CriteriaProgram): List<QaSource> {
    val raw = ArrayList<Pair<QaSourceKind, String>>()
    raw += QaSourceKind.SUMMARY to p.title
    p.plainSummary.split(Regex("(?<=[.!?])\\s+")).filter { it.isNotBlank() }.forEach { raw += QaSourceKind.SUMMARY to it }
    p.hard.forEach { raw += (if (it.kind == CriterionKind.INCLUSION) QaSourceKind.INCLUSION else QaSourceKind.EXCLUSION) to it.span }
    p.soft.forEach { raw += QaSourceKind.QUESTION to it.span }
    p.burden.forEach { raw += QaSourceKind.BURDEN to it.span }
    val cities = p.sites.filter { it.status == SiteStatus.RECRUITING }.map { s -> if (s.state != null) "${s.city}, ${s.state}" else s.city }.distinct()
    if (cities.isNotEmpty()) raw += QaSourceKind.SITES to "Recruiting sites (${cities.size}): ${cities.take(25).joinToString("; ")}"
    val seen = HashSet<String>()
    val out = ArrayList<QaSource>()
    for ((kind, t) in raw) {
        val text = clip(t)
        if (text.isEmpty() || !seen.add(text)) continue
        out += QaSource("S${out.size + 1}", kind, text)
        if (out.size == MAX_SOURCES) break
    }
    return out
}

/** Normalizes the question: one line, bounded length. Null when it is too short. */
fun cleanQuestion(q: String): String? = q.replace(Regex("\\s+"), " ").trim().take(QA_MAX_QUESTION).takeIf { it.length >= 3 }

fun qaPrompt(sources: List<QaSource>, question: String): String = (
    listOf(
        "You answer one question about one clinical trial, using ONLY the numbered sentences below.",
        "Rules:",
        "- If the sentences do not answer the question, return {\"found\":false,\"answer\":\"\",\"cites\":[]}.",
        "- Never give medical advice, never say whether the reader can join, and never guess.",
        "- Answer in 1 to 3 short, plain sentences (grade 6 reading level), in English.",
        "- In \"cites\", list the IDs (like \"S3\") of every sentence your answer relies on.",
        "",
        "SENTENCES",
    ) + sources.map { "${it.id} (${it.kind.label}): ${it.text}" } + listOf(
        "",
        "QUESTION",
        question,
        "",
        "Return JSON: {\"found\":true,\"answer\":\"...\",\"cites\":[\"S1\"]}",
    )
    ).joinToString("\n")

/** Wording that tells the reader they can or can't join: only the study team decides (I7). */
private val VERDICT = listOf(
    Regex("""\b(?:you|you're|you are)\b[^.!?]{0,40}\b(?:eligible|ineligible|qualif(?:y|ies|ied)|accepted|a (?:good )?(?:fit|match|candidate))\b""", RegexOption.IGNORE_CASE),
    Regex("""\b(?:you|you're|you are)\b[^.!?]{0,20}\b(?:can|could|should|will|may)\s+(?:not\s+)?(?:join|enrol+|take part|participate|sign up)\b""", RegexOption.IGNORE_CASE),
    Regex("""\b(?:may|might|would) be eligible\b""", RegexOption.IGNORE_CASE),
)

private fun unfence(text: String): String {
    val t = text.trim()
    return Regex("""^```(?:json)?\s*\n?([\s\S]*?)\n?```$""").find(t)?.groupValues?.get(1)?.trim() ?: t
}

/** Fail-closed validation: every cited ID must exist, and an answer needs at least one cite. */
fun validateQa(reply: String, sources: List<QaSource>): QaResult {
    val o = runCatching { Json.parseToJsonElement(unfence(reply)) }.getOrNull() as? JsonObject ?: return QaResult.NotFound
    val found = (o["found"] as? JsonPrimitive)?.takeIf { !it.isString }?.content
    val answerRaw = (o["answer"] as? JsonPrimitive)?.takeIf { it.isString }?.content
    val citesRaw = o["cites"] as? JsonArray
    if (found != "true" || answerRaw == null || citesRaw == null) return QaResult.NotFound
    val answer = answerRaw.replace(Regex("\\s+"), " ").trim()
    if (answer.isEmpty() || answer.length > QA_MAX_ANSWER) return QaResult.NotFound
    if (VERDICT.any { it.containsMatchIn(answer) }) return QaResult.NotFound
    if (citesRaw.any { (it as? JsonPrimitive)?.isString != true }) return QaResult.NotFound
    val byId = sources.associateBy { it.id }
    val ids = citesRaw.map { (it as JsonPrimitive).content.trim() }.distinct()
    if (ids.isEmpty() || ids.any { it !in byId }) return QaResult.NotFound
    val cites = ids.map { byId.getValue(it) }
    // Every number in the answer must come from the cited sentences (no invented doses or dates).
    val cited = cites.joinToString(" ") { it.text }
    if (Regex("""\d+(?:[.,]\d+)?""").findAll(answer).any { !cited.contains(it.value) }) return QaResult.NotFound
    return QaResult.Answer(answer, cites)
}
