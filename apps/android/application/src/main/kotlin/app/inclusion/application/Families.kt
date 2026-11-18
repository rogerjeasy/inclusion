// Trial families (TRI-08, contract C3) and the criterion explainer (TRI-05). Both are pure views
// over results the device already computed.
package app.inclusion.application

import app.inclusion.domain.engine.CriterionKind
import app.inclusion.domain.engine.CriterionResult
import app.inclusion.domain.engine.Outcome
import app.inclusion.domain.engine.TrialFamily

/** A row in a results or browse list: one trial, or one family of near-duplicates. */
sealed interface FamilyRow<out T> {
    data class Single<T>(val item: T) : FamilyRow<T>
    data class Family<T>(val family: TrialFamily, val members: List<T>) : FamilyRow<T>
}

/**
 * Collapses family members into one row, placed where the family's first member is, so the
 * ranking order is kept. A family with only one member in the list stays a single row.
 */
fun <T> collapseFamilies(items: List<T>, familyOf: (T) -> TrialFamily?): List<FamilyRow<T>> {
    val groups = items.groupBy { familyOf(it)?.id }
    val emitted = HashSet<String>()
    val out = ArrayList<FamilyRow<T>>()
    for (item in items) {
        val f = familyOf(item)
        val members = f?.let { groups[it.id] }.orEmpty()
        if (f == null || members.size < 2) out += FamilyRow.Single(item)
        else if (emitted.add(f.id)) out += FamilyRow.Family(f, members)
    }
    return out
}

/**
 * Amendment Watch (TRI-06): saved or possible studies that changed their criteria in the latest
 * trial list (their program carries a diff), once the device has screened an earlier list.
 */
fun amendedTrials(state: PatientState, programs: Map<String, app.inclusion.domain.engine.CriteriaProgram>, groups: Map<String, app.inclusion.domain.engine.Group>): List<String> {
    val before = state.previousGroups ?: return emptyList()
    return programs.values.filter { p ->
        p.diff != null && (p.nctId in state.saved || groups[p.nctId] == app.inclusion.domain.engine.Group.POSSIBLE_MATCH || before[p.nctId] == app.inclusion.domain.engine.Group.POSSIBLE_MATCH)
    }.map { it.nctId }.sorted()
}

/** The plain explanation of one criterion: what the rule does and why the verdict is what it is. */
data class CriterionExplanation(val kind: CriterionKind, val outcome: Outcome, val facts: List<String>, val reasons: List<String>)

fun explainCriterion(c: CriterionResult): CriterionExplanation =
    CriterionExplanation(c.kind, c.outcome, c.facts, c.unknownReasons.map { it.name })
