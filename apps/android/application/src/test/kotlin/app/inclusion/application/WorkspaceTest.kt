package app.inclusion.application

import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.RawValue
import app.inclusion.records.Box
import app.inclusion.records.FactStatus
import app.inclusion.records.OcrLine
import app.inclusion.records.OcrPage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** An on-device model that answers from a script, and records every prompt it read. */
class FakeDevice(var availability: ModelAvailability = ModelAvailability.AVAILABLE) : DeviceModelPort {
    val texts = ArrayList<String>()
    var reply: (String) -> String = { "{}" }
    var imageReply: String = """{"facts":[]}"""
    override suspend fun availability() = availability
    override suspend fun download(onProgress: (Long) -> Unit) = availability
    override suspend fun readText(prompt: Phi<String>): String = prompt.readOnDevice { texts += it; reply(it) }
    override suspend fun readImage(prompt: String, image: Phi<Any>): String = imageReply
}

class RecordingTelemetry : TelemetryPort {
    val routing = ArrayList<RoutingEvent>()
    var calls = 0
    val impact = ArrayList<ImpactEvent>()
    override suspend fun routing(events: List<RoutingEvent>) { calls++; routing += events }
    override suspend fun impact(event: ImpactEvent) { impact += event }
}

class RecordingReminders : RemindersPort {
    val scheduled = LinkedHashMap<String, Long>()
    var cleared = 0
    override fun schedule(key: String, fireAtEpochMs: Long) { scheduled[key] = fireAtEpochMs }
    override fun cancel(key: String) { scheduled.remove(key) }
    override fun cancelAll() { scheduled.clear(); cleared++ }
}

@OptIn(ExperimentalCoroutinesApi::class)
class WorkspaceTest {
    private val vaults = HashMap<String, MemoryVault>()
    private val clock = object : Clock {
        override fun nowIso() = "2026-11-15T10:00:00Z"
        override fun today() = "2026-11-15"
    }
    private val account = SessionUser("u1", anonymous = false)
    private val demo = SessionUser("demo-1", anonymous = true)

    private class Bundle(var version: Int, var programs: List<CriteriaProgram>) : TrialsPort {
        var updated = true
        override suspend fun sync() = TrialsSync.Ready(InstalledBundle(version, "a".repeat(64), programs.size, "oncology-us", "2026-11-14T00:00:00Z"), updated, false)
        override suspend fun programs() = programs
        override suspend fun demoPack(bundleVersion: Int) = null
    }

    private fun controller(
        scope: TestScope,
        judge: JudgePort = FakeJudge(),
        device: DeviceModelPort = FakeDevice(ModelAvailability.UNAVAILABLE),
        foreground: MutableStateFlow<Boolean> = MutableStateFlow(true),
        trials: TrialsPort = Bundle(3, Files.programs),
        telemetry: TelemetryPort? = null,
        reminders: RemindersPort? = null,
        ocr: TextRecognitionPort? = null,
        prefs: PreferencesPort = MemoryPreferences(),
        config: AppConfig = AppConfig(),
        pressure: PressurePort? = null,
    ): PatientController {
        val services = PatientServices(
            openVault = { uid -> vaults.getOrPut(uid) { MemoryVault() } },
            ledger = MemoryLedger(),
            trials = trials,
            judge = judge,
            device = device,
            relay = FakeRelay(),
            reports = object : ReportsPort { override suspend fun send(nctId: String, category: ReportCategory, comment: String?) {} },
            config = object : ConfigPort {
                override fun cloudBackupEnabled() = config.cloudBackupEnabled
                override fun shortlistSize() = config.shortlistSize
                override suspend fun refresh() {}
                override fun current() = config
            },
            data = Files.data,
            clock = clock,
            foreground = foreground,
            telemetry = telemetry,
            reminders = reminders,
            ocr = ocr,
            preferences = prefs,
            pressure = pressure,
            random = { 0.42 },
        )
        return PatientController(services, CoroutineScope(StandardTestDispatcher(scope.testScheduler) + SupervisorJob()))
    }

