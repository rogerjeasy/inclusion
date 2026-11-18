// The matching engine (architecture §9): screen(facts, trials, profile, verdicts, now).
// Pure: no I/O, no model, no clock of its own. The same function powers the results, Door
// Check, the Eligibility Calendar, One Fact Away and near misses. See screen.ts.
package app.inclusion.domain.engine

import kotlin.math.abs

class EngineInputError(message: String) : IllegalArgumentException(message)

fun requireDate(now: String?): CivilDate =
    parseIsoDate(now) ?: throw EngineInputError("now must be an ISO date (YYYY-MM-DD)")

internal fun validProfile(p: LocationProfile?): LocationProfile? {
    if (p == null) return null
    val ok =
        p.lat.isFinite() && p.lon.isFinite() && abs(p.lat) <= 90 && abs(p.lon) <= 180 &&
            p.radiusKm.isFinite() && p.radiusKm >= 0
    if (!ok) throw EngineInputError("profile must have valid coordinates and a radius")
    return p
}

/** Evaluates one trial in full, including its reach. Exposed for the simulators. */
fun screenTrial(
    trial: CriteriaProgram,
    facts: Facts,
    verdicts: Verdicts,
    profile: LocationProfile?,
    now: CivilDate,
    override: SoftOverride? = null,
): TrialResult {
    val r = reach(trial, profile)
    val e = evaluateTrial(trial, facts, verdicts, now, override)
    return TrialResult(
        nctId = trial.nctId,
        group = e.group,
        criteria = e.criteria,
        reasons = e.reasons,
        openKey = e.openKey,
        openOther = e.openOther,
        distanceKm = r.distanceKm,
        sitesInRadius = r.sitesInRadius,
        nearestSite = r.nearestSite,
        notYetChecked = e.notYetChecked,
    )
}

/** Location, recruiting and cancer-type filter (§9.3 step 1). Null means the trial is kept. */
fun exclusionOf(trial: CriteriaProgram, facts: Facts, profile: LocationProfile?, now: CivilDate): ExcludedTrial? {
    val cancer = resolveFact(facts, "primary_cancer", now)
    if (cancer is Resolved.ScalarValue && (cancer.value as? RawValue.Text)?.value !in trial.scope) {
        return ExcludedTrial(trial.nctId, ExclusionReason.OUT_OF_SCOPE)
    }
    val r = reach(trial, profile)
    if (!r.recruiting) return ExcludedTrial(trial.nctId, ExclusionReason.NO_RECRUITING_SITE)
    if (r.sitesInRadius == 0) return ExcludedTrial(trial.nctId, ExclusionReason.OUT_OF_AREA)
    return null
}

fun resolveConfig(config: EngineConfig): EngineConfig =
    if (config.shortlistSize >= 0) config else EngineConfig(DEFAULT_SHORTLIST_SIZE)

/** Screens the patient against every trial: filter, evaluate, classify, rank, shortlist. */
fun screen(input: ScreenInput, override: SoftOverride? = null): ScreeningResults {
    val now = requireDate(input.now)
    val profile = validProfile(input.profile)
    return screenEach(input) { trial ->
        exclusionOf(trial, input.facts, profile, now)?.let { TrialOutcome.Excluded(it) }
            ?: TrialOutcome.Evaluated(screenTrial(trial, input.facts, input.verdicts, profile, now, override))
    }
}

/** One trial's part of a screening: removed before evaluation, or evaluated. */
sealed interface TrialOutcome {
    data class Excluded(val trial: ExcludedTrial) : TrialOutcome
    data class Evaluated(val result: TrialResult) : TrialOutcome
}

/**
 * Runs [outcome] for each distinct trial in input order (a bundle never holds duplicates; the
 * first copy is kept), then ranks and shortlists. Shared by [screen] and [IncrementalScreen], so
 * both assemble results the same way.
 */
internal fun screenEach(input: ScreenInput, outcome: (CriteriaProgram) -> TrialOutcome): ScreeningResults {
    validProfile(input.profile)
    val config = resolveConfig(input.config)
    val programs = LinkedHashMap<String, CriteriaProgram>()
    val excluded = ArrayList<ExcludedTrial>()
    val evaluated = ArrayList<TrialResult>()

    for (trial in input.trials) {
        if (trial.nctId in programs) continue
        programs[trial.nctId] = trial
        when (val o = outcome(trial)) {
            is TrialOutcome.Excluded -> excluded += o.trial
            is TrialOutcome.Evaluated -> evaluated += o.result
        }
    }

    val candidates =
        evaluated.filter { it.group != Group.NOT_A_MATCH }.sortedWith { a, b -> compareRanked(a, b, programs) }
    val notAMatch =
        evaluated.filter { it.group == Group.NOT_A_MATCH }.sortedWith { a, b -> compareText(a.nctId, b.nctId) }

    return ScreeningResults(
        trials = candidates + notAMatch,
        ranking = candidates.map { it.nctId },
        excluded = excluded.sortedWith { a, b -> compareText(a.nctId, b.nctId) },
        shortlist = candidates.filter { it.notYetChecked }.take(config.shortlistSize).map { it.nctId },
    )
}
