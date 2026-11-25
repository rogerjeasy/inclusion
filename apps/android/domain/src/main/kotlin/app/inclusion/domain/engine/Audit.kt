// On-device audit of the judge, the pure half (mirror apps/web/src/domain/engine/audit.ts). An
// on-device model is weakest on numbers: thresholds, "more than" against "at least", units, equal
// values, months against days. So every definite verdict a device gives (APPLIES or
// DOES_NOT_APPLY, accepted by the validator) is asked again, one question at a time, with a
// stricter prompt that makes the model copy the fact value and compare it before it answers. The
// answer is kept only when both readings agree; anything else fails closed to UNKNOWN. Like the
// judge prompt, the audit prompt can only be built from the de-identified summary and a public
// question, and it only ever shows the facts that question lists. packages/conformance/audit/
// audit.json keeps this file identical to the web and Swift engines.
package app.inclusion.domain.engine

import app.inclusion.domain.DeidentifiedSummary
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/**
 * The audit's structured output. `value` and `check` give the model room to compare; only
 * `verdict` is used.
 */
val AUDIT_RESPONSE_SCHEMA: JsonObject =
    buildJsonObject {
        put("type", "object")
        putJsonObject("properties") {
            putJsonObject("value") { put("type", "string") }
            putJsonObject("check") { put("type", "string") }
            putJsonObject("verdict") {
                put("type", "string")
                putJsonArray("enum") { add("TRUE"); add("FALSE"); add("UNKNOWN") }
            }
        }
        putJsonArray("required") { add("value"); add("check"); add("verdict") }
    }

/** The audit prompt for one question: only the summary lines that question lists. */
fun buildAuditPrompt(summary: DeidentifiedSummary, q: JudgeQuestion): String {
    val lines = summary.lines.filter { it.factId in q.facts }.map { it.text }
    return (
        listOf(
            "You check ONE statement about a patient against the FACTS. Be strict: most mistakes come from numbers.",
            "Steps: 1) copy the fact value the statement depends on into \"value\". " +
                "2) in \"check\", compare it with the statement exactly: watch units, \"at least\" (>=) vs \"more than\" (>), " +
                "equal values, and months vs days. " +
                "3) verdict TRUE only if the facts prove the statement, FALSE only if they disprove it, otherwise UNKNOWN.",
            "",
            "FACTS",
        ) + lines.ifEmpty { listOf("(none)") } +
            listOf(
                "",
                "STATEMENT",
                q.question,
                "",
                "Return only JSON: {\"value\":\"…\",\"check\":\"…\",\"verdict\":\"TRUE|FALSE|UNKNOWN\"}",
            )
        ).joinToString("\n")
}

/** The questions of a validated batch that the audit asks again: accepted, definite verdicts. */
fun auditTargets(validated: List<ValidatedVerdict>, batch: JudgeBatch): List<JudgeQuestion> {
    val definite = validated.filter { it.reason == ValidationReason.ACCEPTED && it.verdict != Verdict.UNKNOWN }.map { it.qhash }.toSet()
    return batch.questions.filter { it.qhash in definite }
}

private val AUDIT_KEYS = setOf("value", "check", "verdict")

private fun isString(e: Any?): Boolean = e is JsonPrimitive && e.isString

/**
 * The audit's verdict, read strictly: one object with only `value`, `check` and `verdict`, all
 * strings, `verdict` one of TRUE, FALSE, UNKNOWN. Anything else, or an error, is null.
 */
fun readAuditReply(reply: JudgeReply): Verdict? {
    val payload =
        when (reply) {
            is JudgeReply.Error -> return null
            is JudgeReply.Tool -> reply.args
            is JudgeReply.Text -> parseStrictJson(unfence(reply.text)) ?: return null
        }
    if (payload !is JsonObject) return null
    if (!AUDIT_KEYS.containsAll(payload.keys)) return null
    if (!isString(payload["value"]) || !isString(payload["check"])) return null
    val verdict = payload["verdict"]
    if (!isString(verdict)) return null
    return when ((verdict as JsonPrimitive).content) {
        "TRUE" -> Verdict.APPLIES
        "FALSE" -> Verdict.DOES_NOT_APPLY
        "UNKNOWN" -> Verdict.UNKNOWN
        else -> null
    }
}

/**
 * Combines a validated verdict with its audit. An accepted definite verdict stays only when the
 * audit agrees. A disagreement (including an audit UNKNOWN) is a definitive UNKNOWN; an audit that
 * could not be read (an error, a malformed reply, or an answer not computed on the device: pass
 * null) is a transient UNKNOWN that stays out of the cache, so the next screening asks again.
 * Verdicts that were not audited pass through unchanged (the same instance).
 */
fun applyAudit(v: ValidatedVerdict, audit: Verdict?): ValidatedVerdict {
    if (v.reason != ValidationReason.ACCEPTED || v.verdict == Verdict.UNKNOWN) return v
    if (audit == v.verdict) return v
    return ValidatedVerdict(
        label = v.label,
        qhash = v.qhash,
        verdict = Verdict.UNKNOWN,
        reason = if (audit == null) ValidationReason.AUDIT_FAILED else ValidationReason.AUDIT_DISAGREED,
        facts = emptyList(),
        cacheable = audit != null,
    )
}