    private suspend fun TestScope.rosa(c: PatientController, user: SessionUser = account) {
        c.start(); c.bindSession(user); advanceUntilIdle()
        c.loadSample("rosa"); c.confirmAllFacts(); advanceUntilIdle()
    }

    // ---------- PLT-02 / MAT-13 ----------

    @Test
    fun `a screening paused in the background goes on by itself when the app comes back`() = runTest(StandardTestDispatcher()) {
        val fg = MutableStateFlow(true)
        val judge = ScriptedJudge(null, ModelFault.BACKGROUND)
        val c = controller(this, judge = judge, foreground = fg, config = AppConfig(judgeBatchSize = 1))
        rosa(c)
        fg.value = false
        c.runScreening(); advanceUntilIdle()
        assertEquals(PauseReason.BACKGROUND, c.view.value.screening.paused)
        assertTrue(c.view.value.state.screeningPending)
        val calls = judge.calls
        fg.value = true; advanceUntilIdle()
        assertTrue(judge.calls > calls, "it resumed")
        assertNull(c.view.value.screening.paused)
        assertFalse(c.view.value.state.screeningPending)
        assertIs<ScreeningEvent.Done>(c.view.value.screening.event)
    }

    @Test
    fun `a quota pause waits, then resumes from the checkpoint`() = runTest(StandardTestDispatcher()) {
        val judge = ScriptedJudge(null, ModelFault.QUOTA)
        val c = controller(this, judge = judge, config = AppConfig(judgeBatchSize = 1))
        rosa(c)
        c.runScreening()
        advanceTimeBy(5_000)
        assertEquals(PauseReason.QUOTA, c.view.value.screening.paused)
        val answered = c.view.value.state.verdicts.keys
        assertTrue(answered.isNotEmpty(), "the first batch was checkpointed")
        advanceTimeBy(16 * 60_000L); advanceUntilIdle()
        assertFalse(c.view.value.state.screeningPending)
        assertTrue(judge.asked.distinct().size == judge.asked.size, "no question was asked twice")
    }

    @Test
    fun `a screening the app was killed in the middle of resumes on the next start`() = runTest(StandardTestDispatcher()) {
        val first = controller(this, judge = ScriptedJudge(null, ModelFault.QUOTA), config = AppConfig(judgeBatchSize = 1))
        rosa(first)
        first.runScreening(); advanceTimeBy(5_000)
        assertTrue(first.view.value.state.screeningPending)
        first.close()
        // A new process: the same vault, a fresh controller.
        val judge = ScriptedJudge()
        val second = controller(this, judge = judge)
        second.start(); second.bindSession(account); advanceUntilIdle()
        assertTrue(judge.calls > 0, "it resumed on its own")
        assertFalse(second.view.value.state.screeningPending)
    }

    @Test
    fun `stopping a screening means it doesn't resume`() = runTest(StandardTestDispatcher()) {
        val c = controller(this, judge = ScriptedJudge(ModelFault.QUOTA))
        rosa(c)
        c.runScreening(); advanceTimeBy(1_000)
        c.cancelScreening(); advanceUntilIdle()
        assertFalse(c.view.value.state.screeningPending)
        assertNull(c.view.value.screening.paused)
    }

    // ---------- TRI-06 ----------

    @Test
    fun `a new trial list re-screens in the background and notifies only when a saved or possible study changed`() = runTest(StandardTestDispatcher()) {
        val bundle = Bundle(3, Files.programs)
        val c = controller(this, trials = bundle)
        rosa(c)
        val groups = c.view.value.insights!!.results.trials.associate { it.nctId to it.group }
        val possible = groups.entries.firstOrNull { it.value == Group.POSSIBLE_MATCH }?.key ?: groups.keys.first()
        c.toggleSaved(possible); advanceUntilIdle()
        // Same list again: nothing to say.
        bundle.updated = false
        assertFalse(c.backgroundSync())
        // A new list where the saved study gained an exclusion that fails for Rosa.
        bundle.version = 4; bundle.updated = true
        bundle.programs = Files.programs.map { p ->
            if (p.nctId != possible) p else p.copy(hard = p.hard + p.hard.first().copy(id = "x-new", kind = app.inclusion.domain.engine.CriterionKind.EXCLUSION, predicate = app.inclusion.domain.engine.Predicate("exists", fact = "primary_cancer")))
        }
        assertTrue(c.backgroundSync())
        val s = c.view.value.state
        assertEquals(4, s.lastBundleVersion)
        assertEquals(groups[possible], s.previousGroups?.get(possible), "the old group is kept for the before/after view")
        // Opted out: never notifies.
        c.setWatch(false)
        bundle.version = 5
        assertFalse(c.backgroundSync())
    }

