// Screening orchestrator (mirror apps/web/src/application/patient/screening.ts) with the
// quota-aware scheduler of PLT-02. Rules first, over every trial; then the shortlist's soft
// questions go to the judge, at most judge_batch_size per call, built only from the de-identified
// summary. Every reply passes the fail-closed validator; verdicts are checkpointed after each
// batch (MAT-13), so a paused or killed app resumes where it left off. The scheduler warms the
// model up first, retries BUSY with capped exponential backoff and jitter, and pauses cleanly on
// a quota, battery or background stop instead of turning unanswered questions into Unknown.
// Before any of that, the soft questions rules can settle (ECOG, lab thresholds, age; the domain's
// Settle.kt) are answered without a model, and with the cloud backup on, what a device answered
// badly is asked once more in the cloud (hybrid retry).
package app.inclusion.application

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.EngineConfig
import app.inclusion.domain.engine.Facts
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeQuestion
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.domain.engine.LocationProfile
import app.inclusion.domain.engine.MAX_BATCH_SIZE
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.engine.ScreeningResults
import app.inclusion.domain.engine.ValidatedVerdict
import app.inclusion.domain.engine.ValidationReason
import app.inclusion.domain.engine.Verdict
import app.inclusion.domain.engine.Verdicts
import app.inclusion.domain.engine.applyAudit
import app.inclusion.domain.engine.auditTargets
import app.inclusion.domain.engine.mergeVerdicts
import app.inclusion.domain.engine.planJudging
import app.inclusion.domain.engine.readAuditReply
import app.inclusion.domain.engine.screen
import app.inclusion.domain.engine.settleQuestions
import app.inclusion.domain.engine.summarize
import app.inclusion.domain.engine.validateJudgeReply
import app.inclusion.domain.hearth.JudgeRung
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
    /** Soft questions answered by rules before any model call (never sent to a judge). */
    val settledByRules: Int = 0,
    /** Of judgedInCloud: questions a device answered badly, asked again in the cloud. */
    val retriedInCloud: Int = 0,
    /** Hearth: questions answered on a trusted family device (end to end encrypted). */
    val judgedOnFamily: Int = 0,
    /** On-device audit: definite device answers asked again on the device. */
    val audited: Int = 0,
    /** Of audited: answers the audit did not confirm, turned into Unknown (or retried in the cloud). */
    val auditDropped: Int = 0,
)

/**
 * Hybrid retry: with the cloud backup on, a question a device answered badly goes to the cloud.
 * Badly means the fail-closed validator rejected the answer (or it is missing), or the model said
 * Unknown although every fact the question needs is known (the cloud model may still settle it).
 */
fun needsCloudRetry(v: ValidatedVerdict?, q: JudgeQuestion, summary: DeidentifiedSummary): Boolean {
    if (v == null) return true
    if (v.reason == ValidationReason.ACCEPTED) return false
    if (v.reason != ValidationReason.MODEL_UNKNOWN) return true
    if (q.facts.isEmpty()) return false
    val known = summary.lines.filter { !it.unknown }.map { it.factId }.toSet()
    return q.facts.all { it in known }
}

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

