// Cloud Functions callables, each with a single-use App Check token (the functions consume it).
// Payloads are built here from closed enums and bounded numbers only: there is no field that could
// carry a prompt, a fact, a trial ID or a timestamp (contract C5).
package app.inclusion.infra.egress

import app.inclusion.application.DataClass
import app.inclusion.application.ImpactEvent
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.PressureSend
import app.inclusion.application.RoutingEvent
import com.google.firebase.FirebaseApp
import com.google.firebase.functions.FirebaseFunctions
import com.google.firebase.functions.FirebaseFunctionsException
import com.google.firebase.functions.HttpsCallableOptions
import kotlinx.coroutines.tasks.await

/** The routingTelemetry payload (C5): the platform is always "android". */
internal fun routingPayload(e: RoutingEvent): Map<String, Any> = mapOf(
    "platform" to "android",
    "feature" to e.feature.wire,
    "route" to e.route.wire,
    "availability" to e.availability.wire,
    "latencyMs" to e.latencyMs.coerceIn(0, 600_000),
    "fallback" to e.fallback.wire,
)

internal fun impactPayload(e: ImpactEvent): Map<String, Any> = mapOf("event" to e.wire)

class Callables(app: FirebaseApp, private val ledger: LedgerPort) {
    private val functions by lazy { FirebaseFunctions.getInstance(app, "us-central1") }
    private val options = HttpsCallableOptions.Builder().setLimitedUseAppCheckTokens(true).build()

    private suspend fun call(name: String, payload: Map<String, Any>) {
        functions.getHttpsCallable(name, options).call(payload).await()
    }

    /** Content-free: recorded as Public, carrying no patient data. One call carries a screening's batch. */
    suspend fun routingTelemetry(events: List<RoutingEvent>) {
        if (events.isEmpty()) return
        val payload = mapOf("events" to events.take(20).map(::routingPayload))
        ledger.record(NewLedgerEntry(Hosts.FUNCTIONS, LedgerPurpose.ROUTING_TELEMETRY, payload.toString().length.toLong(), 0, DataClass.PUBLIC, false))
        call("routingTelemetry", payload)
    }

    suspend fun impactCount(e: ImpactEvent) {
        val payload = impactPayload(e)
        ledger.record(NewLedgerEntry(Hosts.FUNCTIONS, LedgerPurpose.IMPACT_COUNT, payload.toString().length.toLong(), 0, DataClass.PUBLIC, false))
        call("impactCount", payload)
    }

    /**
     * One category the device already randomized (local differential privacy). Recorded as
     * de-identified data about the patient, honestly, although no single report can be trusted.
     */
    suspend fun pressureReport(category: String, method: String): PressureSend {
        val payload = mapOf("category" to category, "method" to method)
        ledger.record(NewLedgerEntry(Hosts.FUNCTIONS, LedgerPurpose.PRESSURE_REPORT, payload.toString().length.toLong(), 0, DataClass.DEIDENTIFIED, true))
        return try {
            call("pressureReport", payload)
            PressureSend.SENT
        } catch (e: FirebaseFunctionsException) {
            if (e.code == FirebaseFunctionsException.Code.RESOURCE_EXHAUSTED) PressureSend.TOO_SOON else PressureSend.FAILED
        } catch (_: Exception) {
            PressureSend.FAILED
        }
    }
}
