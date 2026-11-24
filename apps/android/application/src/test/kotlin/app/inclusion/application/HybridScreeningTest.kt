package app.inclusion.application

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeQuestion
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.domain.engine.ValidatedVerdict
import app.inclusion.domain.engine.ValidationReason
import app.inclusion.domain.engine.Verdict
import app.inclusion.domain.engine.Verdicts
import app.inclusion.domain.engine.summarize
import app.inclusion.domain.hearth.JudgeRung
import app.inclusion.records.confirmAll
import app.inclusion.records.engineFacts
import app.inclusion.records.forge
import app.inclusion.records.mapFhir
import app.inclusion.records.resourcesOf
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Rules settle first, then the judge; with the cloud backup on, what a device answered badly is
 * asked once more in the cloud (mirror apps/web/src/application/patient/screening.test.ts).
 */
class HybridScreeningTest {
    private val now = "2026-11-15"
    private val facts by lazy {
        val s = Files.data.sample("rosa")!!
        val imp = mapFhir(resourcesOf(s.bundle), now, Files.data.drugs)
        engineFacts(confirmAll(forge(emptyMap(), imp.candidates + s.intake, "2026-11-15T00:00:00Z"), "2026-11-15T00:00:00Z"))
    }
    private val summary by lazy { summarize(facts, now) }

    /** An answer citing a known fact the question lists, else Unknown: what a good model returns. */
    private fun goodReply(batch: JudgeBatch, s: DeidentifiedSummary) = buildJsonArray {
        for (q in batch.questions) add(buildJsonObject {
            val line = s.lines.firstOrNull { !it.unknown && it.factId in q.facts }
            put("id", q.label)
            put("verdict", if (line != null) "APPLIES" else "UNKNOWN")
            put("facts", JsonArray(listOfNotNull(line?.label).map(::JsonPrimitive)))
        })
    }.toString()