    @Test
    fun `watch notifications follow the C2 rule`() {
        val prev = mapOf("A" to Group.POSSIBLE_MATCH, "B" to Group.NOT_A_MATCH, "C" to Group.NEEDS_CONVERSATION)
        assertFalse(watchNotifies(prev, prev, emptyList()))
        assertTrue(watchNotifies(prev, prev + ("A" to Group.NEEDS_CONVERSATION), emptyList()), "a possible study changed")
        assertTrue(watchNotifies(prev, prev + ("C" to Group.NOT_A_MATCH), listOf("C")), "a saved study changed")
        assertFalse(watchNotifies(prev, prev + ("C" to Group.NOT_A_MATCH), emptyList()), "an unsaved, not-possible study")
        assertTrue(watchNotifies(prev, prev + ("D" to Group.POSSIBLE_MATCH), emptyList()), "a new possible match")
        assertFalse(watchNotifies(null, prev, listOf("A")), "no earlier screening")
    }

    // ---------- REC-12 / TRI-10: device only ----------

    @Test
    fun `interview answers are read on the device only, with form fallback`() = runTest(StandardTestDispatcher()) {
        val device = FakeDevice()
        device.reply = { """{"value":"LOW","quote":"HER2 1+"}""" }
        val c = controller(this, device = device)
        c.start(); c.bindSession(account); advanceUntilIdle()
        val r = c.readInterviewAnswer("her2_status", "My report says HER2 1+ and ER 90%.")
        assertIs<InterviewOutcome.Understood>(r)
        assertEquals(RawValue.Text("LOW"), r.reading.value)
        assertTrue(device.texts.single().contains("HER2 1+"))
        c.answerInterview("her2_status", FactInput(r.reading.value), r.reading.quote); advanceUntilIdle()
        val f = c.view.value.state.facts.getValue("her2_status")
        assertEquals(FactStatus.CONFIRMED, f.status)
        assertEquals("HER2 1+", f.source.quote)
        // An invented quote is refused.
        device.reply = { """{"value":"POSITIVE","quote":"HER2 3+"}""" }
        assertEquals(InterviewOutcome.NotUnderstood, c.readInterviewAnswer("her2_status", "My report says HER2 1+."))
        // No model, or the switch off: the form still works.
        assertEquals(InterviewOutcome.TurnedOff, controller(this, device = device, config = AppConfig(features = mapOf(Feature.INTERVIEW_MODEL to false))).also { it.start(); it.bindSession(account); advanceUntilIdle() }.readInterviewAnswer("her2_status", "HER2 1+"))
        device.availability = ModelAvailability.DOWNLOADABLE
        assertEquals(InterviewOutcome.Unavailable, c.readInterviewAnswer("her2_status", "HER2 1+"))
    }

    @Test
    fun `trial questions are answered on the device from cited public sentences`() = runTest(StandardTestDispatcher()) {
        val device = FakeDevice()
        val c = controller(this, device = device)
        c.start(); c.bindSession(account); advanceUntilIdle()
        val p = Files.programs.first()
        device.reply = { """{"found":true,"answer":"The listing names this.","cites":["S1"]}""" }
        val a = c.askTrial(p.nctId, "What is this study called?")
        assertIs<QaResult.Answer>(a)
        assertEquals(p.title, a.cites.single().text)
        assertTrue(device.texts.single().contains("What is this study called?"))
        device.reply = { """{"found":true,"answer":"You are eligible.","cites":["S1"]}""" }
        assertEquals(QaResult.NotFound, c.askTrial(p.nctId, "Can I join?"))
        assertEquals(QaResult.Empty, c.askTrial(p.nctId, " "))
        device.availability = ModelAvailability.UNAVAILABLE
        assertEquals(QaResult.Unavailable, c.askTrial(p.nctId, "How often are visits?"))
    }

