// Transparent ranking (architecture §9.4, MAT-10): a published, deterministic sort key.
// Sponsors and funding are not in the input type, so they cannot affect the order (I8).
// See rank.ts.
package app.inclusion.domain.engine

private fun groupRank(g: Group): Int =
    when (g) {
        Group.POSSIBLE_MATCH -> 0
        Group.NEEDS_CONVERSATION -> 1
        Group.NOT_A_MATCH -> 2
    }

/** Phase 3 → 2 → 1/2 → 1, then early phase 1, phase 4 and not applicable. */
fun phaseRank(phases: List<Phase>): Int =
    when {
        Phase.PHASE3 in phases -> 0
        Phase.PHASE2 in phases -> if (Phase.PHASE1 in phases) 2 else 1
        Phase.PHASE1 in phases -> 3
        Phase.EARLY_PHASE1 in phases -> 4
        Phase.PHASE4 in phases -> 5
        else -> 6
    }

private val YEAR_MONTH = Regex("[0-9]{4}-[0-9]{2}")
private val YEAR_MONTH_DAY = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")

/** YYYY-MM or YYYY-MM-DD, normalized to YYYY-MM-DD so it sorts as text; null if absent. */
private fun startKey(start: String?): String? =
    when {
        start == null -> null
        YEAR_MONTH.matches(start) -> "$start-01"
        YEAR_MONTH_DAY.matches(start) -> start
        else -> null
    }

fun compareRanked(a: TrialResult, b: TrialResult, programs: Map<String, CriteriaProgram>): Int {
    val pa = programs[a.nctId]
    val pb = programs[b.nctId]
    val byGroup = groupRank(a.group) - groupRank(b.group)
    if (byGroup != 0) return byGroup
    val byOpen = a.openKey.size - b.openKey.size
    if (byOpen != 0) return byOpen
    val da = a.distanceKm
    val db = b.distanceKm
    if (da != db) {
        if (da == null) return 1
        if (db == null) return -1
        val byDistance = signOf(da - db)
        if (byDistance != 0) return byDistance
    }
    val byPhase = phaseRank(pa?.phase.orEmpty()) - phaseRank(pb?.phase.orEmpty())
    if (byPhase != 0) return byPhase
    val bySites = b.sitesInRadius - a.sitesInRadius
    if (bySites != 0) return bySites
    val sa = startKey(pa?.startDate)
    val sb = startKey(pb?.startDate)
    if (sa != sb) {
        if (sa == null) return 1
        if (sb == null) return -1
        return compareText(sb, sa)
    }
    return compareText(a.nctId, b.nctId)
}

/** Trials by NCT ID, keeping the first copy of a duplicate (as [screen] does). */
fun indexTrials(trials: List<CriteriaProgram>): Map<String, CriteriaProgram> {
    val byId = LinkedHashMap<String, CriteriaProgram>()
    for (t in trials) byId.putIfAbsent(t.nctId, t)
    return byId
}
