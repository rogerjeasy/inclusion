// Guided Fact Interview (REC-12, mirror apps/web/src/records/interview.ts): for people without
// electronic records. One question per fact, in an order that follows earlier answers (breast
// markers only for breast cancer, and so on). An answer is picked from a form, or typed in the
// person's own words and read by the on-device model, one question per call. The model only maps
// words to one value from the fact's closed list and must quote the words it used; it never does
// date arithmetic or builds lists, so date and list facts are form-only. Nothing is saved until
// the person confirms the value.
package app.inclusion.records

import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.factDef
import app.inclusion.domain.generated.FactKind
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull

data class InterviewStep(val id: String, val ask: ((String) -> RawValue?) -> Boolean = { true })

private val isBreast: ((String) -> RawValue?) -> Boolean = { v -> v("primary_cancer") == RawValue.Text("BREAST") }
private val isLung: ((String) -> RawValue?) -> Boolean = { v -> v("primary_cancer") == RawValue.Text("NSCLC") }

val INTERVIEW_STEPS: List<InterviewStep> = listOf(
    InterviewStep("primary_cancer"),
    InterviewStep("age_years"),
    InterviewStep("sex_at_birth"),
    InterviewStep("pregnancy_status") { v -> v("sex_at_birth") != RawValue.Text("MALE") },
    InterviewStep("stage"),
    InterviewStep("histology"),
    InterviewStep("brain_mets_status"),
    InterviewStep("measurable_disease"),
    InterviewStep("er_status", isBreast),
    InterviewStep("pr_status", isBreast),
    InterviewStep("her2_status", isBreast),
    InterviewStep("germline_brca", isBreast),
    InterviewStep("egfr_status", isLung),
    InterviewStep("alk_status", isLung),
    InterviewStep("pdl1_tps_percent", isLung),
    InterviewStep("prior_lines_metastatic"),
    InterviewStep("prior_therapy_classes"),
    InterviewStep("last_systemic_therapy_date"),
    InterviewStep("ecog"),
    InterviewStep("conditions"),
    InterviewStep("allergies"),
)

data class PlannedStep(val id: String, val known: Boolean)

/** The questions that apply now, given what is already confirmed. */
fun interviewPlan(store: FactStore): List<PlannedStep> {
    val value = { id: String -> store[id]?.takeIf { it.status == FactStatus.CONFIRMED }?.value }
    return INTERVIEW_STEPS.filter { it.ask(value) }.map { PlannedStep(it.id, store[it.id]?.status == FactStatus.CONFIRMED) }
}

/** Whether a fact can be answered in free text (read by the on-device model). */
fun acceptsFreeText(id: String): Boolean = when (factDef(id)?.kind) {
    FactKind.ENUM, FactKind.BOOLEAN, FactKind.INTEGER, FactKind.NUMBER -> true
    else -> false
}

const val MAX_ANSWER_CHARS = 500

private val HINTS = mapOf(
    "ecog" to "ECOG: 0 = fully active; 1 = can do light work, limited in hard activity; 2 = up and about more than half the day, cannot work; 3 = in bed or a chair more than half the day; 4 = in bed or a chair all day.",
    "her2_status" to "HER2: IHC 0 is NEGATIVE, IHC 1+ is LOW, IHC 2+ with negative ISH is LOW, IHC 3+ or positive ISH is POSITIVE.",
    "er_status" to "ER: under 1% is NEGATIVE, 1 to 10% is LOW, over 10% is POSITIVE.",
    "prior_lines_metastatic" to "Count separate treatment plans for cancer that has spread. Return a whole number.",
    "pregnancy_status" to "If pregnancy cannot apply to the person, use NOT_APPLICABLE.",
)

private fun fmt(n: Double): String = if (n % 1.0 == 0.0) n.toLong().toString() else n.toString()

