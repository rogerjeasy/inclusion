// Results Before the Call, records side: the narrative and report-term vectors shared with the web
// (packages/conformance/results/results.json), the FHIR results reader, photos and the demo feed.
package app.inclusion.records

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class ResultsRecordsTest {
    private val doc: JsonObject by lazy {
        Json.parseToJsonElement(File(Shared.root.parentFile, "results/results.json").readText()).jsonObject
    }
    private val glossary by lazy { ReportGlossary(Glossary.parse(Shared.text("glossary.json"))) }

    private fun strings(o: JsonObject, k: String) = o.getValue(k).jsonArray.map { it.jsonPrimitive.content }

    @Test
    fun narrativeVectors() {
        for (c in doc.getValue("narrative").jsonArray.map { it.jsonObject }) {
            val text = c.getValue("text").jsonPrimitive.content
            val reply = (c["reply"] as? JsonPrimitive)?.content
            val got = if (reply != null) validateNarrative(reply, text) else readNarrativeRules(text)
            val e = c.getValue("expect").jsonObject
            val id = c.getValue("id").jsonPrimitive.content
            assertEquals(strings(e, "impression"), got.impression, "$id impression")
            assertEquals(strings(e, "comparison"), got.comparison, "$id comparison")
            assertEquals(strings(e, "changes"), got.changes, "$id changes")
            assertEquals(e.getValue("method").jsonPrimitive.content, got.method.name, "$id method")
            assertEquals(e.getValue("dropped").jsonPrimitive.int, got.dropped, "$id dropped")
        }
    }

    @Test
    fun reportTermVectors() {
        val terms = doc.getValue("terms").jsonObject
        assertEquals(strings(JsonObject(mapOf("x" to kotlinx.serialization.json.JsonArray(terms.getValue("terms").jsonArray.map { it.jsonObject.getValue("id") }))), "x"), REPORT_TERMS.map { it.first })
        for (t in terms.getValue("terms").jsonArray.map { it.jsonObject }) {
            val mine = REPORT_TERMS.first { it.first == t.getValue("id").jsonPrimitive.content }.second.map { it.pattern }
            assertEquals(t.getValue("patterns").jsonArray.map { it.jsonObject.getValue("source").jsonPrimitive.content }, mine)
        }
        for (ex in terms.getValue("examples").jsonArray.map { it.jsonObject }) {
            val expected = ex.getValue("segments").jsonArray.map { s ->
                val so = s.jsonObject
                val term = so["term"]?.jsonObject
                TermSegment(
                    so.getValue("text").jsonPrimitive.content,
                    term?.let {
                        it["glossary"]?.let { g -> ResultTerm.Glossary(g.jsonPrimitive.content) }
                            ?: ResultTerm.Report(it.getValue("report").jsonPrimitive.content)
                    },
                )
            }
            assertEquals(expected, glossary.segments(ex.getValue("text").jsonPrimitive.content))
        }
    }

    @Test
    fun readsTheDemoFeedLikeTheWeb() {
        val first = resultsOf(demoFeed("rosa")[0].resources)
        assertEquals(listOf("anc", "platelets", "hemoglobin", "wbc", "cea"), first.labs.map { it.code })
        assertEquals(1.5, first.labs[0].low)
        val second = resultsOf(demoFeed("rosa")[1].resources)
        val ct = second.reports.single()
        assertEquals("ct", ct.code)
        assertEquals(
            "New 6 mm nodule in the left upper lobe, too small to characterize.",
            readNarrativeRules(ct.text).changes.first(),
        )
        assertEquals("mri", resultsOf(demoFeed("mei")[0].resources).reports.single().code)
    }

    @Test
    fun photoKeepsOnlyWhatIsPrintedOnThePage() {
        val reply = """{"title":"CT chest","date":"2026-11-19","labs":[{"name":"Absolute neutrophils","value":1.8,"unit":"10*3/uL","low":1.5,"high":8},{"name":"Mystery marker","value":3},{"name":"Platelets","value":999}],"impression":["New 6 mm nodule.","You will be fine."],"comparison":[]}"""
        val words = "CBC Absolute neutrophils 1.8 10*3/uL Platelets 165 IMPRESSION New 6 mm nodule."
        val r = validatePhoto(reply, words, "2026-11-21", "p1")
        assertEquals(1, r.labs)
        assertEquals(1, r.sentences)
        assertEquals(3, r.dropped)
        val read = resultsOf(r.resources)
        assertEquals("anc", read.labs.single().code)
        assertNotNull(read.reports.singleOrNull())
        val blind = validatePhoto(reply, null, "2026-11-21", "p1")
        assertEquals(0, blind.sentences)
        assertTrue(blind.labs == 2)
    }
}
