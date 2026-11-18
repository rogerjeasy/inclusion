// Incremental re-screening (MAT-11): new records, an edited fact, a new verdict or a new bundle
// re-checks only the trials it can affect. A trial's outcome depends only on its own program, the
// facts its rules read (plus the cancer type, for scope), the verdicts of its own questions, the
// location profile and the date; each cached outcome is kept with exactly those inputs and reused
// while they are unchanged. Ranking and the shortlist are always rebuilt from all outcomes, so the
// result is identical to a full screen() (IncrementalTest proves it).
package app.inclusion.domain.engine

/** Every fact a trial can read. */
fun factsRead(trial: CriteriaProgram): Set<String> {
    val out = LinkedHashSet<String>()
    out += "primary_cancer"
    fun walk(p: Predicate) {
        p.fact?.let(out::add)
        p.args?.forEach(::walk)
    }
    trial.hard.forEach { walk(it.predicate) }
    trial.soft.forEach { out.addAll(it.facts) }
    return out
}

class IncrementalScreen {
    private class Entry(
        val program: CriteriaProgram,
        val facts: Map<String, FactInput?>,
        val verdicts: Map<String, Verdict?>,
        val outcome: TrialOutcome,
    )

    private val cache = HashMap<String, Entry>()
    private var profile: LocationProfile? = null
    private var now: String? = null
    private val reads = java.util.IdentityHashMap<CriteriaProgram, Set<String>>()

    /** How many trials the last call evaluated (the rest were reused). */
    var lastEvaluated: Int = 0
        private set

    @Synchronized
    fun clear() {
        cache.clear()
        reads.clear()
        now = null
    }

    @Synchronized
    fun screen(input: ScreenInput): ScreeningResults {
        val day = requireDate(input.now)
        val where = validProfile(input.profile)
        // The location or the date changes every trial's reach or windows: start over.
        if (input.now != now || where != profile) {
            cache.clear()
            now = input.now
            profile = where
        }
        var evaluated = 0
        val seen = HashSet<String>()
        val results = screenEach(input) { trial ->
            seen += trial.nctId
            val ids = reads.getOrPut(trial) { factsRead(trial) }
            val facts = ids.associateWith { input.facts[it] }
            val verdicts = trial.soft.associate { it.qhash to input.verdicts[it.qhash] }
            val hit = cache[trial.nctId]
            if (hit != null && hit.program == trial && hit.facts == facts && hit.verdicts == verdicts) {
                hit.outcome
            } else {
                evaluated++
                val outcome = exclusionOf(trial, input.facts, where, day)?.let { TrialOutcome.Excluded(it) }
                    ?: TrialOutcome.Evaluated(screenTrial(trial, input.facts, input.verdicts, where, day))
                cache[trial.nctId] = Entry(trial, facts, verdicts, outcome)
                outcome
            }
        }
        // Trials that left the bundle leave the cache too.
        cache.keys.retainAll(seen)
        if (reads.size > 4 * (seen.size + 16)) reads.clear()
        lastEvaluated = evaluated
        return results
    }
}
