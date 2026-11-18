// Freshness labels (REC-11) and the Contradiction Detector's defaults (REC-10). Pure views over the
// fact store; the engine already treats a stale value as unknown, these only explain it.
package app.inclusion.application

import app.inclusion.domain.engine.factDef
import app.inclusion.records.Candidate
import app.inclusion.records.DocumentKind
import app.inclusion.records.ForgedFact
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** How old a measured value is, in whole months, and whether rules with an age limit can use it. */
data class FactAge(val months: Long, val tooOld: Boolean)

fun factAge(f: ForgedFact, today: String): FactAge? {
    val maxAge = factDef(f.id)?.maxAgeMonths ?: return null
    val at = (f.candidate.observedAt ?: f.source.date)?.let { runCatching { LocalDate.parse(it.take(10)) }.getOrNull() } ?: return null
    val now = runCatching { LocalDate.parse(today) }.getOrNull() ?: return null
    val months = ChronoUnit.MONTHS.between(at, now).coerceAtLeast(0)
    return FactAge(months, at.plusMonths(maxAge.toLong()).isBefore(now))
}

/** Every value records hold for a disagreeing fact, newest first (the forge's own order). */
fun conflictValues(f: ForgedFact): List<Candidate> = listOf(f.candidate) + f.conflicts

/** The default the forge uses is the newest; for tumor markers that is the most recent biopsy. */
fun isLatestBiopsy(f: ForgedFact, c: Candidate): Boolean =
    c === f.candidate && f.conflicts.isNotEmpty() && c.source.document == DocumentKind.PATHOLOGY_REPORT

/** Facts whose records disagree: each becomes a question for the care team (REC-10). */
fun conflictedFacts(store: Map<String, ForgedFact>): List<String> =
    store.values.filter { it.conflicts.isNotEmpty() }.sortedBy { factDef(it.id)?.n ?: 0 }.map { it.id }
