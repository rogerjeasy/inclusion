package app.inclusion.application

import app.inclusion.domain.engine.BurdenItem
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.Phase
import app.inclusion.domain.engine.ProgramReview
import app.inclusion.domain.engine.Site
import app.inclusion.domain.engine.SiteStatus
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TrialToolsTest {
    private fun site(lat: Double, lon: Double, status: SiteStatus = SiteStatus.RECRUITING) =
        Site(facility = "F", city = "Columbus", country = "United States", lat = lat, lon = lon, status = status)

    private fun program(id: String, title: String, scope: List<String> = listOf("BREAST"), phase: List<Phase> = listOf(Phase.PHASE2), updated: String = "2026-10-01", burden: List<BurdenItem> = emptyList(), sites: List<Site> = listOf(site(40.0, -83.0))) =
        CriteriaProgram(nctId = id, compilerVersion = "t", sourceHash = "h", scope = scope, phase = phase, lastUpdated = updated, title = title, plainSummary = "s", sites = sites, hard = emptyList(), soft = emptyList(), burden = burden, review = ProgramReview("AUTO"))

    private val programs = listOf(
        program("NCT00000001", "Pill for HER2-low breast cancer", phase = listOf(Phase.PHASE1, Phase.PHASE2), updated = "2026-09-01", burden = listOf(BurdenItem("PLACEBO", "NO", "x"), BurdenItem("NEW_BIOPSY", "REQUIRED", "x"))),
        program("NCT00000002", "Lung cancer vaccine", scope = listOf("NSCLC"), phase = listOf(Phase.PHASE3), updated = "2026-11-01", burden = listOf(BurdenItem("NEW_BIOPSY", "NOT_REQUIRED", "x")), sites = listOf(site(42.34, -71.1), site(40.0, -83.0, SiteStatus.COMPLETED))),
        program("NCT00000003", "Early study", phase = listOf(Phase.EARLY_PHASE1), updated = "2025-01-01", sites = listOf(site(37.76, -122.46))),
    )
    private fun ids(xs: List<BrowseItem>) = xs.map { it.program.nctId }

    @Test
    fun browseFiltersAndSortsLikeTheWeb() {
        assertEquals(listOf("NCT00000002", "NCT00000001", "NCT00000003"), ids(browseTrials(programs, BrowseFilters(), null)))
        assertEquals(listOf("NCT00000002"), ids(browseTrials(programs, BrowseFilters(cancer = "NSCLC"), null)))
        assertEquals(listOf("NCT00000001", "NCT00000003"), ids(browseTrials(programs, BrowseFilters(phase = Phase.PHASE1), null)))
        assertEquals(listOf("NCT00000001"), ids(browseTrials(programs, BrowseFilters(query = "HÉR2 pill"), null)))
        assertEquals(listOf("NCT00000001"), ids(browseTrials(programs, BrowseFilters(noPlacebo = true), null)))
        assertEquals(listOf("NCT00000002"), ids(browseTrials(programs, BrowseFilters(noNewBiopsy = true), null)))
        val near = GeoPoint(40.0, -83.0)
        val byDistance = browseTrials(programs, BrowseFilters(sort = BrowseSort.DISTANCE), near)
        assertEquals(listOf("NCT00000001", "NCT00000002", "NCT00000003"), ids(byDistance))
        assertEquals(0, byDistance.first().nearestKm)
        assertEquals(setOf("NCT00000001", "NCT00000002"), ids(browseTrials(programs, BrowseFilters(withinKm = 1500), near)).toSet())
    }

    @Test
    fun compareLinesUpTrialsAndCapsTheChoice() {
        val known = programs.associateBy { it.nctId }
        assertEquals(listOf("NCT00000002", "NCT00000001"), pickCompare(listOf("NCT00000002", "X", "NCT00000002", "NCT00000001"), known))
        assertEquals(listOf("a", "b", "c"), toggleCompare(listOf("a", "b", "c"), "d"))
        assertEquals(listOf("b"), toggleCompare(listOf("a", "b"), "a"))
        val cols = compareColumns(listOf("NCT00000001", "NCT00000003"), known, null, null, LocalDate.parse("2026-11-15"))
        assertEquals(listOf(false, true), cols.map { it.stale })
        assertEquals("NO", cols[0].burden["PLACEBO"]?.value)
        assertTrue(cols.all { it.group == null && it.openFacts.isEmpty() })
    }
}