    /** A device that answers [deviceReply] and a cloud that answers well, recording both. */
    private inner class HybridJudge(
        private val deviceReply: (JudgeBatch, DeidentifiedSummary) -> String = { _, _ -> "not json" },
        private val rung: JudgeRung? = null,
        private val cloudSource: InferenceSource? = InferenceSource.IN_CLOUD,
    ) : JudgePort {
        val device = ArrayList<String>()
        val cloud = ArrayList<List<String>>()
        val cloudModes = ArrayList<PrivacyMode>()
        override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
            device += batch.questions.map { it.qhash }
            return JudgeResult(JudgeReply.Text(deviceReply(batch, summary)), InferenceSource.ON_DEVICE, rung = rung)
        }
        override suspend fun judgeInCloud(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
            cloud += batch.questions.map { it.label }
            cloudModes += mode
            if (cloudSource == null) return JudgeResult(JudgeReply.Error(app.inclusion.domain.engine.JudgeError.SDK), null, ModelFault.UNAVAILABLE)
            return JudgeResult(JudgeReply.Text(goodReply(batch, summary)), cloudSource)
        }
    }

    private suspend fun run(judge: JudgePort, mode: PrivacyMode, verdicts: Verdicts = emptyMap()) =
        runScreening(facts, Files.programs, null, verdicts, now, mode, judge, batchSize = 5, random = { 0.5 })

    // ---------- rules first ----------

    @Test
    fun `settled questions never reach a model, and the stats count them`() = runTest {
        val judge = ScriptedJudge()
        val out = run(judge, PrivacyMode.DEVICE_ONLY)
        assertTrue(out.settledByRules.isNotEmpty(), "Rosa's ECOG and lab questions are settled by rules")
        assertEquals(out.settledByRules.size, out.stats.settledByRules)
        assertTrue(judge.asked.none { it in out.settledByRules }, "no settled question was sent to the judge")
        assertTrue(out.settledByRules.all { out.sources[it] == VerdictSource.RULES })
        assertTrue(out.settledByRules.all { out.verdicts[it] != Verdict.UNKNOWN })
    }

    @Test
    fun `a rule replaces a cached Unknown but never a real answer`() = runTest {
        val q = run(ScriptedJudge(), PrivacyMode.DEVICE_ONLY).settledByRules.first()
        val real = run(ScriptedJudge(), PrivacyMode.DEVICE_ONLY, mapOf(q to Verdict.DOES_NOT_APPLY))
        assertEquals(Verdict.DOES_NOT_APPLY, real.verdicts[q])
        assertFalse(q in real.settledByRules)
        val unknown = run(ScriptedJudge(), PrivacyMode.DEVICE_ONLY, mapOf(q to Verdict.UNKNOWN))
        assertTrue(q in unknown.settledByRules)
        assertTrue(unknown.verdicts[q] != Verdict.UNKNOWN)
    }

    // ---------- hybrid retry ----------

    @Test
    fun `needsCloudRetry asks again only what a device answered badly`() {
        val known = summary.lines.first { !it.unknown }.factId
        val q = JudgeQuestion("q1", "h1", "Question?", listOf(known))
        fun v(reason: ValidationReason) = ValidatedVerdict("q1", "h1", Verdict.UNKNOWN, reason, emptyList(), true)
        assertTrue(needsCloudRetry(null, q, summary), "missing")
        assertFalse(needsCloudRetry(ValidatedVerdict("q1", "h1", Verdict.APPLIES, ValidationReason.ACCEPTED, listOf(known), true), q, summary))
        assertTrue(needsCloudRetry(v(ValidationReason.MALFORMED), q, summary))
        assertTrue(needsCloudRetry(v(ValidationReason.UNCITED), q, summary))
        assertTrue(needsCloudRetry(v(ValidationReason.MODEL_UNKNOWN), q, summary), "Unknown while every fact is known")
        assertFalse(needsCloudRetry(v(ValidationReason.MODEL_UNKNOWN), q.copy(facts = listOf(known, "no_such_fact")), summary))
        assertFalse(needsCloudRetry(v(ValidationReason.MODEL_UNKNOWN), q.copy(facts = emptyList()), summary))
    }

    @Test
    fun `with the cloud backup, a device's bad answers are asked once more in the cloud`() = runTest {
        val judge = HybridJudge()
        val out = run(judge, PrivacyMode.CLOUD_BACKUP)
        assertTrue(out.stats.questions > 0)
        assertEquals(out.stats.questions, judge.cloud.sumOf { it.size }, "every malformed answer went to the cloud once")
        assertEquals(out.stats.questions, out.stats.retriedInCloud)
        assertEquals(out.stats.questions, out.stats.judgedInCloud)
        assertEquals(out.stats.questions, out.stats.judgedOnDevice)
        assertTrue(judge.cloud.all { labels -> labels == labels.indices.map { "q${it + 1}" } }, "the retry batch is relabelled from q1")
        assertTrue(judge.cloudModes.all { it == PrivacyMode.CLOUD_BACKUP })
        val fromCloud = out.sources.filterValues { it == VerdictSource.IN_CLOUD }.keys
        assertTrue(fromCloud.isNotEmpty())
        assertTrue(fromCloud.none { it in out.settledByRules })
    }

    @Test
    fun `device only never retries in the cloud`() = runTest {
        val judge = HybridJudge()
        val out = run(judge, PrivacyMode.DEVICE_ONLY)
        assertTrue(judge.cloud.isEmpty())
        assertEquals(0, out.stats.retriedInCloud)
        assertEquals(0, out.stats.judgedInCloud)
    }

    @Test
    fun `good device answers stay on the device`() = runTest {
        val judge = HybridJudge(deviceReply = ::goodReply)
        val out = run(judge, PrivacyMode.CLOUD_BACKUP)
        // Only answers the model could not give although every fact is known would go again.
        val retried = judge.cloud.sumOf { it.size }
        assertEquals(retried, out.stats.retriedInCloud)
        assertTrue(retried < out.stats.questions)
        assertTrue(out.sources.values.any { it == VerdictSource.ON_DEVICE })
    }

    @Test
    fun `a refused cloud retry changes nothing`() = runTest {
        val judge = HybridJudge(cloudSource = null)
        val out = run(judge, PrivacyMode.CLOUD_BACKUP)
        assertTrue(judge.cloud.isNotEmpty())
        assertEquals(0, out.stats.retriedInCloud)
        assertEquals(0, out.stats.judgedInCloud)
        assertTrue(out.sources.values.none { it == VerdictSource.IN_CLOUD })
    }

    @Test
    fun `answers from a family device are counted and labelled apart`() = runTest {
        val judge = HybridJudge(deviceReply = ::goodReply, rung = JudgeRung.FAMILY_DEVICE)
        val out = run(judge, PrivacyMode.DEVICE_ONLY)
        assertEquals(out.stats.questions, out.stats.judgedOnFamily)
        assertEquals(0, out.stats.judgedOnDevice)
        assertTrue(out.sources.values.any { it == VerdictSource.FAMILY_DEVICE })
        assertTrue(out.sources.values.none { it == VerdictSource.ON_DEVICE })
    }

    // ---------- routing summary and labels ----------

    @Test
    fun `the routing summary lists each rung, prepared only in a demo and family only when used`() {
        val s = ScreeningStats(10, 0, 5, 8, 4, 3, 1, false, prepared = 2, settledByRules = 3, retriedInCloud = 1)
        assertEquals(
            listOf(RouteRung.RULES to 3, RouteRung.DEVICE to 4, RouteRung.CLOUD to 3, RouteRung.OPEN to 1),
            routeRows(s, isDemo = false).map { it.rung to it.count },
        )
        assertEquals(
            listOf(RouteRung.RULES, RouteRung.PREPARED, RouteRung.DEVICE, RouteRung.FAMILY, RouteRung.CLOUD, RouteRung.OPEN),
            routeRows(s.copy(judgedOnFamily = 2), isDemo = true).map { it.rung },
        )
    }

    @Test
    fun `each answer is labelled with its source, or the generic label for older records`() {
        val verdicts = mapOf("a" to Verdict.APPLIES, "b" to Verdict.UNKNOWN, "c" to Verdict.DOES_NOT_APPLY)
        val by = mapOf("a" to VerdictSource.PREPARED, "b" to VerdictSource.RULES)
        assertEquals(AnswerLabel.From(VerdictSource.PREPARED, "gemini-x"), answerLabel("a", verdicts, by, "gemini-x"))
        assertEquals(AnswerLabel.From(VerdictSource.RULES, "AI"), answerLabel("b", verdicts, by, null))
        assertEquals(AnswerLabel.Generic, answerLabel("c", verdicts, by, null))
        assertEquals(null, answerLabel("d", verdicts, by, null))
    }
}
