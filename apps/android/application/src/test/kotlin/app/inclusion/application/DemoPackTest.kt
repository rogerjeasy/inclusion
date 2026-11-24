package app.inclusion.application

import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.Verdict
import app.inclusion.domain.engine.summarize
import app.inclusion.records.confirmAll
import app.inclusion.records.engineFacts
import app.inclusion.records.forge
import app.inclusion.records.mapFhir
import app.inclusion.records.resourcesOf
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Case for case with apps/web/src/application/patient/demoPack.test.ts. */
class DemoPackTest {
    private val facts by lazy {
        val s = Files.data.sample("rosa")!!
        val imp = mapFhir(resourcesOf(s.bundle), "2026-11-15", Files.data.drugs)
        engineFacts(confirmAll(forge(emptyMap(), imp.candidates + s.intake, "2026-11-15T00:00:00Z"), "2026-11-15T00:00:00Z"))
    }
    private val now = "2026-11-16T10:00:00Z"

    private fun pack(
        bundleVersion: Int = 4,
        builtAt: String = "2026-11-15T08:00:00Z",
        sample: DemoPackSample = DemoPackSample(factsSignature(facts), mapOf("q1" to Verdict.DOES_NOT_APPLY)),
    ) = DemoPack(bundleVersion, builtAt, "gemini-3.5-flash-lite", null, mapOf("rosa" to sample))

    private fun parse(json: String) = parseDemoPack(Json.parseToJsonElement(json))

    @Test
    fun `parses a pack and drops anything that is not a verdict`() {
        val p = parse("""{"v":1,"bundleVersion":4,"builtAt":"2026-11-15T08:00:00Z","samples":{"rosa":{"signature":"s","verdicts":{"a":"APPLIES","b":"MAYBE","c":3}},"bad":1}}""")
        assertEquals(mapOf("rosa" to DemoPackSample("s", mapOf("a" to Verdict.APPLIES))), p?.samples)
        assertNull(parse("""{"v":2}"""))
        assertNull(parse("\"nope\""))
    }

    @Test
    fun `applies only to the same sample and facts, from this list or an earlier one`() {
        val q1 = mapOf("q1" to Verdict.DOES_NOT_APPLY)
        assertEquals(q1, packVerdicts(pack(), "rosa", facts, 4, now))
        assertNull(packVerdicts(pack(), "mei", facts, 4, now))
        // Answers are keyed by question text: an earlier list's pack still answers a newer list.
        assertEquals(q1, packVerdicts(pack(), "rosa", facts, 5, now))
        // Never a pack from a newer list than the one on this device.
        assertNull(packVerdicts(pack(), "rosa", facts, 3, now))
        assertNull(packVerdicts(pack(), "rosa", facts, null, now))
        assertNull(packVerdicts(pack(), "rosa", facts + ("ecog" to FactInput(RawValue.of(2))), 4, now))
        assertNull(packVerdicts(null, "rosa", facts, 4, now))
        assertNull(packVerdicts(pack(), null, facts, 4, now))
    }

    @Test
    fun `a pack without summaries is used for 14 days only`() {
        assertNull(packVerdicts(pack(builtAt = "2026-10-01T00:00:00Z"), "rosa", facts, 4, now))
    }

    @Test
    fun `a pack with summaries applies while the summary is byte for byte the same, however old`() {
        val today = "2026-11-16"
        fun withSummary(summary: String) =
            pack(builtAt = "2026-09-01T00:00:00Z", sample = DemoPackSample(factsSignature(facts), mapOf("q1" to Verdict.APPLIES), summary))
        val same = withSummary(summarize(facts, today).text)
        assertEquals(mapOf("q1" to Verdict.APPLIES), packVerdicts(same, "rosa", facts, 4, now, today))
        // Months later "N months since" moves on: the model would see other input, so no answer.
        assertNull(packVerdicts(same, "rosa", facts, 4, now, "2027-03-16"))
        assertNull(packVerdicts(withSummary("F1 other"), "rosa", facts, 4, now, today))
    }

    @Test
    fun `parses which model answered each question`() {
        val p = parse(
            """{"v":1,"bundleVersion":4,"builtAt":"2026-11-15T08:00:00Z","model":"a + b","models":["gemini-x","Gemini Nano",7],
               "samples":{"rosa":{"signature":"s","summary":"F1 x=1","verdicts":{"q1":"APPLIES","q2":"UNKNOWN"},"answeredBy":{"q1":1,"q2":-1,"q3":0}}}}""",
        )!!
        assertEquals(listOf("gemini-x", "Gemini Nano"), p.models)
        assertEquals(mapOf("q1" to 1), p.samples.getValue("rosa").answeredBy)
        assertEquals("F1 x=1", p.samples.getValue("rosa").summary)
        assertEquals("Gemini Nano", packModel(p, "rosa", "q1"))
        assertEquals("a + b", packModel(p, "rosa", "q2"))
    }

    @Test
    fun `looks back a few lists for a pack, newest first`() {
        assertEquals(listOf(7, 6, 5, 4), demoPackVersions(7))
        assertEquals(listOf(2, 1), demoPackVersions(2))
    }

    @Test
    fun `tells a missing or outdated pack from facts that were edited`() {
        val p = parse("""{"v":1,"bundleVersion":4,"builtAt":"2026-11-10T00:00:00Z","samples":{}}""")
        val at = "2026-11-15T00:00:00Z"
        assertTrue(packAvailable(p, 4, at))
        assertTrue(packAvailable(p, 5, at))
        assertFalse(packAvailable(p, 3, at))
        assertFalse(packAvailable(null, 4, at))
        assertFalse(packAvailable(p, 4, "2026-12-15T00:00:00Z"))
        assertFalse(packAvailable(p, 4, at, "rosa"))
        val full = parse("""{"v":1,"bundleVersion":4,"builtAt":"2026-11-10T00:00:00Z","samples":{"rosa":{"signature":"s","verdicts":{"q":"APPLIES"}}}}""")
        assertTrue(packAvailable(full, 4, at, "rosa"))
    }
}
