// Adapters for the content-free counters (PRV-13, ECO-04), the Criteria Pressure Map (ECO-02)
// and the Amendment Watch topic (TRI-06). Each is a thin port over the egress module.
package app.inclusion.infra

import app.inclusion.application.ImpactEvent
import app.inclusion.application.PressurePort
import app.inclusion.application.PressureSend
import app.inclusion.application.PushPort
import app.inclusion.application.RoutingEvent
import app.inclusion.application.TelemetryPort
import app.inclusion.application.PRESSURE_METHOD
import app.inclusion.infra.egress.Callables
import app.inclusion.infra.egress.CloudStore
import app.inclusion.infra.egress.Topics

class FunctionsTelemetry(private val callables: Callables) : TelemetryPort {
    override suspend fun routing(events: List<RoutingEvent>) = callables.routingTelemetry(events)
    override suspend fun impact(event: ImpactEvent) = callables.impactCount(event)
}

class FunctionsPressure(private val callables: Callables, private val store: CloudStore) : PressurePort {
    override suspend fun send(category: String): PressureSend = callables.pressureReport(category, PRESSURE_METHOD)
    override suspend fun totals(): Map<String, Int>? = store.pressureTotals(PRESSURE_METHOD)
}

class TopicPush(private val topics: Topics) : PushPort {
    override suspend fun subscribe() = topics.subscribe()
    override suspend fun unsubscribe() = topics.unsubscribe()
}
