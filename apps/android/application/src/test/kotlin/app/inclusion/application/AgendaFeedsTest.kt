package app.inclusion.application

import app.inclusion.domain.pulse.TriageProgramJson
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** The visit agenda hears from Daily Pulse (the same contributor as the web's agendaContributors). */
class AgendaFeedsTest {
    private val program = assertNotNull(TriageProgramJson.parse(Json.parseToJsonElement(Files.text("records/triage-program-1.json"))))
    private val today = "2026-11-21"

    @Test fun `Rosa's fever red flag reaches the agenda as a symptom to call about`() {
        val state = PatientState(pulse = PulseJson.encode(samplePulse("rosa", today, program)))
        val items = dailyPulseAgenda(AgendaContext(state, null, today))
        assertTrue(items.any { it.kind == AgendaKind.SYMPTOM && it.urgency == 3 })
    }

    @Test fun `no check-ins add nothing`() {
        assertTrue(dailyPulseAgenda(AgendaContext(PatientState(), null, today)).isEmpty())
    }

    @Test fun `the default contributors include Daily Pulse`() {
        assertTrue(AgendaContributors.all.contains(dailyPulseAgenda))
    }
}
