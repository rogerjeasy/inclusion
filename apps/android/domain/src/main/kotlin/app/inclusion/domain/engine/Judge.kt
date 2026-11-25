// Soft-question judging, the pure half (architecture §10.3–10.5, MAT-02/MAT-03). See judge.ts.
// planJudging dedupes and batches questions; buildJudgePrompt renders the only prompt a
// JudgeModel receives; validateJudgeReply fails closed on anything it cannot prove.
package app.inclusion.domain.engine

import app.inclusion.domain.DeidentifiedSummary
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

const val MAX_BATCH_SIZE = 5
const val MAX_QUESTION_CHARS = 300

data class JudgeQuestion(
    /** `q1`…`q5`, local to the batch: what the model answers by. */
    val label: String,
    val qhash: String,
    val question: String,
    /** The facts the judge may cite, as facts-onc-1 IDs in summary order. */
    val facts: List<String>,
)

data class JudgeBatch(val questions: List<JudgeQuestion>)

/**
 * Collects the soft questions of the shortlisted trials that have no cached verdict, dedupes
 * them by qhash (identical questions are judged once), groups questions that need the same
 * facts, and splits them into batches of [batchSize] (at most 5; drop to 3 when replies run long).
 */
fun planJudging(
    results: ScreeningResults,
    trials: List<CriteriaProgram>,
    verdicts: Verdicts,
    batchSize: Int = MAX_BATCH_SIZE,
): List<JudgeBatch> {
    val size = batchSize.coerceIn(1, MAX_BATCH_SIZE)
    val byId = indexTrials(trials)
    val pending = LinkedHashMap<String, Pair<String, LinkedHashSet<String>>>()
    for (nctId in results.shortlist.sortedWith(::compareText)) {
        val trial = byId[nctId] ?: continue
        for (q in trial.soft) {
            if (q.qhash in verdicts) continue
            if (q.question.isEmpty() || q.question.length > MAX_QUESTION_CHARS) continue // I10
            val entry = pending[q.qhash]
            if (entry != null) entry.second.addAll(q.facts) else pending[q.qhash] = q.question to LinkedHashSet(q.facts)
        }
    }
    data class Item(val qhash: String, val question: String, val facts: List<String>, val signature: String)
    val items =
        pending.map { (qhash, e) ->
            val facts = sortFactIds(e.second.filter { factDef(it) != null })
            val signature = facts.joinToString(",") { (factDef(it)?.n ?: 0).toString().padStart(3, '0') }
            Item(qhash, e.first, facts, signature)
        }.sortedWith { a, b -> compareText(a.signature, b.signature).takeIf { it != 0 } ?: compareText(a.qhash, b.qhash) }

    return items.chunked(size).map { chunk ->
        JudgeBatch(chunk.mapIndexed { j, it -> JudgeQuestion("q${j + 1}", it.qhash, it.question, it.facts) })
    }
}

/** The judge prompt (§6.5). It can only be built from a summary and public questions. */
fun buildJudgePrompt(summary: DeidentifiedSummary, batch: JudgeBatch): String {
    val labelOf = summary.lines.associate { it.factId to it.label }
    val questionLines =
        batch.questions.map { q ->
            "${q.label} ${q.question} [facts: ${q.facts.mapNotNull { labelOf[it] }.joinToString(", ")}]"
        }
    return (
        listOf(
            "You check one patient's facts against clinical-trial criteria.",
            "Use only the FACTS. If the facts do not answer a question, answer UNKNOWN.",
            "APPLIES means the facts show the statement is true for this patient. " +
                "DOES_NOT_APPLY means the facts show it is false.",
            "Cite the F numbers you used, only from the facts listed for that question. " +
                "A fact shown as UNKNOWN cannot be cited.",
            "",
            "FACTS",
            summary.text,
            "",
            "QUESTIONS",
        ) + questionLines +
            listOf(
                "",
                "Return only JSON, one object per question: " +
                    "[{\"id\":\"q1\",\"verdict\":\"APPLIES|DOES_NOT_APPLY|UNKNOWN\",\"facts\":[\"F\u2026\"]}]",
            )
        ).joinToString("\n")
}

// ---------- Fail-closed validator (§10.5) ----------

enum class JudgeError { TIMEOUT, BUSY, QUOTA, SDK }

/** What came back from the model call. iOS returns a tool call's arguments (PLT-01). */
sealed interface JudgeReply {
    data class Text(val text: String) : JudgeReply
    data class Tool(val args: JsonElement) : JudgeReply
    data class Error(val error: JudgeError) : JudgeReply
}

enum class ValidationReason {
    ACCEPTED,
    MODEL_UNKNOWN,
    MODEL_ERROR,
    MALFORMED,
    SCHEMA_MISMATCH,
    MISSING,
    DUPLICATE,
    INVALID_VERDICT,
    UNCITED,
    CITED_UNAVAILABLE_FACT,
    CITED_FACT_NOT_IN_QUESTION,
    /** The on-device audit (Audit.kt) gave a different answer: definitive UNKNOWN. */
    AUDIT_DISAGREED,
    /** The on-device audit could not be read: UNKNOWN, retried by the next screening. */
    AUDIT_FAILED,
}

