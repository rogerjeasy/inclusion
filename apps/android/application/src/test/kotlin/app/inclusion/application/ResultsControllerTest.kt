// Results Before the Call on Android: the demo feed, calm mode, adding values (doors), the agenda,
// the public explainer, and the workspace guard (a delivery read while the person switches
// profile is written nowhere).
package app.inclusion.application

import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.results.PublicTestPrompt
import app.inclusion.records.Glossary
import app.inclusion.records.ReportGlossary
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class ResultsControllerTest {
    private val vaults = HashMap<String, MemoryVault>()
    private val clock = object : Clock {
        override fun nowIso() = "2026-11-21T22:00:00Z"
        override fun today() = "2026-11-21"
    }
    private val terms by lazy { ReportGlossary(Glossary.parse(Files.text("records/glossary.json"))) }

    private class GatedDevice : DeviceModelPort {
        val gate = CompletableDeferred<Unit>()
        var calls = 0
        override suspend fun availability() = ModelAvailability.AVAILABLE
        override suspend fun download(onProgress: (Long) -> Unit) = ModelAvailability.AVAILABLE
        override suspend fun readText(prompt: Phi<String>): String {
            calls++
            gate.await()
            return """{"impression":["There is a new small nodule."],"comparison":[]}"""
        }
        override suspend fun readImage(prompt: String, image: Phi<Any>) = error("no photo")
    }

    private class FakeExplainer(var answer: Explanation?) : TestExplainerPort {
        val prompts = ArrayList<PublicTestPrompt>()
        override suspend fun explain(prompt: PublicTestPrompt): Explanation? { prompts += prompt; return answer }
    }

    private val noModel = object : DeviceModelPort {
        override suspend fun availability() = ModelAvailability.UNAVAILABLE
        override suspend fun download(onProgress: (Long) -> Unit) = ModelAvailability.UNAVAILABLE
        override suspend fun readText(prompt: Phi<String>) = error("no model")
        override suspend fun readImage(prompt: String, image: Phi<Any>) = error("no model")
    }

    /** Records what calm mode asks the system to schedule (WorkManager on the phone). */
    private class Reminders : RemindersPort {
        val scheduled = mutableMapOf<String, Long>()
        override fun schedule(key: String, fireAtEpochMs: Long) { scheduled[key] = fireAtEpochMs }
        override fun cancel(key: String) { scheduled.remove(key) }
        override fun cancelAll() = scheduled.clear()
    }

    private fun build(scope: TestScope, device: DeviceModelPort = noModel, explainer: TestExplainerPort = FakeExplainer(null), reminders: RemindersPort? = null): Pair<PatientController, ResultsController> {
    private class FakeResultsPortal : ResultsPortalPort {
        override val name = "Test portal"
        override val synthetic = true
        var completes = 0
        var cancels = 0
        override suspend fun begin() = "https://portal.test/authorize?state=s1"
        override suspend fun complete(redirect: String): PortalPull {
            completes++
            return PortalPull(
                """[{"resourceType":"Observation","id":"o9","status":"final","code":{"coding":[{"system":"http://loinc.org","code":"751-8"}]},"effectiveDateTime":"2026-11-20","valueQuantity":{"value":1.2,"unit":"10*3/uL"}}]""",
                kotlinx.serialization.json.buildJsonObject { put("refresh", kotlinx.serialization.json.JsonPrimitive("r1")) },
            )
        }
        override suspend fun pull(session: JsonObject): PortalPull? = null
        override fun isOwnRedirect(redirect: String) = true
        override fun cancel() { cancels++ }
    }

    private fun build(scope: TestScope, device: DeviceModelPort = noModel, explainer: TestExplainerPort = FakeExplainer(null), portal: ResultsPortalPort? = null): Pair<PatientController, ResultsController> {
        val services = PatientServices(
            openVault = { uid -> vaults.getOrPut(uid) { MemoryVault() } },
            ledger = MemoryLedger(),
            trials = object : TrialsPort {
                override suspend fun sync() = TrialsSync.Ready(InstalledBundle(3, "a".repeat(64), Files.programs.size, "oncology-us", "2026-11-14T00:00:00Z"), true, false)
                override suspend fun programs() = Files.programs
                override suspend fun demoPack(bundleVersion: Int) = null
            },
            judge = FakeJudge(),
            device = device,
            relay = FakeRelay(),
            reports = object : ReportsPort { override suspend fun send(nctId: String, category: ReportCategory, comment: String?) {} },
            config = object : ConfigPort {
                override fun cloudBackupEnabled() = false
                override fun shortlistSize() = 30
                override suspend fun refresh() {}
            },
            data = Files.data,
            clock = clock,
        )
        val p = PatientController(services, CoroutineScope(StandardTestDispatcher(scope.testScheduler) + SupervisorJob()))
        val r = ResultsController(p, ResultsServices(explainer = explainer, device = device, data = Files.data, clock = clock, terms = { terms }, reminders = reminders))
        val r = ResultsController(p, ResultsServices(explainer = explainer, portal = portal, device = device, data = Files.data, clock = clock, terms = { terms }))
        return p to r
    }

    @Test
    fun `the synthetic portal delivers Rosa's results, read verbatim, and adding them moves the doors`() = runTest(StandardTestDispatcher()) {
        val (p, r) = build(this)
        p.start(); p.bindSession(SessionUser("demo-1", anonymous = true)); advanceUntilIdle()
        p.loadSample("rosa"); p.confirmAllFacts(); advanceUntilIdle()
        r.setCalm(CalmMode.EXPLAIN)
        assertIs<CheckOutcome.New>(r.check())
        val second = r.check()
        assertIs<CheckOutcome.New>(second)
        assertEquals(CheckOutcome.NothingNew(0), r.check())
        val inbox = r.inbox(p.view.value.state)
        assertEquals(2, inbox.unread)
        val latest = inbox.results.deliveries.first { it.id == second.id }
        assertEquals("New 6 mm nodule in the left upper lobe, too small to characterize.", latest.reports.single().reading.changes.first())
        val keys = r.questions(latest, p.view.value.state).map { it.key }
        assertTrue("inbox.q.whatChanged" in keys && "inbox.q.labChange" in keys && "inbox.q.term" in keys, "$keys")
        val added = assertNotNull(r.addToFacts(latest.id))
        advanceUntilIdle()
        assertEquals(DeliveryStatus.ADDED, added.status)
        val anc = p.view.value.state.facts.getValue("anc")
        assertEquals(RawValue.Num(1.8), anc.value)
        assertTrue(anc.conflicts.isEmpty())
        assertNotNull(added.doors)
        assertTrue(r.agenda(p.view.value.state).isNotEmpty())
    }

    @Test
    fun `calm mode holds results until the team has called`() = runTest(StandardTestDispatcher()) {
        val (p, r) = build(this)
        p.start(); p.bindSession(SessionUser("demo-1", anonymous = true)); advanceUntilIdle()
        p.loadSample("rosa"); advanceUntilIdle()
        r.setCalm(CalmMode.AFTER_CALL)
        r.check()
        val held = r.inbox(p.view.value.state)
        assertEquals(1, held.held)
        assertEquals(listOf("inbox.agenda.held"), r.agenda(p.view.value.state).map { it.messageKey })
        r.teamCalled()
        assertEquals(0, r.inbox(p.view.value.state).held)
        assertEquals(1, r.inbox(p.view.value.state).unread)
    }

    @Test
    fun `calm mode schedules one quiet system reminder two days after results are held`() = runTest(StandardTestDispatcher()) {
        val reminders = Reminders()
        val (p, r) = build(this, reminders = reminders)
        p.start(); p.bindSession(SessionUser("demo-1", anonymous = true)); advanceUntilIdle()
        p.loadSample("rosa"); advanceUntilIdle()
        r.setCalm(CalmMode.AFTER_CALL)
        assertTrue(reminders.scheduled.isEmpty(), "nothing is held yet")
        r.check()
        val twoDays = java.time.Instant.parse("2026-11-23T22:00:00Z").toEpochMilli()
        assertEquals(mapOf(HOLD_REMINDER_KEY to twoDays), reminders.scheduled)
        // "Remind me later" moves it; "my team has called" cancels it.
        r.remindLater()
        assertEquals(twoDays, reminders.scheduled[HOLD_REMINDER_KEY])
        r.teamCalled()
        assertTrue(reminders.scheduled.isEmpty())
    }

    @Test
    fun `switching calm mode off cancels the hold reminder`() = runTest(StandardTestDispatcher()) {
        val reminders = Reminders()
        val (p, r) = build(this, reminders = reminders)
        p.start(); p.bindSession(SessionUser("demo-1", anonymous = true)); advanceUntilIdle()
        p.loadSample("rosa"); advanceUntilIdle()
        r.setCalm(CalmMode.AFTER_CALL)
        r.check()
        assertEquals(setOf(HOLD_REMINDER_KEY), reminders.scheduled.keys)
        r.setCalm(CalmMode.EXPLAIN)
        assertTrue(reminders.scheduled.isEmpty())
    }

    @Test
    fun `the hold reminder is due only while something is held and not yet reminded`() {
        val held = Delivery("d1", "2026-11-21T22:00:00Z", DeliverySource.DEMO, "x", emptyList(), emptyList(), 0, emptyList(), DeliveryStatus.HELD)
        val base = ResultsVault(calm = CalmMode.AFTER_CALL, remindAt = "2026-11-23T22:00:00Z", deliveries = listOf(held))
        assertEquals(java.time.Instant.parse("2026-11-23T22:00:00Z"), holdReminderAt(base))
        assertEquals(null, holdReminderAt(base.copy(calm = CalmMode.EXPLAIN)))
        assertEquals(null, holdReminderAt(base.copy(remindedAt = "2026-11-23T22:00:00Z")))
        assertEquals(null, holdReminderAt(base.copy(deliveries = listOf(held.copy(status = DeliveryStatus.SEEN)))))
        assertEquals(null, holdReminderAt(base.copy(remindAt = null)))
    }

    @Test
    fun `a delivery read while the person switches profile is written to neither workspace`() = runTest(StandardTestDispatcher()) {
        val device = GatedDevice()
        val (p, r) = build(this, device)
        p.start(); p.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        val text = """{"resourceType":"DiagnosticReport","id":"ct9","status":"final","code":{"text":"CT chest"},"effectiveDateTime":"2026-11-19","conclusion":"There is a new small nodule."}"""
        val pending = async { r.importFile(text, "scan.json") }
        advanceUntilIdle()
        assertEquals(1, device.calls)
        assertTrue(p.addProfile("Mom")); advanceUntilIdle()
        device.gate.complete(Unit)
        assertEquals(CheckOutcome.Failed(CheckFailure.WORKSPACE_CHANGED), pending.await())
        advanceUntilIdle()
        assertNull(p.view.value.state.results, "the new profile's workspace")
        for ((_, v) in vaults) assertTrue(((v.map[PATIENT_KEY] as? JsonObject)?.get("results")) == null, "nothing in any vault")
    }

    @Test
    fun `a portal sign-in started in one profile never completes into another`() = runTest(StandardTestDispatcher()) {
        val portal = FakeResultsPortal()
        val (p, r) = build(this, portal = portal)
        p.start(); p.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        assertNotNull(r.connectPortal())
        assertTrue(p.addProfile("Mom")); advanceUntilIdle()
        assertEquals(CheckOutcome.Failed(CheckFailure.WORKSPACE_CHANGED), r.completePortal("app.inclusion://portal/callback?code=c&state=s1"))
        advanceUntilIdle()
        assertEquals(0, portal.completes, "nothing was read from the portal")
        assertEquals(1, portal.cancels)
        assertNull(p.view.value.state.results, "the new profile's workspace")
        for ((_, v) in vaults) assertTrue(((v.map[PATIENT_KEY] as? JsonObject)?.get("results")) == null, "nothing in any vault")
        // In the workspace that started it, the same flow reads and keeps the session.
        assertNotNull(r.connectPortal())
        r.completePortal("app.inclusion://portal/callback?code=c&state=s1")
        advanceUntilIdle()
        assertEquals(1, portal.completes)
        assertNotNull(r.resultsOf(p.view.value.state).portal)
    }

    @Test
    fun `the explainer gets only public prompts and falls back to the glossary`() = runTest(StandardTestDispatcher()) {
        val ex = FakeExplainer(Explanation("A CEA test measures a protein in the blood.", InferenceSource.IN_CLOUD))
        val (_, r) = build(this, explainer = ex)
        assertEquals(ExplainOutcome.Model(InferenceSource.IN_CLOUD, "A CEA test measures a protein in the blood."), r.explain("cea", "de"))
        assertTrue("German" in ex.prompts.single().text)
        assertEquals(ExplainOutcome.Glossary, r.explain("my CEA is 4.1", "en"))
        ex.answer = null
        assertEquals(ExplainOutcome.Glossary, r.explain("cea", "en"))
    }
}
