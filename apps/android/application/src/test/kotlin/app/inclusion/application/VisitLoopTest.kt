// Visit Loop on Android: the shared conformance vectors (agenda ranking, proactive Door Check
// trigger) and the whole loop on the controller with the synthetic After-Visit Summary.
package app.inclusion.application

import app.inclusion.domain.engine.CalendarEntry
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.Decode
import app.inclusion.domain.engine.FactImpact
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.NearMiss
import app.inclusion.domain.engine.NearMissReason
import app.inclusion.records.PublicDrugPrompt
import app.inclusion.records.SampleAfterVisits
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** Numbers compare by value (47 == 47.0), as JSON does. */
private fun normalizeForTest(e: kotlinx.serialization.json.JsonElement): kotlinx.serialization.json.JsonElement = when (e) {
    is JsonObject -> JsonObject(e.mapValues { normalizeForTest(it.value) })
    is JsonArray -> JsonArray(e.map(::normalizeForTest))
    is JsonPrimitive -> if (!e.isString && e.content != "true" && e.content != "false" && e != JsonNull) JsonPrimitive(e.content.toDouble()) else e
}

private fun JsonObject.s(k: String) = getValue(k).jsonPrimitive.content
private fun JsonObject.strings(k: String) = (this[k] as? JsonArray).orEmpty().map { it.jsonPrimitive.content }

class VisitLoopConformanceTest {
    private fun suite(name: String) = Json.parseToJsonElement(Files.text("visits/$name")).jsonObject.getValue("cases").jsonArray.map { it.jsonObject }

    @Test
    fun `agenda ranking matches the shared vectors`() {
        for (c in suite("agenda-ranking.json")) {
            val i = c.getValue("input").jsonObject
            val impacts = i.getValue("impacts").jsonArray.map { it.jsonObject }.map { FactImpact(it.s("fact"), it.getValue("settles").jsonPrimitive.int, it.getValue("score").jsonPrimitive.doubleOrNull ?: 0.0, it.strings("trials")) }
            val calendar = i.getValue("calendar").jsonArray.map { it.jsonObject }.map { CalendarEntry(it.s("nctId"), it.s("date"), it.strings("criteria"), Group.valueOf(it.s("groupOnDate"))) }
            val near = i.getValue("nearMisses").jsonArray.map { it.jsonObject }.map { NearMiss(it.s("nctId"), it.s("criterion"), NearMissReason.valueOf(it.s("reason")), it.strings("facts")) }
            val alerts = i.getValue("alerts").jsonArray.map { it.jsonObject }.map { a ->
                DoorAlert(a.s("therapyClass"), a.s("drug"), a.getValue("closes").jsonArray.map { it.jsonObject }.map { DoorAlertTrial(it.s("nctId"), it.s("title"), (it["distanceKm"] as? JsonPrimitive)?.doubleOrNull) }, a.getValue("before").jsonPrimitive.int, a.s("createdAt"), a.s("expiresOn"))
            }
            val extra = i.getValue("extra").jsonArray.mapNotNull { VisitLoopJson.contributionOf(it.jsonObject) }
            val open = (i["openQuestions"] as? JsonArray).orEmpty().map { it.jsonObject }.map { it.s("fact") to it.getValue("openIn").jsonPrimitive.int }
            val got = JsonArray(buildAgenda(impacts, calendar, near, alerts, i.s("today"), extra, open).map { VisitLoopJson.contribution(it) })
            assertEquals(normalizeForTest(c.getValue("expect")), normalizeForTest(got), c.s("id"))
        }
    }