data class ValidatedVerdict(
    val label: String,
    val qhash: String,
    val verdict: Verdict,
    val reason: ValidationReason,
    /** Cited fact IDs, for ACCEPTED verdicts. */
    val facts: List<String>,
    /** Whether the verdict may enter verdictCache. Transient failures are retried instead. */
    val cacheable: Boolean,
)

private val TRANSIENT =
    setOf(
        ValidationReason.MODEL_ERROR,
        ValidationReason.MALFORMED,
        ValidationReason.SCHEMA_MISMATCH,
        ValidationReason.MISSING,
    )

/** JS `\s` as a regex class (WhiteSpace and LineTerminator), so the fence matches as in judge.ts. */
internal const val JS_SPACE = "[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]"
private val FENCE = Regex("^```(?:json)?$JS_SPACE*\\n?([\\s\\S]*?)\\n?```\\z")

/** Strips one surrounding Markdown code fence, which models often add around JSON. */
internal fun unfence(text: String): String {
    val t = jsTrim(text)
    val m = FENCE.find(t) ?: return t
    return jsTrim(m.groupValues[1])
}

private class RawItem(val id: String, val verdict: String, val facts: List<String>)

private fun stringOf(e: JsonElement?): String? = (e as? JsonPrimitive)?.takeIf { it.isString }?.content

private val ITEM_KEYS = setOf("id", "verdict", "facts")

/** Strict shape check: an array of {id, verdict, facts} with no other fields. */
private fun parseItems(payload: JsonElement): List<RawItem>? {
    val list = if (payload is JsonObject) payload.takeIf { it.size == 1 }?.get("verdicts") else payload
    if (list !is JsonArray) return null
    return list.map { it ->
        if (it !is JsonObject || !ITEM_KEYS.containsAll(it.keys)) return null
        val id = stringOf(it["id"]) ?: return null
        val verdict = stringOf(it["verdict"]) ?: return null
        val facts = it["facts"] as? JsonArray ?: return null
        RawItem(id, verdict, facts.map { f -> stringOf(f) ?: return null })
    }
}

/** JSON.parse: strict RFC 8259 text, or null. kotlinx alone accepts some non-JSON literals. */
internal fun parseStrictJson(text: String): JsonElement? {
    if (!isStrictJson(text)) return null
    return try {
        Json.parseToJsonElement(text)
    } catch (e: IllegalArgumentException) {
        null
    }
}

/**
 * Validates one model reply against its batch and the summary it was built from. Every rule
 * turns the affected verdict, or the whole batch, into UNKNOWN; nothing is ever upgraded.
 */
fun validateJudgeReply(reply: JudgeReply, batch: JudgeBatch, summary: DeidentifiedSummary): List<ValidatedVerdict> {
    fun unknown(q: JudgeQuestion, reason: ValidationReason) =
        ValidatedVerdict(q.label, q.qhash, Verdict.UNKNOWN, reason, emptyList(), reason !in TRANSIENT)
    fun all(reason: ValidationReason) = batch.questions.map { unknown(it, reason) }

    val payload =
        when (reply) {
            is JudgeReply.Error -> return all(ValidationReason.MODEL_ERROR)
            is JudgeReply.Text -> parseStrictJson(unfence(reply.text)) ?: return all(ValidationReason.MALFORMED)
            is JudgeReply.Tool -> reply.args
        }
    val items = parseItems(payload) ?: return all(ValidationReason.SCHEMA_MISMATCH)

    val byLabel = items.groupBy { it.id }
    val lines = summary.lines.associateBy { it.label }

    return batch.questions.map { q ->
        val answers = byLabel[q.label].orEmpty()
        if (answers.isEmpty()) return@map unknown(q, ValidationReason.MISSING)
        if (answers.size > 1) return@map unknown(q, ValidationReason.DUPLICATE)
        val a = answers[0]
        val verdict = Verdict.entries.firstOrNull { it.name == a.verdict } ?: return@map unknown(q, ValidationReason.INVALID_VERDICT)
        if (verdict == Verdict.UNKNOWN) return@map unknown(q, ValidationReason.MODEL_UNKNOWN)
        if (a.facts.isEmpty()) return@map unknown(q, ValidationReason.UNCITED)
        val cited = ArrayList<String>()
        for (label in a.facts) {
            val line = lines[label]
            if (line == null || line.unknown) return@map unknown(q, ValidationReason.CITED_UNAVAILABLE_FACT)
            if (line.factId !in q.facts) return@map unknown(q, ValidationReason.CITED_FACT_NOT_IN_QUESTION)
            cited += line.factId
        }
        ValidatedVerdict(q.label, q.qhash, verdict, ValidationReason.ACCEPTED, sortFactIds(cited), true)
    }
}

/** Merges validated verdicts into the cache; transient failures are left out to be retried. */
fun mergeVerdicts(verdicts: Verdicts, validated: List<ValidatedVerdict>): Verdicts {
    val next = LinkedHashMap(verdicts)
    for (v in validated) if (v.cacheable) next[v.qhash] = v.verdict
    return next
}
