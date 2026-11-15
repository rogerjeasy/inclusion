// Treatment Line Reconstructor (mirror apps/web/src/records/lines.ts): medication records →
// regimens → lines of therapy in the metastatic setting. Drugs started close together form one
// regimen; a regimen that starts after the cancer became metastatic counts as a line.
package app.inclusion.records

import java.time.LocalDate

data class MedicationCourse(
    val drug: DrugEntry,
    /** As written in the record. */
    val label: String,
    val start: String,
    val end: String? = null,
    val active: Boolean = false,
    val ref: String? = null,
)

enum class Setting { METASTATIC, EARLY, UNCERTAIN }

data class Regimen(
    val id: String,
    val start: String,
    /** Null while ongoing. */
    val end: String?,
    val courses: List<MedicationCourse>,
    val classes: List<String>,
    val setting: Setting,
    /** It starts while the previous regimen was still running: may be a switch or an add-on. */
    val uncertain: Boolean,
)

data class Timeline(
    val regimens: List<Regimen>,
    /** Lines in the metastatic setting, or null when any regimen's setting is uncertain. */
    val metastaticLines: Int?,
)

/** Drugs that start within this many days of a regimen's first drug join it. */
const val REGIMEN_WINDOW_DAYS = 21

internal fun day(iso: String): Long = LocalDate.parse(iso.take(10)).toEpochDay()

private fun settingOf(start: String, metastaticSince: String?): Setting =
    if (metastaticSince == null) Setting.UNCERTAIN else if (day(start) >= day(metastaticSince)) Setting.METASTATIC else Setting.EARLY

private fun latestEnd(courses: List<MedicationCourse>): String? =
    if (courses.any { it.active || it.end == null }) null else courses.mapNotNull { it.end }.sorted().lastOrNull()

private fun build(id: String, courses: List<MedicationCourse>, setting: Setting, uncertain: Boolean) = Regimen(
    id = id,
    start = courses.map { it.start }.sorted().first(),
    end = latestEnd(courses),
    courses = courses,
    classes = courses.flatMap { it.drug.classes }.distinct(),
    setting = setting,
    uncertain = uncertain,
)

fun countLines(regimens: List<Regimen>): Int? =
    if (regimens.any { it.setting == Setting.UNCERTAIN }) null else regimens.count { it.setting == Setting.METASTATIC }

private fun timeline(regimens: List<Regimen>) = Timeline(regimens, countLines(regimens))

/** Groups medication courses into regimens and places each in the early or metastatic setting. */
fun reconstruct(courses: List<MedicationCourse>, metastaticSince: String? = null): Timeline {
    val sorted = courses.sortedWith(compareBy<MedicationCourse> { it.start }.thenBy { it.label })
    val groups = ArrayList<MutableList<MedicationCourse>>()
    for (c in sorted) {
        val current = groups.lastOrNull()
        val first = current?.firstOrNull()
        if (current != null && first != null && day(c.start) - day(first.start) <= REGIMEN_WINDOW_DAYS) current += c
        else groups += mutableListOf(c)
    }
    val regimens = ArrayList<Regimen>()
    groups.forEachIndexed { i, g ->
        val prev = regimens.lastOrNull()
        val start = g.map { it.start }.sorted().first()
        val overlaps = prev != null && (prev.end == null || day(prev.end) > day(start))
        regimens += build("r${i + 1}", g, settingOf(start, metastaticSince), overlaps)
    }
    return timeline(regimens)
}

/** The patient merges a regimen with the next one (they were one line). */
fun mergeWithNext(t: Timeline, index: Int): Timeline {
    val a = t.regimens.getOrNull(index) ?: return t
    val b = t.regimens.getOrNull(index + 1) ?: return t
    val merged = build(a.id, a.courses + b.courses, a.setting, a.uncertain)
    return timeline(t.regimens.take(index) + merged + t.regimens.drop(index + 2))
}

/** The patient splits one drug off into its own regimen right after this one. */
fun splitCourse(t: Timeline, index: Int, courseIndex: Int): Timeline {
    val r = t.regimens.getOrNull(index) ?: return t
    val c = r.courses.getOrNull(courseIndex) ?: return t
    if (r.courses.size < 2) return t
    val left = build(r.id, r.courses.filterIndexed { i, _ -> i != courseIndex }, r.setting, r.uncertain)
    val right = build("${r.id}s$courseIndex", listOf(c), r.setting, false)
    val pair = if (left.start <= right.start) listOf(left, right) else listOf(right, left)
    return timeline(t.regimens.take(index) + pair + t.regimens.drop(index + 1))
}

/** The patient says whether a regimen was given for metastatic disease. */
fun setSetting(t: Timeline, index: Int, setting: Setting): Timeline {
    val r = t.regimens.getOrNull(index) ?: return t
    return timeline(t.regimens.toMutableList().also { it[index] = r.copy(setting = setting, uncertain = false) })
}

/** Facts from a confirmed timeline. The count is only proposed when no regimen is uncertain. */
fun timelineCandidates(t: Timeline, at: String): List<Candidate> {
    fun describe(r: Regimen) = "${r.courses.joinToString(" + ") { it.label }} (${r.start}${r.end?.let { " to $it" } ?: ""})"
    val source = FactSource(DocumentKind.TREATMENT_TIMELINE, date = at, quote = t.regimens.joinToString("; ", transform = ::describe))
    val all = t.regimens.flatMap { it.courses }
    if (all.isEmpty()) return emptyList()
    fun lastOf(cs: List<MedicationCourse>): String? = cs.map { if (it.active) at else (it.end ?: it.start) }.sorted().lastOrNull()
    val out = ArrayList<Candidate>()
    t.metastaticLines?.let { out += Candidate("prior_lines_metastatic", V.num(it), FactMethod.DETERMINISTIC, source) }
    out += Candidate("prior_therapy_classes", V.set(all.flatMap { it.drug.classes }.distinct()), FactMethod.DETERMINISTIC, source)
    lastOf(all)?.let { out += Candidate("last_systemic_therapy_date", V.text(it), FactMethod.DETERMINISTIC, source) }
    lastOf(all.filter { it.drug.isChemotherapy() })?.let { out += Candidate("last_chemotherapy_date", V.text(it), FactMethod.DETERMINISTIC, source) }
    return out
}
