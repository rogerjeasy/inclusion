// Screening orchestrator (mirror apps/web/src/application/patient/screening.ts). Rules first, over
// every trial; then the shortlist's soft questions go to the judge, at most 5 per call, built only
// from the de-identified summary. Every reply passes the fail-closed validator; verdicts are
// checkpointed after each batch, so a paused app resumes where it left off.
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
import kotlinx.coroutines.isActive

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

sealed interface ScreeningEvent {
    data class Rules(val trials: Int, val shortlisted: Int) : ScreeningEvent
    data class Judge(val done: Int, val total: Int, val source: InferenceSource?) : ScreeningEvent
    data class Done(val stats: ScreeningStats) : ScreeningEvent
}

data class ScreeningOutput(val results: ScreeningResults, val verdicts: Verdicts, val stats: ScreeningStats)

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
    onEvent: (ScreeningEvent) -> Unit = {},
    onCheckpoint: suspend (Verdicts) -> Unit = {},
): ScreeningOutput {
    fun run(v: Verdicts) = screen(ScreenInput(facts, programs, profile, v, now, config))
    var current = verdicts
    var results = run(current)
    onEvent(ScreeningEvent.Rules(programs.size, results.shortlist.size))
    val summary = summarize(facts, now)
    var questions = 0
    var onDevice = 0
    var inCloud = 0
    var unknown = 0
    var rulesOnly = false
    var cancelled = false

    for (round in 0 until rounds) {
        if (rulesOnly || cancelled) break
        val batches = planJudging(results, programs, current, batchSize)
        if (batches.isEmpty()) break
        val total = batches.sumOf { it.questions.size }
        var done = 0
        for (batch in batches) {
            if (!currentCoroutineContext().isActive) { cancelled = true; break }
            val (reply, source) = judge.judge(summary, batch, mode)
            if (reply is JudgeReply.Error && source == null && done == 0 && questions == 0 && reply.error == JudgeError.SDK) {
                // No model here at all: rules-only screening. Unjudged questions stay "not yet checked".
                rulesOnly = true
                break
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
    onEvent(ScreeningEvent.Done(stats))
    return ScreeningOutput(results, current, stats)
}
