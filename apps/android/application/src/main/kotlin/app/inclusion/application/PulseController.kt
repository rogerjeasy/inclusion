// Daily Pulse on Android (mirror apps/web/src/application/pulse/PulseProvider.tsx). Check-ins live
// in the patient's encrypted vault record; the free text is read ONLY_ON_DEVICE through the device
// model port; red/amber/green comes from the deterministic engine over triage-program-1. The model
// never triages.
package app.inclusion.application

import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.addDays
import app.inclusion.domain.engine.formatIsoDate
import app.inclusion.domain.engine.parseIsoDate
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.pulse.AgendaContribution
import app.inclusion.domain.pulse.CheckIn
import app.inclusion.domain.pulse.DriftProposal
import app.inclusion.domain.pulse.PulseItem
import app.inclusion.domain.pulse.Ratings
import app.inclusion.domain.pulse.StoredTriage
import app.inclusion.domain.pulse.SymptomStory
import app.inclusion.domain.pulse.TriageLevel
import app.inclusion.domain.pulse.TriageProgram
import app.inclusion.domain.pulse.TriageProgramJson
import app.inclusion.domain.pulse.TriageResult
import app.inclusion.domain.pulse.driftProposals
import app.inclusion.domain.pulse.mergeItems
import app.inclusion.domain.pulse.pulseAgendaItems
import app.inclusion.domain.pulse.symptomStory
import app.inclusion.domain.pulse.triage
import app.inclusion.records.FactStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn

data class PulseView(
    val ready: Boolean = false,
    val isDemo: Boolean = false,
    val today: String = "",
    val program: TriageProgram,
    val state: PulseState = PulseState(),
    val todayCheckIn: CheckIn? = null,
    /** Today's triage, once today's check-in is saved. */
    val result: TriageResult? = null,
    val story: SymptomStory? = null,
    val drift: List<DriftProposal> = emptyList(),
    val agenda: List<AgendaContribution> = emptyList(),
    /** Tiring days in a row, when the visit agenda asks about daily activity (else null). */
    val activityDays: Int? = null,
)

data class CheckInDraft(val ratings: Ratings, val temperatureC: Double? = null, val note: String? = null, val items: List<PulseItem> = emptyList(), val weightKg: Double? = null)

data class TextReading(val items: List<PulseItem>, val rejected: Int, val temperature: TemperatureReading?, val model: Boolean)

/** The daily reminder (WorkManager on Android): only an opaque key and a time reach the system. */
interface PulseReminderPort {
    fun scheduleDaily(hour: Int, minute: Int)
    fun cancel()
}