    @Test
    fun `proactive Door Check trigger matches the shared vectors`() {
        for (c in suite("proactive-door-check.json")) {
            val i = c.getValue("input").jsonObject
            val meds = i.getValue("meds").jsonArray.map { it.jsonObject }.map { MedicationMention(it.s("text"), it.s("status")) }
            val checks = proactiveDoorChecks(meds, i.strings("alerted"), Files.data.drugs)
            val closes = i.getValue("closesByClass").jsonObject
            val distances = i.getValue("distances").jsonObject.mapValues { (it.value as JsonPrimitive).doubleOrNull }
            val alerts = checks.mapNotNull { ch ->
                val summary = DoorCheckSummary(ch.drug, ch.therapyClass, (closes[ch.therapyClass] as? JsonArray).orEmpty().map { DoorCheckItem(it.jsonPrimitive.content, it.jsonPrimitive.content, emptyList()) }, emptyList(), 0, 0)
                doorAlert(summary, ch.drug, distances, i.s("today"), "AT", (i["startOn"] as? JsonPrimitive)?.content)
            }
            val got = buildJsonObject {
                put("checks", buildJsonArray { for (ch in checks) add(buildJsonObject { put("drug", ch.drug); put("therapyClass", ch.therapyClass) }) })
                put("alerts", buildJsonArray {
                    for (a in alerts) add(buildJsonObject {
                        put("therapyClass", a.therapyClass); put("drug", a.drug)
                        put("closes", buildJsonArray { for (t in a.closes) add(buildJsonObject { put("nctId", t.nctId); put("title", t.title); put("distanceKm", t.distanceKm?.let(::JsonPrimitive) ?: JsonNull) }) })
                        put("expiresOn", a.expiresOn)
                        put("nearestKm", nearestClosingKm(a)?.let(::JsonPrimitive) ?: JsonNull)
                    })
                })
            }
            assertEquals(normalizeForTest(c.getValue("expect")), normalizeForTest(got), c.s("id"))
        }
    }

    @Test
    fun `the public drug explainer prompt matches the shared vectors`() {
        for (c in suite("drug-explainer.json")) {
            val i = c.getValue("input").jsonObject
            val p = PublicDrugPrompt.of(i.s("drug"), i.s("language"), Files.data.drugs)
            val got = p?.let { buildJsonObject { put("drug", it.drug); put("therapyClass", it.therapyClass); put("text", it.text) } } ?: JsonNull
            assertEquals(c.getValue("expect"), got, c.s("id"))
        }
    }

    @Test
    fun `agenda polishing matches the shared vectors`() {
        for (c in suite("agenda-polish.json")) {
            val i = c.getValue("input").jsonObject
            val lines = i.getValue("lines").jsonArray.map { it.jsonObject }.map { AgendaLine(it.s("id"), it.s("text"), it.strings("keep")) }
            val prompt = polishPrompt(lines, i.s("language"))
            val got = buildJsonObject {
                put("prompt", prompt?.let(::JsonPrimitive) ?: JsonNull)
                put("accepted", JsonObject(validatePolish(lines, i["reply"]).mapValues { JsonPrimitive(it.value) }))
            }
            assertEquals(c.getValue("expect"), got, c.s("id"))
        }
    }