    // ---------- REC-08 ----------

    @Test
    fun `Report Snap keeps only facts whose words are on the photo, and says why when nothing was added`() = runTest(StandardTestDispatcher()) {
        val device = FakeDevice()
        val page = OcrPage(1000, 1400, listOf(OcrLine("SURGICAL PATHOLOGY", Box(10, 10, 500, 40)), OcrLine("HER2 (IHC): 1+", Box(10, 60, 300, 90))))
        var ocrPage: OcrPage? = page
        val ocr = object : TextRecognitionPort { override suspend fun read(image: Phi<Any>) = ocrPage }
        val c = controller(this, device = device, ocr = ocr)
        c.start(); c.bindSession(account); advanceUntilIdle()
        device.imageReply = """{"facts":[{"id":"her2_status","value":"LOW","quote":"HER2 (IHC): 1+"},{"id":"er_status","value":"POSITIVE","quote":"ER 95%"}]}"""
        val r = c.readPhoto(Any(), "Report photo")
        assertIs<Either.Ok<SnapResult>>(r)
        assertEquals(listOf("her2_status"), r.value.findings.map { it.candidate.id })
        assertEquals(listOf(Box(10, 60, 300, 90)), r.value.findings.single().boxes)
        assertTrue("er_status" !in c.view.value.state.facts, "an unseen quote adds nothing")

        device.imageReply = """{"facts":[{"id":"er_status","value":"POSITIVE","quote":"ER 95%"}]}"""
        assertEquals(Either.Err(SnapError.NOT_GROUNDED), c.readPhoto(Any(), "p"))
        device.imageReply = """{"facts":[]}"""
        assertEquals(Either.Err(SnapError.NOTHING_FOUND), c.readPhoto(Any(), "p"))
        ocrPage = OcrPage(10, 10, emptyList())
        assertEquals(Either.Err(SnapError.NO_TEXT), c.readPhoto(Any(), "p"))
        ocrPage = null
        assertEquals(Either.Err(SnapError.IMAGE_UNREADABLE), c.readPhoto(Any(), "p"))
        device.availability = ModelAvailability.DOWNLOADABLE
        assertEquals(Either.Err(SnapError.MODEL_UNAVAILABLE), c.readPhoto(Any(), "p"))
        val off = controller(this, device = FakeDevice(), ocr = ocr, config = AppConfig(features = mapOf(Feature.REPORT_SNAP to false)))
        off.start(); off.bindSession(account); advanceUntilIdle()
        assertEquals(Either.Err(SnapError.TURNED_OFF), off.readPhoto(Any(), "p"))
        val d = controller(this, device = FakeDevice(), ocr = ocr)
        d.start(); d.bindSession(demo); advanceUntilIdle()
        assertEquals(Either.Err(SnapError.DEMO_ONLY), d.readPhoto(Any(), "p"))
    }

    // ---------- REC-14 ----------

