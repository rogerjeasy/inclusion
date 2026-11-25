package app.inclusion.application

import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.pulse.TriageLevel
import app.inclusion.domain.pulse.TriageProgramJson
import app.inclusion.records.FactStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class PulseControllerTest {
    private val clock = object : Clock {
        override fun nowIso() = "2026-11-21T18:00:00Z"
        override fun today() = "2026-11-21"
    }
    private val program = assertNotNull(TriageProgramJson.parse(Json.parseToJsonElement(Files.text("records/triage-program-1.json"))))
    private val rosa = "mouth sores, can't eat much, felt hot last night 38.4"

    private class Device(var reply: String?) : DeviceModelPort {
        val prompts = ArrayList<String>()
        override suspend fun availability() = if (reply == null) ModelAvailability.UNAVAILABLE else ModelAvailability.AVAILABLE
        override suspend fun download(onProgress: (Long) -> Unit) = availability()
        override suspend fun readText(prompt: Phi<String>): String { prompts += prompt.readOnDevice { it }; return reply ?: error("no model") }
        override suspend fun readImage(prompt: String, image: Phi<Any>) = error("unused")
    }

    private class Reminders : PulseReminderPort {
        var scheduled: Pair<Int, Int>? = null
        override fun scheduleDaily(hour: Int, minute: Int) { scheduled = hour to minute }
        override fun cancel() { scheduled = null }
    }

    private fun pair(scope: TestScope, device: Device, reminders: Reminders = Reminders()): Pair<PatientController, PulseController> {
        val vaults = HashMap<String, MemoryVault>()
        val services = PatientServices(
            openVault = { uid -> vaults.getOrPut(uid) { MemoryVault() } },
            ledger = MemoryLedger(),
            trials = object : TrialsPort {
                override suspend fun sync() = TrialsSync.Ready(InstalledBundle(3, "a".repeat(64), 0, "oncology-us", "2026-11-14T00:00:00Z"), true, false)
                override suspend fun programs() = emptyList<app.inclusion.domain.engine.CriteriaProgram>()
                override suspend fun demoPack(bundleVersion: Int) = null
            },
            judge = FakeJudge(),
            device = device,
            relay = FakeRelay(),
            reports = object : ReportsPort { override suspend fun send(nctId: String, category: ReportCategory, comment: String?) {} },
            config = object : ConfigPort {
                override fun cloudBackupEnabled() = true
                override fun shortlistSize() = 30
                override suspend fun refresh() {}
            },
            data = Files.data,
            clock = clock,
        )
        val ctx = CoroutineScope(StandardTestDispatcher(scope.testScheduler) + SupervisorJob())
        val patient = PatientController(services, ctx)
        return patient to PulseController(patient, device, clock, program, ctx, reminders)
    }

    @Test
    fun `free text is read on the device, quote-checked, and the fever is RED by the rules`() = runTest(StandardTestDispatcher()) {
        val device = Device("""{"items":[{"symptom":"mouth_sores","attribute":"severity","value":2,"quote":"mouth sores"},{"symptom":"fatigue","attribute":"severity","value":3,"quote":"exhausted"}]}""")
        val (patient, pulse) = pair(this, device)
        patient.start(); patient.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        val reading = assertNotNull(pulse.readText(rosa))
        assertTrue(device.prompts.single().contains(rosa))
        assertEquals(listOf("mouth_sores"), reading.items.map { it.symptom }, "the invented quote was dropped")
        assertEquals(1, reading.rejected)
        assertEquals(38.4, reading.temperature?.celsius)
        val r = pulse.save(CheckInDraft(emptyMap(), reading.temperature?.celsius, rosa, reading.items))
        assertEquals(TriageLevel.RED, r.level)
        assertEquals(listOf("fever", "mouth-sore"), r.fired.map { it.id })
        advanceUntilIdle()
        val saved = PulseJson.decode(patient.view.value.state.pulse).checkins.single()
        assertEquals(TriageLevel.RED, saved.triage?.level)
        assertEquals(TriageLevel.RED, pulse.view.value.result?.level)
    }

    @Test
    fun `a red check-in calls the red-flag hook once, an ordinary one does not`() = runTest(StandardTestDispatcher()) {
        val (patient, pulse) = pair(this, Device(null))
        patient.start(); patient.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        var flags = 0
        pulse.onRedFlag = { flags++ }
        pulse.save(CheckInDraft(emptyMap(), 36.8, null, emptyList()))
        assertEquals(0, flags)
        pulse.save(CheckInDraft(emptyMap(), 38.4, null, emptyList()))
        assertEquals(1, flags)
    }

    @Test
    fun `without a model only the temperature rule reads the words`() = runTest(StandardTestDispatcher()) {
        val (patient, pulse) = pair(this, Device(null))
        patient.start(); patient.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        val reading = assertNotNull(pulse.readText("felt hot, 101.2F"))
        assertEquals(false, reading.model)
        assertEquals(38.4, reading.temperature?.celsius)
        assertNull(pulse.readText("feeling ok"))
    }

    @Test
    fun `the clinic number, the reminder and an ECOG proposal for the demo's Rosa`() = runTest(StandardTestDispatcher()) {
        val reminders = Reminders()
        val (patient, pulse) = pair(this, Device(null), reminders)
        patient.start(); patient.bindSession(SessionUser("demo-1", anonymous = true)); advanceUntilIdle()
        patient.loadSample("rosa"); advanceUntilIdle()
        patient.confirmAllFacts(); advanceUntilIdle()
        pulse.seedDemoIfNeeded(); advanceUntilIdle()
        val v = pulse.view.value
        assertEquals(6, v.state.checkins.size)
        assertEquals(TriageLevel.RED, v.state.checkins.last().triage?.level)
        assertEquals("(555) 010-0142", v.state.clinic?.afterHours)
        val proposal = v.drift.single()
        assertEquals(2, proposal.value)
        assertTrue(v.agenda.first().id == "pulse-fever")

        pulse.confirmDrift(proposal); advanceUntilIdle()
        val ecog = patient.view.value.state.facts.getValue("ecog")
        assertEquals(FactStatus.CONFIRMED, ecog.status)
        assertEquals(RawValue.of(2), ecog.candidate.value)
        assertTrue(pulse.view.value.drift.isEmpty())

        assertEquals(false, pulse.setClinic("", "call me", ""))
        assertTrue(pulse.setClinic("My clinic", "+1 555 010 0199", "")); advanceUntilIdle()
        assertEquals("+1 555 010 0199", pulse.view.value.state.clinic?.afterHours)

        pulse.setReminder(true, "07:30"); advanceUntilIdle()
        assertEquals(7 to 30, reminders.scheduled)
        pulse.setReminder(false); advanceUntilIdle()
        assertNull(reminders.scheduled)
    }

    @Test
    fun `chills bring the program's self-care tips, a run of tiring days the activity line`() = runTest(StandardTestDispatcher()) {
        val (patient, pulse) = pair(this, Device(null))
        patient.start(); patient.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        val r = pulse.save(CheckInDraft(mapOf("chills" to mapOf("frequency" to 1), "fatigue" to mapOf("severity" to 2))))
        assertEquals(TriageLevel.AMBER, r.level)
        assertEquals(listOf("take-temperature", "keep-numbers"), r.tips.map { it.id })
        assertEquals("cdc-fever", r.tips.first().cites.single().source)
        advanceUntilIdle()
        assertNull(pulse.view.value.activityDays, "one tiring day is not a run")
        val earlier = PulseJson.decode(patient.view.value.state.pulse).let { s ->
            s.copy(checkins = listOf("2026-11-19", "2026-11-20").map { d -> app.inclusion.domain.pulse.CheckIn(d, "${d}T19:00:00Z", mapOf("fatigue" to mapOf("severity" to 2))) } + s.checkins)
        }
        patient.updatePulse { PulseJson.encode(earlier) }; advanceUntilIdle()
        assertEquals(3, pulse.view.value.activityDays)
    }

    @Test
    fun `a weight is saved in kg, and 10 percent lost over 30 days goes on the agenda`() = runTest(StandardTestDispatcher()) {
        val (patient, pulse) = pair(this, Device(null))
        patient.start(); patient.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        val first = app.inclusion.domain.pulse.CheckIn("2026-11-01", "2026-11-01T19:00:00Z", emptyMap(), weightKg = 70.0)
        patient.updatePulse { PulseJson.encode(PulseState(listOf(first))) }; advanceUntilIdle()
        pulse.save(CheckInDraft(emptyMap(), weightKg = 63.0)); advanceUntilIdle()
        assertEquals(63.0, PulseJson.decode(patient.view.value.state.pulse).checkins.last().weightKg)
        val item = pulse.view.value.agenda.first { it.id == "pulse-weight" }
        assertEquals(2, item.urgency)
        assertEquals(10.0, item.params["percent"])
    }

    @Test
    fun `the pulse record keeps the web's JSON shape`() {
        val s = samplePulse("mei", "2026-11-21", program)
        assertEquals(s, PulseJson.decode(PulseJson.encode(s)))
        val weighed = s.copy(checkins = s.checkins.map { it.copy(weightKg = 61.3) })
        assertEquals(weighed, PulseJson.decode(PulseJson.encode(weighed)))
        assertEquals(null, PulseJson.decode(PulseJson.encode(s.copy(checkins = s.checkins.map { it.copy(weightKg = 900.0) }))).checkins.first().weightKg)
        assertEquals(listOf("diarrhea-lasting", "diarrhea"), s.checkins.last().triage?.rules)
        assertEquals("(555) 010-0142", cleanPhone(" (555) 010-0142 "))
        assertNull(cleanPhone("12"))
        assertEquals(38.1, readTemperature("38,1 °C")?.celsius)
        assertNull(readTemperature("slept 12 hours, walked 200 steps"))
    }
}
