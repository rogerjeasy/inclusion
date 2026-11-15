// Door Check (mirror apps/web/src/application/patient/doorCheck.ts): "what would starting this
// treatment do to my trial options?" Only changes caused by deterministic rules are counted; a trial
// that becomes unknown because a cached AI verdict was dropped is not a door opening.
package app.inclusion.application

import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.DoorChange
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.engine.TreatmentPlan
import app.inclusion.domain.engine.doorCheck
import app.inclusion.records.DrugTable
import app.inclusion.records.primaryClass

data class DoorCheckItem(val nctId: String, val title: String, val spans: List<String>)

data class DoorCheckSummary(
    val label: String,
    val therapyClass: String,
    val closes: List<DoorCheckItem>,
    val opens: List<DoorCheckItem>,
    /** Possible match ↔ Needs a conversation. */
    val shifts: Int,
    /** How many trials were possible or needed a conversation before. */
    val before: Int,
)

sealed interface DoorCheckQuery {
    data class Drug(val text: String) : DoorCheckQuery
    data class TherapyClass(val therapyClass: String) : DoorCheckQuery
}

fun resolveTherapyClass(q: DoorCheckQuery, drugs: DrugTable): Pair<String, String>? = when (q) {
    is DoorCheckQuery.TherapyClass -> q.therapyClass to q.therapyClass
    is DoorCheckQuery.Drug -> drugs.find(q.text)?.let { it.name to it.primaryClass() }
}

fun runDoorCheck(
    input: ScreenInput,
    programs: List<CriteriaProgram>,
    q: DoorCheckQuery,
    drugs: DrugTable,
    currentOpen: Int,
    newMetastaticLine: Boolean = true,
): DoorCheckSummary? {
    val (label, therapyClass) = resolveTherapyClass(q, drugs) ?: return null
    val r = doorCheck(input, TreatmentPlan(therapyClass, newMetastaticLine))
    val byId = programs.associateBy { it.nctId }
    fun item(c: DoorChange): DoorCheckItem {
        val p = byId[c.nctId]
        return DoorCheckItem(c.nctId, p?.title ?: c.nctId, p?.hard.orEmpty().filter { it.id in c.criteria }.map { it.span })
    }
    fun deterministic(c: DoorChange): Boolean {
        val hard = byId[c.nctId]?.hard.orEmpty().map { it.id }.toSet()
        return c.criteria.isNotEmpty() && c.criteria.all { it in hard }
    }
    return DoorCheckSummary(
        label = label,
        therapyClass = therapyClass,
        closes = r.closes.filter(::deterministic).map(::item),
        opens = r.opens.filter(::deterministic).map(::item),
        shifts = r.shifts.size,
        before = currentOpen,
    )
}
