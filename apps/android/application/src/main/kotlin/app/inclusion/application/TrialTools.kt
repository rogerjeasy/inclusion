// Planning tools over the public trial list, deterministic and on the device. Ports of the web's
// application/patient/compare.ts (MAT-12) and application/trials/browse.ts (TRI-09); keep them in step.
package app.inclusion.application

import app.inclusion.domain.engine.BurdenItem
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.Outcome
import app.inclusion.domain.engine.Phase
import app.inclusion.domain.engine.ScreeningResults
import app.inclusion.domain.engine.SiteStatus
import app.inclusion.domain.engine.TrialResult
import app.inclusion.domain.engine.haversineKm
import java.text.Normalizer
import java.time.LocalDate
import kotlin.math.roundToInt

// ---------- Compare (MAT-12) ----------

const val MAX_COMPARE = 3

data class GeoPoint(val lat: Double, val lon: Double)

data class CompareColumn(
    val nctId: String,
    val title: String,
    val phase: List<Phase>,
    /** null before the patient has screened. */
    val group: Group?,
    val nearestKm: Int?,
    val recruitingSites: Int,
    val burden: Map<String, BurdenItem>,
    val pass: Int,
    val fail: Int,
    val open: Int,
    /** Facts that would settle this trial's open criteria, most-cited first. */
    val openFacts: List<String>,
    val lastUpdated: String?,
    /** Not updated for over a year (TRI-07). */
    val stale: Boolean,
)

fun pickCompare(ids: List<String>, known: Map<String, CriteriaProgram>): List<String> =
    ids.filter { it in known }.distinct().take(MAX_COMPARE)

fun toggleCompare(ids: List<String>, nctId: String): List<String> = when {
    nctId in ids -> ids - nctId
    ids.size >= MAX_COMPARE -> ids
    else -> ids + nctId
}

/** Saved trials first, then the ranked open results, without duplicates. */
fun compareCandidates(saved: List<String>, results: ScreeningResults?, known: Map<String, CriteriaProgram>): List<String> =
    (saved + (results?.ranking ?: emptyList())).filter { it in known }.distinct()

private fun nearestRecruitingKm(p: CriteriaProgram, at: GeoPoint?): Double? =
    if (at == null) null
    else p.sites.filter { it.status == SiteStatus.RECRUITING }.minOfOrNull { haversineKm(at.lat, at.lon, it.lat, it.lon) }

private fun openFactsOf(r: TrialResult?): List<String> {
    if (r == null) return emptyList()
    val count = linkedMapOf<String, Int>()
    for (c in r.criteria) if (c.outcome == Outcome.OPEN) for (f in c.unknownFacts) count[f] = (count[f] ?: 0) + 1
    return count.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).map { it.key }
}

private fun isStale(lastUpdated: String?, today: LocalDate): Boolean =
    lastUpdated?.let { runCatching { LocalDate.parse(it.take(10)).plusDays(365).isBefore(today) }.getOrNull() } ?: false

fun compareColumns(
    ids: List<String>,
    programs: Map<String, CriteriaProgram>,
    results: ScreeningResults?,
    at: GeoPoint?,
    today: LocalDate,
): List<CompareColumn> {
    val byId = results?.trials?.associateBy { it.nctId } ?: emptyMap()
    return pickCompare(ids, programs).map { id ->
        val p = programs.getValue(id)
        val r = byId[id]
        val crit = r?.criteria ?: emptyList()
        CompareColumn(
            nctId = id,
            title = p.title,
            phase = p.phase,
            group = r?.group,
            nearestKm = nearestRecruitingKm(p, at)?.roundToInt(),
            recruitingSites = p.sites.count { it.status == SiteStatus.RECRUITING },
            burden = p.burden.associateBy { it.item },
            pass = crit.count { it.outcome == Outcome.PASS },
            fail = crit.count { it.outcome == Outcome.FAIL },
            open = crit.count { it.outcome == Outcome.OPEN },
            openFacts = openFactsOf(r),
            lastUpdated = p.lastUpdated,
            stale = isStale(p.lastUpdated, today),
        )
    }
}

// ---------- Browse without records (TRI-09) ----------

val BROWSE_CANCERS = listOf("BREAST", "NSCLC")
val BROWSE_PHASES = listOf(Phase.PHASE1, Phase.PHASE2, Phase.PHASE3)

enum class BrowseSort { UPDATED, DISTANCE, PHASE }

data class BrowseFilters(
    val query: String = "",
    val cancer: String? = null,
    val phase: Phase? = null,
    val withinKm: Int? = null,
    val noPlacebo: Boolean = false,
    val noNewBiopsy: Boolean = false,
    val sort: BrowseSort = BrowseSort.UPDATED,
)

data class BrowseItem(val program: CriteriaProgram, val nearestKm: Int?, val recruitingSites: Int)

private fun fold(s: String): String =
    Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()

private fun hasPhase(phases: List<Phase>, wanted: Phase): Boolean =
    phases.any { it == wanted || (wanted == Phase.PHASE1 && it == Phase.EARLY_PHASE1) }

private val PHASE_ORDER = mapOf(Phase.NA to 0, Phase.EARLY_PHASE1 to 1, Phase.PHASE1 to 2, Phase.PHASE2 to 3, Phase.PHASE3 to 4, Phase.PHASE4 to 5)

fun browseTrials(programs: List<CriteriaProgram>, f: BrowseFilters, near: GeoPoint?): List<BrowseItem> {
    val words = fold(f.query).split(Regex("\\s+")).filter { it.isNotEmpty() }
    val out = programs.mapNotNull { p ->
        if (f.cancer != null && f.cancer !in p.scope) return@mapNotNull null
        if (f.phase != null && !hasPhase(p.phase, f.phase)) return@mapNotNull null
        if (words.isNotEmpty()) {
            val hay = fold((listOf(p.nctId, p.title, p.plainSummary) + p.sites.flatMap { listOf(it.city, it.state ?: "") }).joinToString(" "))
            if (!words.all { it in hay }) return@mapNotNull null
        }
        val burden = p.burden.associate { it.item to it.value }
        if (f.noPlacebo && burden["PLACEBO"] != "NO") return@mapNotNull null
        if (f.noNewBiopsy && burden["NEW_BIOPSY"] !in setOf("NOT_REQUIRED", "OPTIONAL")) return@mapNotNull null
        val km = nearestRecruitingKm(p, near)
        if (f.withinKm != null && near != null && (km == null || km > f.withinKm)) return@mapNotNull null
        BrowseItem(p, km?.roundToInt(), p.sites.count { it.status == SiteStatus.RECRUITING })
    }
    val updated = compareByDescending<BrowseItem> { it.program.lastUpdated ?: "" }.thenBy { it.program.nctId }
    val cmp = when {
        f.sort == BrowseSort.DISTANCE && near != null -> compareBy<BrowseItem, Int?>(nullsLast()) { it.nearestKm }.then(updated)
        f.sort == BrowseSort.PHASE -> compareByDescending<BrowseItem> { it.program.phase.maxOfOrNull { p -> PHASE_ORDER.getValue(p) } ?: 0 }.then(updated)
        else -> updated
    }
    return out.sortedWith(cmp)
}
