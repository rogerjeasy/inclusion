package app.inclusion.application

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.records.engineFacts
import app.inclusion.records.forge
import app.inclusion.records.mapFhir
import app.inclusion.records.resourcesOf
import app.inclusion.records.confirmAll
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** A judge that answers from a script of faults, then UNKNOWN for everything. */
class ScriptedJudge(vararg faults: ModelFault?) : JudgePort {
    private val script = ArrayDeque(faults.toList())
    var calls = 0
    var warmUps = 0
    val asked = ArrayList<String>()
    override suspend fun warmUp() { warmUps++ }
    override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
        calls++
        val fault = if (script.isEmpty()) null else script.removeFirst()
        if (fault != null) return JudgeResult(JudgeReply.Error(if (fault == ModelFault.BUSY) JudgeError.BUSY else JudgeError.QUOTA), null, fault)
        asked += batch.questions.map { it.qhash }
        val arr = buildJsonArray { for (q in batch.questions) add(buildJsonObject { put("id", q.label); put("verdict", "UNKNOWN"); put("facts", JsonArray(emptyList())) }) }
        return JudgeResult(JudgeReply.Text(arr.toString()), InferenceSource.ON_DEVICE)
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class SchedulerTest {
    private val facts by lazy {
        val s = Files.data.sample("rosa")!!
        val imp = mapFhir(resourcesOf(s.bundle), "2026-11-15", Files.data.drugs)
        engineFacts(confirmAll(forge(emptyMap(), imp.candidates + s.intake, "2026-11-15T00:00:00Z"), "2026-11-15T00:00:00Z"))
    }

    private suspend fun run(judge: JudgePort, verdicts: app.inclusion.domain.engine.Verdicts = emptyMap(), events: MutableList<ScreeningEvent> = ArrayList(), pause: () -> PauseReason? = { null }) =
        runScreening(facts, Files.programs, null, verdicts, "2026-11-15", PrivacyMode.DEVICE_ONLY, judge, batchSize = 2, random = { 0.5 }, shouldPause = pause, onEvent = { events += it })

    @Test
    fun `the backoff grows, has jitter and a cap`() {
        val b = Backoff(baseMs = 1_000, capMs = 4_000)
        assertEquals(500, b.delayFor(1) { 0.0 })
        assertEquals(1_000, b.delayFor(1) { 1.0 })
        assertEquals(1_500, b.delayFor(2) { 0.5 })
        assertEquals(4_000, b.delayFor(9) { 1.0 })
    }

    @Test
    fun `the model is warmed up once, then a busy model is retried with backoff`() = runTest {
        val judge = ScriptedJudge(ModelFault.BUSY, ModelFault.BUSY)
        val events = ArrayList<ScreeningEvent>()
        val out = run(judge, events = events)
        assertNull(out.paused)
        assertEquals(1, judge.warmUps)
        assertTrue(events.first { it !is ScreeningEvent.Rules } is ScreeningEvent.Preparing)
        val retries = events.filterIsInstance<ScreeningEvent.Retrying>()
        assertEquals(listOf(1, 2), retries.map { it.attempt })
        assertEquals(listOf(750L, 1_500L), retries.map { it.delayMs })
        // Virtual time advanced by exactly the waits.
        assertEquals(2_250L, currentTime)
        assertTrue(events.last() is ScreeningEvent.Done)
    }

    @Test
    fun `a model that stays busy pauses, leaving its questions to resume later`() = runTest {
        val judge = ScriptedJudge(ModelFault.BUSY, ModelFault.BUSY, ModelFault.BUSY, ModelFault.BUSY)
        val out = run(judge)
        assertEquals(PauseReason.BUSY, out.paused)
        assertEquals(4, judge.calls)
        assertTrue((out.verdicts.keys - out.settledByRules.toSet()).isEmpty(), "nothing became Unknown (rules settled the rest)")
    }

    @Test
    fun `quota and battery stops pause at once and the checkpoint resumes the rest`() = runTest {
        // First batch answered, then the quota runs out.
        val first = ScriptedJudge(null, ModelFault.QUOTA)
        val events = ArrayList<ScreeningEvent>()
        val out = run(first, events = events)
        assertEquals(PauseReason.QUOTA, out.paused)
        assertEquals(2, out.verdicts.size - out.settledByRules.size)
        val paused = events.filterIsInstance<ScreeningEvent.Paused>().single()
        assertEquals(2, paused.done)
        // Resuming from the checkpoint never asks an answered question again.
        val second = ScriptedJudge()
        val done = run(second, out.verdicts)
        assertNull(done.paused)
        assertTrue(second.asked.none { it in out.verdicts.keys })
        assertTrue(done.verdicts.keys.containsAll(out.verdicts.keys))
        assertEquals(PauseReason.BATTERY, run(ScriptedJudge(ModelFault.BATTERY)).paused)
    }

    @Test
    fun `going to the background pauses before the next call`() = runTest {
        var background = false
        val judge = object : JudgePort {
            val inner = ScriptedJudge()
            override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
                background = true // the person leaves the app during the first call
                return inner.judge(summary, batch, mode)
            }
        }
        val out = run(judge, pause = { if (background) PauseReason.BACKGROUND else null })
        assertEquals(PauseReason.BACKGROUND, out.paused)
        assertEquals(1, judge.inner.calls)
    }

    @Test
    fun `no model at all is a rules-only screening, not a pause`() = runTest {
        val judge = object : JudgePort {
            override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode) =
                JudgeResult(JudgeReply.Error(JudgeError.SDK), null, ModelFault.UNAVAILABLE)
        }
        val out = run(judge)
        assertNull(out.paused)
        assertTrue(out.stats.rulesOnly)
    }
}
