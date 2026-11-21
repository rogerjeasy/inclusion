// The Visit Loop agenda's feeds from Daily Pulse and Results Before the Call (the same contributors
// as the web's application/patient/agendaContributors.ts).
package app.inclusion.application

import app.inclusion.domain.pulse.pulseAgendaItems
import kotlinx.serialization.json.JsonPrimitive
import app.inclusion.domain.pulse.AgendaContribution as PulseAgendaItem

/** Daily Pulse: the last two weeks of check-ins (red flags, amber symptoms, activity drift). */
val dailyPulseAgenda: AgendaContributor = { ctx ->
    pulseAgendaItems(PulseJson.decode(ctx.state.pulse).checkins, ctx.today).mapNotNull { it.toAgenda() }
}

/** Results Before the Call: held, unread and question-worthy results, and the doors they moved. */
fun resultsAgenda(results: () -> ResultsController): AgendaContributor = { ctx -> results().agenda(ctx.state) }

/** A Pulse item in Visit Loop's shape: numbers stay numbers, everything else is text. */
internal fun PulseAgendaItem.toAgenda(): AgendaContribution? {
    val k = AgendaKind.of(kind) ?: return null
    return AgendaContribution(
        id, k, urgency.coerceIn(0, 3), messageKey,
        params.mapValues { (_, v) -> if (v is Number) JsonPrimitive(v) else JsonPrimitive(v.toString()) },
        sourceRef,
    )
}