    @Test
    fun `visits validate, sort, remind once in the morning, and round-trip through the vault JSON`() {
        var (s, err) = addVisit(VisitLoopState(), VisitInput("2026-12-10", null, " Dr.  Patel "), "b", "t")
        assertEquals(null, err)
        s = addVisit(s, VisitInput("2026-11-20", "09:30"), "a", "t").first
        assertEquals(listOf("a", "b"), s.visits.map { it.id })
        assertEquals("Dr. Patel", s.visits[1].clinician)
        assertEquals(VisitError.DATE_INVALID, addVisit(s, VisitInput("2026-02-30"), "c", "t").second)
        assertEquals(VisitError.TIME_INVALID, addVisit(s, VisitInput("2026-12-01", "25:00"), "c", "t").second)
        assertEquals(emptyList(), dueVisitReminders(s, "2026-11-20", 6))
        assertEquals(listOf("a"), dueVisitReminders(s, "2026-11-20", 7).map { it.id })
        s = markVisitsNotified(s, listOf("a"), "t")
        assertEquals(emptyList(), dueVisitReminders(s, "2026-11-20", 9))
        assertEquals(s, VisitLoopJson.decode(Json.parseToJsonElement(VisitLoopJson.encode(s).toString())))
        assertEquals("2027-01-11", addIsoDays("2026-12-28", 14))
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class VisitLoopControllerTest {
    private val breast = """{"id":"h1","kind":"INCLUSION","span":"Breast cancer","op":"eq","fact":"primary_cancer","value":"BREAST"}"""
    private fun program(id: String, title: String, extra: String) = Decode.program(Json.parseToJsonElement(
        """{"nctId":"$id","schemaVersion":"facts-onc-1","programVersion":"criteria-program-1","compilerVersion":"t","sourceHash":"h","scope":["BREAST"],"phase":["PHASE2"],
           "lastUpdated":"2026-10-01","title":"$title","plainSummary":"Synthetic.","sites":[{"facility":"Synthetic Cancer Center","city":"Columbus","state":"OH","country":"United States","lat":39.96,"lon":-83.0,"status":"RECRUITING"}],
           "hard":[$breast,$extra],"soft":[],"burden":[],"review":{"status":"AUTO"}}""",
    ).jsonObject)
    private val programs: List<CriteriaProgram> = listOf(
        program("NCT93000001", "Heart-function study", """{"id":"h2","kind":"INCLUSION","span":"LVEF at least 50%","op":"gte","fact":"lvef_percent","value":50}"""),
        // Rosa has had two metastatic lines: a new one (capecitabine) closes this door.
        program("NCT93000002", "Study for up to two prior lines", """{"id":"l1","kind":"INCLUSION","span":"No more than two prior lines for metastatic disease","op":"lte","fact":"prior_lines_metastatic","value":2}"""),
    )

    private val noModel = object : DeviceModelPort {
        override suspend fun availability() = ModelAvailability.UNAVAILABLE
        override suspend fun download(onProgress: (Long) -> Unit) = ModelAvailability.UNAVAILABLE
        override suspend fun readText(prompt: Phi<String>) = error("no model")
        override suspend fun readImage(prompt: String, image: Phi<Any>) = error("no model")
    }

    private fun controllers(
        scope: TestScope,
        scheduled: MutableList<String>,
        device: DeviceModelPort = noModel,
        explainer: TestExplainerPort? = null,
    ): Pair<PatientController, VisitLoopController> {
        val relay = FakeRelay()
        val services = PatientServices(
            openVault = { MemoryVault() },
            ledger = MemoryLedger(),
            trials = object : TrialsPort {
                override suspend fun sync() = TrialsSync.Ready(InstalledBundle(3, "a".repeat(64), programs.size, "oncology-us", "2026-11-14T00:00:00Z"), true, false)
                override suspend fun programs() = programs
                override suspend fun demoPack(bundleVersion: Int): kotlinx.serialization.json.JsonElement? = null
            },
            judge = FakeJudge(false),
            device = device,
            relay = relay,
            reports = object : ReportsPort { override suspend fun send(nctId: String, category: ReportCategory, comment: String?) {} },
            config = object : ConfigPort {
                override fun cloudBackupEnabled() = true
                override fun shortlistSize() = 30
                override suspend fun refresh() {}
            },
            data = Files.data,
            clock = object : Clock {
                override fun nowIso() = "2026-11-15T06:00:00Z"
                override fun today() = "2026-11-15"
            },
            reminders = object : RemindersPort {
                override fun schedule(key: String, fireAtEpochMs: Long) { scheduled += key }
                override fun cancel(key: String) { scheduled -= key }
                override fun cancelAll() { scheduled.clear() }
            },
        )
        val p = PatientController(services, kotlinx.coroutines.CoroutineScope(StandardTestDispatcher(scope.testScheduler) + kotlinx.coroutines.SupervisorJob()))
        return p to VisitLoopController(p, services, hour = { 9 }, explainer = explainer)
    }

    @Test
    fun `the drug explainer asks with the public name only, and never the cloud in a demo`() = runTest(StandardTestDispatcher()) {
        val asked = ArrayList<Pair<String, Boolean>>()
        val explainer = object : TestExplainerPort {
            override suspend fun explain(prompt: app.inclusion.domain.results.PublicTestPrompt, allowCloud: Boolean): Explanation? = null
            override suspend fun explain(prompt: PublicDrugPrompt, allowCloud: Boolean): Explanation? {
                asked += prompt.text to allowCloud
                return if (allowCloud) Explanation("Capecitabine is a chemotherapy pill.", InferenceSource.IN_CLOUD) else null
            }
        }
        val (p, loop) = controllers(this, ArrayList(), explainer = explainer)
        p.start(); p.bindSession(SessionUser("demo-1", anonymous = true)); advanceUntilIdle()
        assertEquals(DrugExplainOutcome.Glossary("ANTIMETABOLITE"), loop.explainDrug("capecitabine", "en"))
        assertEquals(false, asked.single().second, "a demo never asks the cloud")
        assertTrue("the medicine capecitabine" in asked.single().first)
        assertEquals(DrugExplainOutcome.Glossary(null), loop.explainDrug("capecitabine 1000 mg/m2", "en"), "free text builds no prompt")
        assertEquals(1, asked.size)

        p.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        assertEquals(DrugExplainOutcome.Model(InferenceSource.IN_CLOUD, "Capecitabine is a chemotherapy pill."), loop.explainDrug("capecitabine", "en"))
    }

    @Test
    fun `agenda polishing runs on the device only and keeps only faithful rewrites`() = runTest(StandardTestDispatcher()) {
        val lines = listOf(AgendaLine("unknown:lvef_percent", "Ask for your LVEF result. It decides 7 trials.", listOf("LVEF")))
        val (_, none) = controllers(this, ArrayList())
        assertEquals(PolishOutcome.Unavailable, none.polishAgenda(lines, "en"))

        val prompts = ArrayList<String>()
        val device = object : DeviceModelPort {
            override suspend fun availability() = ModelAvailability.AVAILABLE
            override suspend fun download(onProgress: (Long) -> Unit) = ModelAvailability.AVAILABLE
            override suspend fun readText(prompt: Phi<String>): String {
                prompts += prompt.readOnDevice { it }
                return """{"items":[{"id":"unknown:lvef_percent","text":"Could you share my LVEF result? It decides 7 trials."}]}"""
            }
            override suspend fun readImage(prompt: String, image: Phi<Any>) = error("no model")
        }
        val (_, loop) = controllers(this, ArrayList(), device = device)
        assertEquals(PolishOutcome.Polished(mapOf("unknown:lvef_percent" to "Could you share my LVEF result? It decides 7 trials.")), loop.polishAgenda(lines, "en"))
        assertTrue(prompts.single().startsWith("You polish"))
        assertEquals(PolishOutcome.Polished(emptyMap()), loop.polishAgenda(lines, "pt"), "an unknown language asks nothing")
        assertEquals(1, prompts.size)
    }

    @Test
    fun `the whole loop plays in the demo with the synthetic summary`() = runTest(StandardTestDispatcher()) {
        val scheduled = ArrayList<String>()
        val (p, loop) = controllers(this, scheduled)
        p.start(); p.bindSession(SessionUser("demo-1", anonymous = true)); advanceUntilIdle()
        p.loadSample("rosa"); p.confirmAllFacts(); advanceUntilIdle()
        assertNotNull(p.view.value.insights)
        assertTrue(loop.agenda().any { it.id == "unknown:lvef_percent" }, "the agenda asks for the LVEF")

        loop.addSampleVisit()
        assertEquals("2026-11-15", loop.next()?.date)
        assertEquals(1, scheduled.size, "a morning-of reminder is scheduled")
        assertEquals(1, loop.takeDueReminders().size)
        assertEquals(0, loop.takeDueReminders().size, "and shown once")

        assertTrue(loop.readText("my own notes", "AVS") is Either.Err, "a demo reads only its synthetic summary")
        val r = loop.readText(SampleAfterVisits.TEXTS.getValue("rosa"), "AVS", loop.next()?.id)
        assertTrue(r is Either.Ok)
        val reading = r.value.reading
        val lvef = reading.answers.single { it.candidate.id == "lvef_percent" }
        val cape = reading.medications.single { it.drug == "capecitabine" }
        val out = loop.save(r.value, SummaryChoice(listOf(lvef.candidate), listOf(PlannedMedication(cape.drug, cape.therapyClass, cape.status.name, cape.quote)), emptyList(), reading.nextVisit?.date), "AVS")
        assertTrue(out.rescreened >= 1)
        assertEquals(1, out.nowPossible, "the heart-function study is now a possible match")
        assertEquals(listOf("NCT93000002"), out.alerts.single().closes.map { it.nctId })
        assertEquals("2026-11-29", out.alerts.single().expiresOn)
        assertEquals("door:alert:ANTIMETABOLITE", loop.agenda().first().id, "the question tops the agenda")
        assertTrue(loop.agenda().none { it.id == "unknown:lvef_percent" })
        assertTrue(loop.upcoming().any { it.date == "2026-12-15" }, "the next visit was added")
        assertEquals(Group.POSSIBLE_MATCH, p.view.value.insights?.results?.trials?.first { it.nctId == "NCT93000001" }?.group)

        val share = loop.shareAgenda()
        assertTrue(share.id.isNotEmpty())
        val extras = loop.briefExtras()
        assertTrue((extras["agenda"] as JsonArray).any { (it as JsonObject)["sourceRef"] == null })
    }
}