    @Test
    fun `each person's facts live in their own vault, and Panic Wipe erases every one`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        rosa(c)
        val mine = c.view.value.state.facts.size
        assertTrue(c.addProfile("Mom")); advanceUntilIdle()
        val mom = c.view.value.profiles.active!!
        assertTrue(c.view.value.state.facts.isEmpty(), "a new person starts empty")
        c.setFactValue("age_years", FactInput(RawValue.Num(74.0))); advanceUntilIdle()
        assertTrue(vaults.containsKey("u1.p.$mom"), "a separate vault")
        c.switchProfile(null); advanceUntilIdle()
        assertEquals(mine, c.view.value.state.facts.size)
        assertTrue("age_years" !in c.view.value.state.facts || c.view.value.state.facts.getValue("age_years").value != RawValue.Num(74.0))
        c.switchProfile(mom); advanceUntilIdle()
        assertEquals(RawValue.Num(74.0), c.view.value.state.facts.getValue("age_years").value)
        assertFalse(c.addProfile("   "), "a name is needed")
        c.wipe(); advanceUntilIdle()
        assertTrue(vaults.getValue("u1.p.$mom").wiped)
        assertTrue(c.view.value.profiles.list.isEmpty())
    }

    @Test
    fun `a demo can't add people`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(demo); advanceUntilIdle()
        assertFalse(c.addProfile("Mom"))
    }

    // ---------- PRV-13 / ECO-04 / ECO-02 ----------

    @Test
    fun `routing counts are sent once per screening, content-free, and only when switched on`() = runTest(StandardTestDispatcher()) {
        val t = RecordingTelemetry()
        val prefs = MemoryPreferences()
        val c = controller(this, telemetry = t, prefs = prefs, judge = ScriptedJudge())
        rosa(c)
        c.runScreening(); advanceUntilIdle()
        assertTrue(t.routing.isEmpty(), "off by default (telemetry_enabled_default = false)")
        c.setTelemetry(true)
        c.loadSample("rosa"); c.confirmAllFacts()
        c.runScreening(); advanceUntilIdle()
        assertTrue(t.routing.isNotEmpty())
        assertEquals(1, t.calls, "one call per screening")
        assertEquals(t.routing.map { it.feature }.distinct(), t.routing.map { it.feature }, "one summary per feature")
        assertTrue(t.impact.isEmpty(), "impact counts are opt-in")
        c.setImpact(true)
        val before = t.routing.size
        c.runScreening(); advanceUntilIdle()
        assertEquals(listOf(ImpactEvent.SCREENING_RUN), t.impact)
        assertEquals(before, t.routing.size, "nothing to report when no model was called")
    }

    @Test
    fun `a demo never counts toward public totals`() = runTest(StandardTestDispatcher()) {
        val t = RecordingTelemetry()
        val prefs = MemoryPreferences().also { it.setBool(PrefKeys.IMPACT, true) }
        val c = controller(this, telemetry = t, prefs = prefs, judge = ScriptedJudge())
        rosa(c, demo)
        c.runScreening(); advanceUntilIdle()
        c.contactTap(); advanceUntilIdle()
        assertTrue(t.impact.isEmpty())
    }

    @Test
    fun `the Pressure Map word is randomized on the device, opt-in, and at most once a week`() = runTest(StandardTestDispatcher()) {
        val sent = ArrayList<String>()
        val port = object : PressurePort {
            override suspend fun send(category: String): PressureSend { sent += category; return PressureSend.SENT }
            override suspend fun totals() = mapOf("PRIOR_TREATMENT" to 60)
        }
        val c = controller(this, pressure = port, judge = ScriptedJudge())
        rosa(c)
        c.runScreening(); advanceUntilIdle()
        assertTrue(sent.isEmpty(), "off by default")
        c.setPressureOptIn(true)
        c.runScreening(); advanceUntilIdle()
        assertEquals(1, sent.size)
        assertTrue(sent.single() in PRESSURE_CATEGORIES)
        c.runScreening(); advanceUntilIdle()
        assertEquals(1, sent.size, "at most once a week")
        assertTrue(c.pressureMap()!!.enough)
    }

    // ---------- MAT-07 ----------

    @Test
    fun `a reminder is scheduled for the day before, and Panic Wipe cancels every reminder`() = runTest(StandardTestDispatcher()) {
        val r = RecordingReminders()
        val c = controller(this, reminders = r)
        rosa(c)
        c.toggleReminder("NCT99000001", "2026-12-03")
        val key = reminderKey(Reminder("NCT99000001", "2026-12-03"))
        assertTrue(key in r.scheduled)
        assertFalse(key.contains("NCT"), "the job store never sees the trial")
        assertTrue(c.view.value.state.reminders.isNotEmpty())
        c.toggleReminder("NCT99000001", "2026-12-03")
        assertTrue(r.scheduled.isEmpty())
        c.toggleReminder("NCT99000001", "2026-11-01")
        assertTrue(r.scheduled.isEmpty(), "a past date is not reminded")
        c.toggleReminder("NCT99000002", "2026-12-24")
        c.wipe(); advanceUntilIdle()
        assertTrue(r.scheduled.isEmpty())
    }
}