data class ScreeningOutput(
    val results: ScreeningResults,
    val verdicts: Verdicts,
    val stats: ScreeningStats,
    val paused: PauseReason? = null,
    /** Where each verdict this run added came from. */
    val sources: VerdictSources = emptyMap(),
    /** The qhashes this screening settled by rules, sorted (their verdicts are in [verdicts]). */
    val settledByRules: List<String> = emptyList(),
)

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
    // Rules first: settled questions never reach a model. A rule's answer replaces only a cached
    // Unknown (a model that couldn't tell), never a cached Applies or Does not apply.
    val settled = settleQuestions(programs, facts, verdicts, now)
    val settledByRules = settled.keys.sorted()
    var current = verdicts + settled
    var results = run(current)
    onEvent(ScreeningEvent.Rules(programs.size, results.shortlist.size))
    val summary = summarize(facts, now)
    var questions = 0
    var onDevice = 0
    var inCloud = 0
    var unknown = 0
    var onFamily = 0
    var retried = 0
    var audited = 0
    var auditDropped = 0
    var rulesOnly = false
    val sources = LinkedHashMap<String, VerdictSource>()
    for (q in settledByRules) sources[q] = VerdictSource.RULES
    fun record(validated: List<ValidatedVerdict>, from: VerdictSource) {
        for (v in validated) if (v.cacheable) sources[v.qhash] = from
    }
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
            var validated = validateJudgeReply(reply, batch, summary)
            val viaFamily = result.rung == JudgeRung.FAMILY_DEVICE
            // On-device audit: every definite answer a device gave is asked again, one at a time,
            // with the stricter audit prompt; it stays only if both readings agree (fail closed).
            // This device asks its own model. A family device that ran the audit sent its readings
            // with its answers (a definite answer it sent none for becomes Unknown). The cloud's
            // answers are not audited.
            val familyAudits = if (viaFamily && reply !is JudgeReply.Error) result.audits else null
            if (familyAudits != null || (source == InferenceSource.ON_DEVICE && !viaFamily)) {
                val targets = auditTargets(validated, batch).map { it.qhash }.toSet()
                val checked = HashMap<String, ValidatedVerdict>()
                for (q in batch.questions) {
                    if (q.qhash !in targets || !currentCoroutineContext().isActive) continue
                    val reading = if (familyAudits != null) familyAudits[q.qhash]?.let(::readAuditReply)
                    else {
                        val a = judge.audit(summary, q) ?: break // this port has no audit
                        if (a.source == InferenceSource.ON_DEVICE) readAuditReply(a.reply) else null
                    }
                    val first = validated.firstOrNull { it.qhash == q.qhash } ?: continue
                    val second = applyAudit(first, reading)
                    audited++
                    if (second !== first) auditDropped++
                    checked[q.qhash] = second
                }
                validated = validated.map { checked[it.qhash] ?: it }
            }
            current = mergeVerdicts(current, validated)
            questions += batch.questions.size
            done += batch.questions.size
            if (viaFamily && reply !is JudgeReply.Error) onFamily += batch.questions.size
            else if (source == InferenceSource.ON_DEVICE) onDevice += batch.questions.size
            if (source == InferenceSource.IN_CLOUD) inCloud += batch.questions.size
            if (source != null) {
                record(validated, if (viaFamily) VerdictSource.FAMILY_DEVICE else if (source == InferenceSource.IN_CLOUD) VerdictSource.IN_CLOUD else VerdictSource.ON_DEVICE)
            }
            // Hybrid: what a device answered badly goes to the cloud, when the patient allowed it.
            if (mode == PrivacyMode.CLOUD_BACKUP && (source == InferenceSource.ON_DEVICE || viaFamily)) {
                val byHash = validated.associateBy { it.qhash }
                val again = batch.questions.filter { needsCloudRetry(byHash[it.qhash], it, summary) }
                if (again.isNotEmpty() && currentCoroutineContext().isActive) {
                    val sub = JudgeBatch(again.mapIndexed { i, q -> q.copy(label = "q${i + 1}") })
                    val t0 = clockMs()
                    val r2 = judge.judgeInCloud(summary, sub, mode)
                    onCall(r2, clockMs() - t0)
                    if (r2.source == InferenceSource.IN_CLOUD) {
                        val v2 = validateJudgeReply(r2.reply, sub, summary)
                        current = mergeVerdicts(current, v2)
                        record(v2, VerdictSource.IN_CLOUD)
                        inCloud += sub.questions.size
                        retried += sub.questions.size
                        val fixed = v2.filter { it.cacheable }.associateBy { it.qhash }
                        validated = validated.map { fixed[it.qhash] ?: it }
                    }
                }
            }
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
        settledByRules = settledByRules.size,
        retriedInCloud = retried,
        judgedOnFamily = onFamily,
        audited = audited,
        auditDropped = auditDropped,
    )
    if (paused == null) onEvent(ScreeningEvent.Done(stats))
    return ScreeningOutput(results, current, stats, paused, sources, settledByRules)
}
