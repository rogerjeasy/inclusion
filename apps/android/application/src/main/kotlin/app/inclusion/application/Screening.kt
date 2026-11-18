// Screening orchestrator (mirror apps/web/src/application/patient/screening.ts) with the
// quota-aware scheduler of PLT-02. Rules first, over every trial; then the shortlist's soft
// questions go to the judge, at most judge_batch_size per call, built only from the de-identified
// summary. Every reply passes the fail-closed validator; verdicts are checkpointed after each
// batch (MAT-13), so a paused or killed app resumes where it left off. The scheduler warms the
// model up first, retries BUSY with capped exponential backoff and jitter, and pauses cleanly on
// a quota, battery or background stop instead of turning unanswered questions into Unknown.
package app.inclusion.application

import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.EngineConfig
import app.inclusion.domain.engine.Facts
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.domain.engine.LocationProfile
import app.inclusion.domain.engine.MAX_BATCH_SIZE
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.engine.ScreeningResults
import app.inclusion.domain.engine.Verdict
import app.inclusion.domain.engine.Verdicts
import app.inclusion.domain.engine.mergeVerdicts
import app.inclusion.domain.engine.planJudging
import app.inclusion.domain.engine.screen
import app.inclusion.domain.engine.summarize
import app.inclusion.domain.engine.validateJudgeReply
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlin.math.min
import kotlin.math.pow

data class ScreeningStats(
    val trials: Int,
    val excluded: Int,
    val shortlisted: Int,
    val questions: Int,
    val judgedOnDevice: Int,
    val judgedInCloud: Int,
    /** Answers the validator turned into Unknown, or that the model could not answer. */
    val unknown: Int,
    /** No judge was available (no on-device model and no cloud backup). */
    val rulesOnly: Boolean,
    /** Demo only: questions answered in advance by the demo pack (no model call at all). */
    val prepared: Int? = null,
)

/** Why a screening stopped before it finished (PLT-02). It resumes from the checkpoint. */
enum class PauseReason { BUSY, QUOTA, BATTERY, BACKGROUND }

sealed interface ScreeningEvent {
    data class Rules(val trials: Int, val shortlisted: Int) : ScreeningEvent
    /** The on-device model is being loaded before the first question. */
    data object Preparing : ScreeningEvent
    data class Judge(val done: Int, val total: Int, val source: InferenceSource?) : ScreeningEvent
    /** The model was busy; the same batch is retried after [delayMs]. */
    data class Retrying(val attempt: Int, val delayMs: Long) : ScreeningEvent
    data class Paused(val reason: PauseReason, val done: Int, val total: Int) : ScreeningEvent
    data class Done(val stats: ScreeningStats) : ScreeningEvent
}

data class ScreeningOutput(val results: ScreeningResults, val verdicts: Verdicts, val stats: ScreeningStats, val paused: PauseReason? = null)

/**
 * Capped exponential backoff with "equal jitter": attempt n waits between half and all of
 * min(cap, base · factor^(n−1)), so retries from many apps don't line up.
 */
data class Backoff(
    val baseMs: Long = 1_000,
    val factor: Double = 2.0,
    val capMs: Long = 16_000,
    /** Calls per batch, the first included. */
    val maxAttempts: Int = 4,
) {
    fun delayFor(attempt: Int, random: () -> Double): Long {
        val ceiling = min(capMs.toDouble(), baseMs * factor.pow((attempt - 1).coerceAtLeast(0)))
        return (ceiling / 2 + random().coerceIn(0.0, 1.0) * ceiling / 2).toLong()
    }
}

private fun pauseOf(f: ModelFault?): PauseReason? = when (f) {
    ModelFault.QUOTA -> PauseReason.QUOTA
    ModelFault.BATTERY -> PauseReason.BATTERY
    ModelFault.BACKGROUND -> PauseReason.BACKGROUND
    else -> null
}

