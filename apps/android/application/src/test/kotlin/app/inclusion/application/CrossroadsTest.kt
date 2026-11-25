package app.inclusion.application

import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.CrossroadsPathKind
import app.inclusion.domain.engine.Decode
import app.inclusion.domain.engine.LocationProfile
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.engine.crossroads
import app.inclusion.domain.engine.eligibilityCalendar
import app.inclusion.domain.engine.screen
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CrossroadsTest {
    private val trials: List<CriteriaProgram> = listOf("401", "402", "403", "404", "405").map {
        Decode.program(Json.parseToJsonElement(Files.text("fixtures/NCT99000$it.json")).jsonObject)
    }
    private val input = ScreenInput(
        facts = Decode.facts(Json.parseToJsonElement(Files.text("fixtures/personas/rosa.json")).jsonObject.getValue("facts").jsonObject),
        trials = trials,
        profile = LocationProfile(39.96, -83.0, 160.0),
        verdicts = emptyMap(),
        now = "2026-11-20",
    )
    private val specs = listOf(
        PathSpec(CrossroadsPathKind.THERAPY, "ADC_TOPO1", label = "Sacituzumab govitecan"),
        PathSpec(CrossroadsPathKind.TRIAL, nctId = "NCT99000401"),
        PathSpec(CrossroadsPathKind.TRIAL_ON_DATE, nctId = "NCT99000405"),
        PathSpec(CrossroadsPathKind.WATCH),
    )
    private val table = buildTable(crossroads(input, toEnginePaths(specs), 6.0), specs, trials.associateBy { it.nctId })

    @Test
    fun defaultsNeverPickATherapyOutsideADemoStory() {
        val results = screen(input)
        val paths = defaultPaths(results, eligibilityCalendar(input, results), null)
        assertEquals(listOf(CrossroadsPathKind.THERAPY, CrossroadsPathKind.TRIAL, CrossroadsPathKind.TRIAL_ON_DATE, CrossroadsPathKind.WATCH), paths.map { it.kind })
        assertNull(paths[0].therapyClass)
        assertFalse(canCompare(paths))
    }

    @Test
    fun aDemoOpensOnItsStorysTwoStandardOptions() {
        val results = screen(input)
        val paths = defaultPaths(results, eligibilityCalendar(input, results), DEMO_THERAPY["mei"], DEMO_COMPARATOR["mei"])
        assertEquals(listOf(CrossroadsPathKind.THERAPY, CrossroadsPathKind.THERAPY, CrossroadsPathKind.TRIAL, CrossroadsPathKind.WATCH), paths.map { it.kind })
        assertEquals(listOf("ADC_TOPO1", "ADC_OTHER", null, null), paths.map { it.therapyClass })
        assertTrue(canCompare(paths))
        val closed = crossroads(input, toEnginePaths(paths), 6.0).paths.map { it.closed.size }
        assertTrue(closed[0] > closed[1])
        assertEquals(0, closed[3])
        // No comparator without the story's therapy, and only for a story that has one.
        assertEquals(1, defaultPaths(results, emptyList(), null, DEMO_COMPARATOR["rosa"]).count { it.kind == CrossroadsPathKind.THERAPY })
        assertTrue(DEMO_COMPARATOR.keys.all { it in DEMO_THERAPY })
    }

    @Test
    fun tableCellsMatchTheWeb() {
        assertEquals(Cell("A.closed", CellRow.CLOSED, "3"), table.columns[0].cells[CellRow.CLOSED])
        assertEquals("297", table.columns[1].cells[CellRow.TRAVEL]?.value)
        assertEquals(Cell("B.trip", CellRow.TRIP, "208"), table.columns[1].cells[CellRow.TRIP])
        assertNull(table.columns[0].cells[CellRow.TRIP]?.value)
        assertEquals("1.4", table.columns[1].cells[CellRow.VISITS]?.value)
        assertEquals("4", table.columns[3].cells[CellRow.AFTER]?.value)
    }

    @Test
    fun narrativeKeepsOnlyCitedSentences() {
        val reply = """{"sentences":[
            {"text":"Path A would close 3 of the 3 trials open today.","cites":["A.closed","A.open"]},
            {"text":"Path D keeps 4 trials open after 6 months.","cites":["D.after"]},
            {"text":"Path B is the best choice.","cites":["B.closed"]},
            {"text":"Path C closes 9 trials.","cites":["C.closed"]},
            {"text":"A made-up cell.","cites":["Z.open"]}]}"""
        assertEquals(
            listOf("Path A would close 3 of the 3 trials open today.", "Path D keeps 4 trials open after 6 months."),
            validateNarrative(reply, table).map { it.text },
        )
        assertTrue(validateNarrative("nope", table).isEmpty())
        assertTrue(narrativePrompt(table, "en").contains("A.closed (of those, trials that would close): 3"))
        val cells = cellIndex(table)
        assertTrue(templateSentences(table).all { s -> s.cites.all(cells::containsKey) })
    }

    @Test
    fun scenariosAndBriefRoundTripAsTheWebsJson() {
        val s = CrossroadsScenario("s1", "After the scan", "2026-11-20T10:00:00Z", 6, specs)
        assertEquals(listOf(s), parseScenarios(JsonArray(listOf(scenarioJson(s)))))
        val brief = keepDoorsOpen(table, "2026-11-20T10:00:00Z")
        assertEquals(4, (brief["paths"] as JsonArray).size)
        val state = PatientJson.decode(PatientJson.encode(PatientState(crossroads = listOf(s), crossroadsBrief = brief)))
        assertEquals(listOf(s), state.crossroads)
        assertEquals(brief, state.crossroadsBrief as JsonObject)
    }
}