class PulseController(
    private val patient: PatientController,
    private val device: DeviceModelPort,
    private val clock: Clock,
    private val shipped: TriageProgram,
    scope: CoroutineScope,
    private val reminders: PulseReminderPort? = null,
    /** Reads the triage program in the loaded bundle, when one is published (unvalidated). */
    private val bundledSource: (suspend () -> kotlinx.serialization.json.JsonElement?)? = null,
) {
    private val bundled = MutableStateFlow<kotlinx.serialization.json.JsonElement?>(null)

    private fun program(): TriageProgram = TriageProgramJson.newest(shipped, bundled.value)

    /** Picks up a newer triage program from the trial bundle (after a sync); invalid ones are ignored. */
    suspend fun refreshProgram() {
        bundled.value = runCatching { bundledSource?.invoke() }.getOrNull()
    }

    private fun compute(v: PatientView): PulseView {
        val program = program()
        val pulse = PulseJson.decode(v.state.pulse)
        val today = v.today.ifEmpty { clock.today() }
        val todayCheckIn = pulse.checkins.firstOrNull { it.date == today }
        val ecog = v.state.facts["ecog"]?.takeIf { it.status == FactStatus.CONFIRMED }?.candidate?.value
        val current = (ecog as? RawValue.Num)?.value?.toInt()
        val agenda = pulseAgendaItems(pulse.checkins, today)
        return PulseView(
            ready = v.ready,
            isDemo = v.isDemo,
            today = today,
            program = program,
            state = pulse,
            todayCheckIn = todayCheckIn,
            result = todayCheckIn?.let { triage(program, pulse.checkins, today) },
            story = symptomStory(pulse.checkins, today),
            drift = driftProposals(pulse.checkins, today, current).filter { p ->
                pulse.dismissed.none { it.fact == p.fact && it.value == p.value && it.until >= today }
            },
            agenda = agenda,
            activityDays = (agenda.firstOrNull { it.id == "pulse-activity" }?.params?.get("days") as? Int),
        )
    }

    val view: StateFlow<PulseView> =
        combine(patient.view, bundled) { v, _ -> compute(v) }.stateIn(scope, SharingStarted.Eagerly, compute(patient.view.value))

    private fun change(f: (PulseState) -> PulseState) = patient.updatePulse { raw -> PulseJson.encode(f(PulseJson.decode(raw))) }

    /** Demo: each synthetic patient brings a few days of synthetic check-ins, once per instance. */
    fun seedDemoIfNeeded() {
        val v = patient.view.value
        val id = v.state.sampleId ?: return
        if (!v.ready || !v.isDemo || PulseJson.decode(v.state.pulse).seededFrom == id) return
        val seed = samplePulse(id, clock.today(), program())
        change { p ->
            seed.copy(
                checkins = (seed.checkins.filter { c -> p.checkins.none { it.date == c.date } } + p.checkins).sortedBy { it.date },
                clinic = p.clinic ?: seed.clinic,
                reminder = p.reminder ?: seed.reminder,
            )
        }
    }

    /** Reads the person's words on the device. Null: nothing found. */
    suspend fun readText(raw: String): TextReading? {
        val text = cleanPulseText(raw)
        if (text.isEmpty()) return null
        val temperature = readTemperature(text)
        var reading = PulseReading(emptyList(), 0)
        var model = false
        if (device.availability() == ModelAvailability.AVAILABLE) {
            runCatching { device.readText(phi(pulseTextPrompt(text))) }.getOrNull()?.let {
                reading = validatePulseText(it, text)
                model = true
            }
        }
        if (reading.items.isEmpty() && temperature == null) return null
        return TextReading(reading.items, reading.rejected, temperature, model)
    }

    fun save(draft: CheckInDraft): TriageResult {
        val today = clock.today()
        val base = CheckIn(
            date = today,
            at = clock.nowIso(),
            ratings = mergeItems(draft.ratings, draft.items),
            temperatureC = draft.temperatureC,
            note = draft.note?.trim()?.takeIf { it.isNotEmpty() },
            items = draft.items,
            weightKg = draft.weightKg,
        )
        val program = program()
        val others = PulseJson.decode(patient.view.value.state.pulse).checkins.filter { it.date != today }
        val r = triage(program, others + base, today)
        change { upsertCheckIn(it, base.copy(triage = StoredTriage(r.level, r.fired.map { f -> f.id }, r.revision))) }
        if (r.level == TriageLevel.RED) onRedFlag?.invoke()
        return r
    }

    /**
     * Called once when a newly saved check-in triages RED (Hearth wires it to one quiet circle alert).
     * It carries nothing about the check-in: the circle shows only "{name} may need a call".
     */
    var onRedFlag: (() -> Unit)? = null

    fun setClinic(name: String, afterHours: String, daytime: String): Boolean {
        val after = cleanPhone(afterHours) ?: return false
        val day = if (daytime.isBlank()) null else cleanPhone(daytime) ?: return false
        change { it.copy(clinic = ClinicContact(name.trim().take(80).ifEmpty { null }, after, day)) }
        return true
    }

    fun setReminder(enabled: Boolean, time: String = view.value.state.reminder?.time ?: DEFAULT_REMINDER_TIME) {
        val t = if (validTime(time)) time else DEFAULT_REMINDER_TIME
        change { it.copy(reminder = PulseReminder(enabled, t)) }
        val (h, m) = reminderTime(t) ?: (19 to 0)
        if (enabled) reminders?.scheduleDaily(h, m) else reminders?.cancel()
    }

    fun confirmDrift(p: DriftProposal) = patient.answerInterview("ecog", FactInput(RawValue.of(p.value), observedAt = clock.today()))

    fun dismissDrift(p: DriftProposal) {
        val today = clock.today()
        val until = parseIsoDate(today)?.let { formatIsoDate(addDays(it, 7)) } ?: today
        change { s -> s.copy(dismissed = s.dismissed.filter { it.until >= today } + DriftDismissal(p.fact, p.value, until)) }
    }
}
