package app.inclusion.application

import app.inclusion.domain.engine.TrialFamily
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PureToolsTest {
    private val program = Files.programs.first()

    @Test
    fun `Q&A sources are the trial's public sentences, numbered and deduplicated`() {
        val s = qaSources(program)
        assertEquals("S1", s.first().id)
        assertEquals(program.title, s.first().text)
        assertEquals(s.size, s.map { it.text }.toSet().size)
        assertTrue(s.size <= 80 && s.all { it.text.length <= 400 })
        val prompt = qaPrompt(s, "How often are the visits?")
        assertTrue(prompt.contains("S1 (summary)") && prompt.endsWith("Return JSON: {\"found\":true,\"answer\":\"...\",\"cites\":[\"S1\"]}"))
    }

    @Test
    fun `Q&A answers fail closed`() {
        val s = qaSources(program)
        assertIs<QaResult.Answer>(validateQa("""{"found":true,"answer":"It is described in the summary.","cites":["S1"]}""", s))
        assertEquals(QaResult.NotFound, validateQa("""{"found":false,"answer":"","cites":[]}""", s))
        assertEquals(QaResult.NotFound, validateQa("""{"found":true,"answer":"Yes.","cites":["S999"]}""", s), "an invented citation")
        assertEquals(QaResult.NotFound, validateQa("""{"found":true,"answer":"Yes.","cites":[]}""", s), "no citation")
        assertEquals(QaResult.NotFound, validateQa("""{"found":true,"answer":"You could join this study.","cites":["S1"]}""", s), "a verdict about the reader")
        assertEquals(QaResult.NotFound, validateQa("""{"found":true,"answer":"Visits are every 37 days.","cites":["S1"]}""", s), "a number not in the cited text")
        assertEquals(QaResult.NotFound, validateQa("not json", s))
        assertIs<QaResult.Answer>(validateQa("```json\n{\"found\":true,\"answer\":\"See the title.\",\"cites\":[\"S1\"]}\n```", s))
        assertNull(cleanQuestion("  ?  "))
        assertEquals(300, cleanQuestion("a".repeat(900))!!.length)
    }

    @Test
    fun `the Pressure Map method matches the shared one`() {
        assertEquals(4.0 / 13.0, truthProbability(), 1e-12)
        assertEquals("BIOMARKER", topBlocker(listOf(listOf("her2_status", "er_status"), listOf("pdl1_tps_percent"), listOf("ecog"))))
        assertEquals("PRIOR_TREATMENT", topBlocker(listOf(listOf("prior_lines_metastatic"), listOf("ecog"))), "ties break by list order")
        assertNull(topBlocker(listOf(listOf("unknown_fact"))))
        assertEquals("PERFORMANCE_STATUS", randomize("PERFORMANCE_STATUS", { 0.1 }), "the truth below p")
        assertTrue(randomize("PERFORMANCE_STATUS", sequenceOf(0.9, 0.0).iterator()::next) != "PERFORMANCE_STATUS")
        assertFalse(estimatePressure(mapOf("BIOMARKER" to 10)).enough)
        val m = estimatePressure(PRESSURE_CATEGORIES.associateWith { if (it == "BIOMARKER") 200 else 20 })
        assertTrue(m.enough)
        assertEquals("BIOMARKER", m.categories.first().category)
        assertTrue(abs(m.categories.sumOf { it.share } - 1.0) < 0.2)
        assertTrue(pressureDue(true, null, false, "2026-11-15T00:00:00Z"))
        assertFalse(pressureDue(true, "2026-11-12T00:00:00Z", false, "2026-11-15T00:00:00Z"))
        assertFalse(pressureDue(true, null, true, "2026-11-15T00:00:00Z"), "never from a demo")
        assertFalse(pressureDue(false, null, false, "2026-11-15T00:00:00Z"))
    }

    @Test
    fun `profiles are separate owners with bounded labels`() {
        val id = newProfileId { 0.5 }
        assertEquals(12, id.length)
        val a = addProfile(ProfilesIndex(), "  Mom  ", id, "t")!!
        assertEquals(id, a.active)
        assertEquals("Mom", a.list.single().label)
        assertNull(addProfile(a, "Dad", id, "t"), "duplicate id")
        assertNull(addProfile(a, " ", "abcdefgh1234", "t"))
        assertEquals("u1.p.$id", profileOwner("u1", id))
        assertEquals("u1", profileOwner("u1", null))
        assertEquals(a, parseProfiles(profilesJson(a)))
        assertEquals(ProfilesIndex(), parseProfiles(null))
        assertNull(removeProfile(a, id).active)
        assertEquals("Mother", renameProfile(a, id, "Mother").list.single().label)
        assertEquals(a, switchProfile(a, "nobody"))
        var idx = ProfilesIndex()
        repeat(8) { i -> addProfile(idx, "P$i", "abcdefgh000$i", "t")?.let { idx = it } }
        assertEquals(MAX_PROFILES, idx.list.size)
    }

    @Test
    fun `the Model Report Card shows numbers only for fully measured rows`() {
        val file = generateSequence(java.io.File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { java.io.File(it, "eval/results/report-card.json") }.first { it.isFile }
        val card = parseReportCard(file.readText())!!
        assertEquals(REPORT_BACKENDS.toSet(), card.rows.map { it.backend }.toSet())
        assertTrue(card.rows.filter { it.measured != null }.all { m -> m.measured!!.agreement in 0.0..1.0 && m.measured.n > 0 })
        // A row that says measured but lacks a number is not shown as measured; nothing is invented.
        val doubtful = parseReportCard("""{"benchmark":"b","benchmarkSize":1,"rows":[{"backend":"cloud-judge","model":"m","status":"measured","agreement":0.9,"unsafeErrorRate":null,"unknownRate":0.1,"n":10,"measuredAt":"2026-11-18"}]}""")!!
        assertNull(doubtful.rows.single().measured)
        val out = parseReportCard("""{"benchmark":"b","rows":[{"backend":"cloud-judge","status":"measured","agreement":1.5,"unsafeErrorRate":0,"unknownRate":0,"n":10,"measuredAt":"x"}]}""")!!
        assertNull(out.rows.single().measured, "out of range")
        assertNull(parseReportCard("not json"))
    }

    @Test
    fun `families collapse into one row where their first member ranks`() {
        val f = TrialFamily("fam-adc", "Antibody–drug conjugates", 3)
        val items = listOf("A" to null, "B" to f, "C" to null, "D" to f, "E" to TrialFamily("fam-solo", null, 2))
        val rows = collapseFamilies(items) { it.second }
        assertEquals(4, rows.size)
        assertIs<FamilyRow.Single<*>>(rows[0])
        val fam = rows[1] as FamilyRow.Family
        assertEquals(listOf("B", "D"), fam.members.map { it.first })
        assertIs<FamilyRow.Single<*>>(rows[3], "a family with one member here stays a single row")
    }
}