private fun allowed(id: String): String {
    val d = factDef(id) ?: return ""
    return when (d.kind) {
        FactKind.ENUM -> "one of ${d.domain.joinToString(", ")}"
        FactKind.BOOLEAN -> "true or false"
        else -> {
            val range = if (d.minimum != null || d.maximum != null) " from ${d.minimum?.let(::fmt) ?: ""} to ${d.maximum?.let(::fmt) ?: ""}" else ""
            "a ${if (d.kind == FactKind.INTEGER) "whole number" else "number"}${d.unit?.let { " in $it" } ?: ""}$range"
        }
    }
}

/** One question per call. The person's answer is the only private input. */
fun interviewPrompt(id: String, answer: String): String = (
    listOf(
        "A person answered one question about their own health. Read only their answer.",
        "The fact is \"$id\". Its value must be ${allowed(id)}.",
    ) + listOfNotNull(HINTS[id]) + listOf(
        "If the answer does not clearly state the value, return {\"value\":null,\"quote\":\"\"}. Do not guess.",
        "Copy the exact words from the answer that state the value into \"quote\".",
        "",
        "ANSWER",
        answer.take(MAX_ANSWER_CHARS),
        "",
        "Return JSON: {\"value\":...,\"quote\":\"...\"}",
    )
    ).joinToString("\n")

data class InterviewReading(val value: RawValue, val quote: String)

private fun squash(s: String) = s.replace(Regex("\\s+"), " ").trim().lowercase()

private fun unfence(text: String): String {
    val t = text.trim()
    return Regex("""^```(?:json)?\s*\n?([\s\S]*?)\n?```$""").find(t)?.groupValues?.get(1)?.trim() ?: t
}

private val NUMBER_WORDS = listOf("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve")

/** Whether text states the number, in digits or (0–12) as an English word. */
fun mentionsNumber(text: String, n: Double): Boolean {
    val literal = Regex.escape(fmt(n))
    if (Regex("(?<![\\d.])$literal(?![\\d]|\\.\\d)").containsMatchIn(text)) return true
    val word = if (n % 1.0 == 0.0) NUMBER_WORDS.getOrNull(n.toInt()) else null
    return word != null && Regex("\\b$word\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)
}

/** Fail-closed: the value must be in the fact's domain and the quote must be in the answer. */
fun validateInterview(id: String, reply: String, answer: String): InterviewReading? {
    val o = runCatching { Json.parseToJsonElement(unfence(reply)) }.getOrNull() as? JsonObject ?: return null
    val quote = (o["quote"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return null
    val value = o["value"]
    if (quote.isBlank() || value == null || value is JsonNull || value !is JsonPrimitive) return null
    val q = quote.trim().take(300)
    if (!squash(answer).contains(squash(q))) return null
    val d = factDef(id) ?: return null
    if (!acceptsFreeText(id)) return null
    return when (d.kind) {
        FactKind.BOOLEAN -> when {
            value.booleanOrNull == true || (value.isString && value.content == "true") -> InterviewReading(RawValue.Bool(true), q)
            value.booleanOrNull == false || (value.isString && value.content == "false") -> InterviewReading(RawValue.Bool(false), q)
            else -> null
        }
        FactKind.INTEGER, FactKind.NUMBER -> {
            // Strictly a number: never a word the coercion would strip to digits ("1-2" → 12).
            val n = if (value.isString) value.content.takeIf { Regex("""^\s*-?\d+(?:\.\d+)?\s*$""").matches(it) }?.trim()?.toDoubleOrNull() else value.doubleOrNull
            if (n == null || !n.isFinite()) return null
            if (d.kind == FactKind.INTEGER && n % 1.0 != 0.0) return null
            if ((d.minimum != null && n < d.minimum!!) || (d.maximum != null && n > d.maximum!!)) return null
            if (!mentionsNumber(q, n)) return null
            InterviewReading(RawValue.Num(n), q)
        }
        FactKind.ENUM -> {
            if (q.replace(Regex("\\s"), "").length < 3 || !value.isString) return null
            val v = value.content.trim().uppercase().replace(Regex("[\\s-]+"), "_")
            if (v in d.domain) InterviewReading(RawValue.Text(v), q) else null
        }
        else -> null
    }
}
