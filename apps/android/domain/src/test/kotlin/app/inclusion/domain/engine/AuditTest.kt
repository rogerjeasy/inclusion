// The on-device audit (Audit.kt) against the shared vectors the web writes
// (packages/conformance/audit/audit.json, from apps/web/src/domain/engine/audit.test.ts): the
// prompt byte for byte, which verdicts are audited, how a reply is read, and how it combines.
package app.inclusion.domain.engine

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertSame
import kotlin.test.assertTrue

class AuditTest {
    private val file: JsonObject by lazy {
        Json.parseToJsonElement(File(ConformanceFiles.root, "audit/audit.json").readText()).jsonObject
    }
    private val summary by lazy {
        summarize(Decode.facts(file.getValue("facts").jsonObject), file.getValue("now").jsonPrimitive.content)
    }

    private fun str(o: JsonObject, key: String) = o.getValue(key).jsonPrimitive.content

    private fun question(o: JsonObject) =
        JudgeQuestion(str(o, "label"), str(o, "qhash"), str(o, "question"), o.getValue("facts").jsonArray.map { it.jsonPrimitive.content })

    private fun validated(o: JsonObject) =
        ValidatedVerdict(
            label = str(o, "label"),
            qhash = str(o, "qhash"),
            verdict = Verdict.valueOf(str(o, "verdict")),
            reason = ValidationReason.valueOf(str(o, "reason")),
            facts = o.getValue("facts").jsonArray.map { it.jsonPrimitive.content },
            cacheable = o.getValue("cacheable").jsonPrimitive.boolean,
        )

    private fun verdictOrNull(e: kotlinx.serialization.json.JsonElement?): Verdict? =
        if (e == null || e is JsonNull) null else Verdict.valueOf((e as JsonPrimitive).content)

    @Test
    fun `the audit prompt matches the web byte for byte`() {
        val prompts = file.getValue("prompts").jsonArray
        assertTrue(prompts.isNotEmpty())
        for (p in prompts) {
            val o = p.jsonObject
            assertEquals(str(o, "prompt"), buildAuditPrompt(summary, question(o.getValue("question").jsonObject)))
        }
    }

    @Test
    fun `the prompt shows only the facts the question lists`() {
        val q = question(file.getValue("prompts").jsonArray[0].jsonObject.getValue("question").jsonObject)
        val p = buildAuditPrompt(summary, q)
        assertTrue(summary.lines.first { it.factId == "lvef_percent" }.text in p)
        assertTrue(summary.lines.first { it.factId == "age_years" }.text !in p)
        assertTrue("FACTS\n(none)\n" in buildAuditPrompt(summary, q.copy(facts = emptyList())))
    }

    @Test
    fun `only accepted definite verdicts are audited`() {
        val t = file.getValue("targets").jsonObject
        val batch = JudgeBatch(t.getValue("questions").jsonArray.map { question(it.jsonObject) })
        val v = t.getValue("validated").jsonArray.map { validated(it.jsonObject) }
        assertEquals(t.getValue("expect").jsonArray.map { it.jsonPrimitive.content }, auditTargets(v, batch).map { it.qhash })
    }

    @Test
    fun `audit replies are read strictly`() {
        val replies = file.getValue("replies").jsonArray
        assertTrue(replies.size >= 12)
        for (r in replies) {
            val o = r.jsonObject
            assertEquals(verdictOrNull(o["expect"]), readAuditReply(Decode.reply(o.getValue("reply").jsonObject)), str(o, "name"))
        }
    }

    @Test
    fun `an audit keeps a verdict only when both readings agree`() {
        val combine = file.getValue("combine").jsonArray
        assertTrue(combine.isNotEmpty())
        for (c in combine) {
            val o = c.jsonObject
            val first = validated(o.getValue("first").jsonObject)
            val got = applyAudit(first, verdictOrNull(o["audit"]))
            assertEquals(validated(o.getValue("expect").jsonObject), got, str(o, "name"))
            if (first.reason != ValidationReason.ACCEPTED) assertSame(first, got, "never upgrades: ${str(o, "name")}")
        }
    }

    @Test
    fun `the response schema lists the three fields`() {
        assertEquals(listOf("value", "check", "verdict"), AUDIT_RESPONSE_SCHEMA.getValue("required").jsonArray.map { it.jsonPrimitive.content })
        val verdict = AUDIT_RESPONSE_SCHEMA.getValue("properties").jsonObject.getValue("verdict").jsonObject
        assertEquals(listOf("TRUE", "FALSE", "UNKNOWN"), verdict.getValue("enum").jsonArray.map { it.jsonPrimitive.content })
    }
}