suspend fun runScreening(
    facts: Facts,
    programs: List<CriteriaProgram>,
    profile: LocationProfile?,
    verdicts: Verdicts,
    now: String,
    mode: PrivacyMode,
    judge: JudgePort,
    config: EngineConfig = EngineConfig(),
    rounds: Int = 2,
    batchSize: Int = MAX_BATCH_SIZE,
    backoff: Backoff = Backoff(),
    random: () -> Double = { Math.random() },
    clockMs: () -> Long = { System.nanoTime() / 1_000_000 },
    /** Checked before every call: a reason to stop now (the app went to the background). */
    shouldPause: () -> PauseReason? = { null },
    screener: (ScreenInput) -> ScreeningResults = ::screen,
    onEvent: (ScreeningEvent) -> Unit = {},
    onCheckpoint: suspend (Verdicts) -> Unit = {},
    onCall: (JudgeResult, latencyMs: Long) -> Unit = { _, _ -> },
): ScreeningOutput {
    fun run(v: Verdicts) = screener(ScreenInput(facts, programs, profile, v, now, config))
    var current = verdicts
    var results = run(current)
    onEvent(ScreeningEvent.Rules(programs.size, results.shortlist.size))
    val summary = summarize(facts, now)
    var questions = 0
    var onDevice = 0
    var inCloud = 0
    var unknown = 0
    var rulesOnly = false
    var paused: PauseReason? = null
    var warmed = false

    rounds@ for (round in 0 until rounds) {
        val batches = planJudging(results, programs, current, batchSize)
        if (batches.isEmpty()) break
        if (!warmed) {
            warmed = true
            onEvent(ScreeningEvent.Preparing)
            runCatching { judge.warmUp() }
        }
        val total = batches.sumOf { it.questions.size }
        var done = 0
        for (batch in batches) {
            if (!currentCoroutineContext().isActive) break@rounds
            shouldPause()?.let { paused = it; onEvent(ScreeningEvent.Paused(it, done, total)); break@rounds }
            var attempt = 1
            var result: JudgeResult
            while (true) {
                val t0 = clockMs()
                result = judge.judge(summary, batch, mode)
                onCall(result, clockMs() - t0)
                if (result.fault != ModelFault.BUSY || attempt >= backoff.maxAttempts) break
                val wait = backoff.delayFor(attempt, random)
                onEvent(ScreeningEvent.Retrying(attempt, wait))
                delay(wait)
                attempt++
                if (!currentCoroutineContext().isActive) break@rounds
            }
            val (reply, source) = result
            if (reply is JudgeReply.Error && source == null && done == 0 && questions == 0 && reply.error == JudgeError.SDK && result.fault in listOf(null, ModelFault.UNAVAILABLE)) {
                // No model here at all: rules-only screening. Unjudged questions stay "not yet checked".
                rulesOnly = true
                break@rounds
            }
            // A quota, battery or background stop, or a model that stayed busy: pause, keep the
            // questions unjudged, and resume later from the checkpoint.
            val stop = pauseOf(result.fault) ?: if (result.fault == ModelFault.BUSY) PauseReason.BUSY else null
            if (stop != null) {
                paused = stop
                onEvent(ScreeningEvent.Paused(stop, done, total))
                break@rounds
            }
            val validated = validateJudgeReply(reply, batch, summary)
            current = mergeVerdicts(current, validated)
            questions += batch.questions.size
            done += batch.questions.size
            if (source == InferenceSource.ON_DEVICE) onDevice += batch.questions.size
            if (source == InferenceSource.IN_CLOUD) inCloud += batch.questions.size
            unknown += validated.count { it.verdict == Verdict.UNKNOWN }
            onCheckpoint(current)
            onEvent(ScreeningEvent.Judge(done, total, source))
        }
        results = run(current)
    }
    results = run(current)
    val stats = ScreeningStats(
        trials = programs.size,
        excluded = results.excluded.size,
        shortlisted = results.shortlist.size,
        questions = questions,
        judgedOnDevice = onDevice,
        judgedInCloud = inCloud,
        unknown = unknown,
        rulesOnly = rulesOnly,
    )
    if (paused == null) onEvent(ScreeningEvent.Done(stats))
    return ScreeningOutput(results, current, stats, paused)
}
