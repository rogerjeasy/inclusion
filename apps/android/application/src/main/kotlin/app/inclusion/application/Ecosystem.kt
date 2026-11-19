// Content-free routing telemetry (PRV-13) and anonymous impact counters (ECO-04), contract C5. Both
// increment aggregate counters on the server and nothing per event is stored. The device keeps a
// small buffer of routing events and sends a summary at most once per screening; impact counts
// are opt-in (off by default) and never sent from a demo. Neither ever carries a prompt, a fact, a
// trial ID or a timestamp: the payload types below have no field that could hold one.
package app.inclusion.application

enum class TelemetryFeature(val wire: String) { JUDGE("judge"), LENS("lens"), SNAP("snap"), INTERVIEW("interview"), QA("qa") }

enum class TelemetryRoute(val wire: String) { ON_DEVICE("ON_DEVICE"), IN_CLOUD("IN_CLOUD"), RULES_ONLY("RULES_ONLY") }

enum class TelemetryFallback(val wire: String) {
    NONE("none"), TIMEOUT("timeout"), BUSY("busy"), QUOTA("quota"), MALFORMED("malformed"),
    UNAVAILABLE("unavailable"), DISABLED("disabled"), ERROR("error"),
}

enum class TelemetryAvailability(val wire: String) {
    AVAILABLE("available"), DOWNLOADABLE("downloadable"), DOWNLOADING("downloading"), UNAVAILABLE("unavailable"), UNKNOWN("unknown"),
}

fun ModelAvailability?.telemetry(): TelemetryAvailability = when (this) {
    ModelAvailability.AVAILABLE -> TelemetryAvailability.AVAILABLE
    ModelAvailability.DOWNLOADABLE -> TelemetryAvailability.DOWNLOADABLE
    ModelAvailability.DOWNLOADING -> TelemetryAvailability.DOWNLOADING
    ModelAvailability.UNAVAILABLE, ModelAvailability.UNSUPPORTED -> TelemetryAvailability.UNAVAILABLE
    null -> TelemetryAvailability.UNKNOWN
}

fun ModelFault?.telemetry(): TelemetryFallback = when (this) {
    null -> TelemetryFallback.NONE
    ModelFault.TIMEOUT -> TelemetryFallback.TIMEOUT
    ModelFault.BUSY -> TelemetryFallback.BUSY
    ModelFault.QUOTA, ModelFault.BATTERY, ModelFault.BACKGROUND -> TelemetryFallback.QUOTA
    ModelFault.UNAVAILABLE -> TelemetryFallback.UNAVAILABLE
    ModelFault.ERROR -> TelemetryFallback.ERROR
}

/** One routing event, exactly the routingTelemetry callable's input (C5). */
data class RoutingEvent(
    val feature: TelemetryFeature,
    val route: TelemetryRoute,
    val availability: TelemetryAvailability,
    val latencyMs: Long,
    val fallback: TelemetryFallback,
)

enum class ImpactEvent(val wire: String) { SCREENING_RUN("screening_run"), BRIEF_SHARED("brief_shared"), CONTACT_TAP("contact_tap") }

/** The two callables (infra sends them through the egress module and records each in the ledger). */
interface TelemetryPort {
    /** One call per screening: the batch `{ events: [...] }` the callable accepts (at most 20). */
    suspend fun routing(events: List<RoutingEvent>)
    suspend fun impact(event: ImpactEvent)
}

/**
 * Batches routing events: at most one summary per feature, sent once per screening. A summary
 * takes the route most calls took, the median latency and the most common fallback (if any).
 */
class RoutingBuffer(private val max: Int = 200) {
    private val events = ArrayList<RoutingEvent>()

    @Synchronized fun add(e: RoutingEvent) { if (events.size < max) events += e }

    @Synchronized fun drain(): List<RoutingEvent> {
        val out = summarize(events)
        events.clear()
        return out
    }

    companion object {
        fun summarize(events: List<RoutingEvent>): List<RoutingEvent> = events.groupBy { it.feature }.map { (feature, list) ->
            fun <T> mode(xs: List<T>): T = xs.groupingBy { it }.eachCount().entries.maxWith(compareBy<Map.Entry<T, Int>> { it.value }).key
            val latencies = list.map { it.latencyMs }.sorted()
            val faults = list.map { it.fallback }.filter { it != TelemetryFallback.NONE }
            RoutingEvent(
                feature = feature,
                route = mode(list.map { it.route }),
                availability = list.last().availability,
                latencyMs = latencies[latencies.size / 2].coerceAtLeast(0),
                fallback = if (faults.isEmpty()) TelemetryFallback.NONE else mode(faults),
            )
        }.sortedBy { it.feature.ordinal }
    }
}

// ---------- Criteria Pressure Map (ECO-02) ----------

enum class PressureSend { SENT, TOO_SOON, FAILED }

interface PressurePort {
    /** Sends one category the device already randomized. */
    suspend fun send(category: String): PressureSend

    /** The public totals (the same for everyone), or null when they can't be loaded. */
    suspend fun totals(): Map<String, Int>?
}

// ---------- Amendment Watch topic (TRI-06) ----------

/** The one Cloud Messaging topic every device shares (contract C2). */
interface PushPort {
    suspend fun subscribe()
    suspend fun unsubscribe()
}

// ---------- Local reminders (MAT-07) ----------

/**
 * Schedules the quiet "may be possible from tomorrow" reminder on this device. Only the opaque
 * [key] and a time reach the system's job store: never the trial, the date or anything medical.
 */
interface RemindersPort {
    fun schedule(key: String, fireAtEpochMs: Long)
    fun cancel(key: String)
    fun cancelAll()
}

// ---------- On-device text recognition (REC-08) ----------

/** Reads the text on a photo, on this device (no network). Null when it can't read the photo. */
interface TextRecognitionPort {
    suspend fun read(image: Phi<Any>): app.inclusion.records.OcrPage?
}

// ---------- Device preferences (not health data, AGENTS.md §5.7) ----------

/** Small on-device settings: opt-ins and the app lock. Never health data, never uploaded. */
interface PreferencesPort {
    fun bool(key: String): Boolean?
    fun setBool(key: String, value: Boolean?)
}

object PrefKeys {
    const val TELEMETRY = "telemetry_opt_in"
    const val IMPACT = "impact_opt_in"
    const val WATCH = "amendment_watch"
    const val APP_LOCK = "app_lock"
}

class MemoryPreferences : PreferencesPort {
    private val map = HashMap<String, Boolean>()
    override fun bool(key: String) = map[key]
    override fun setBool(key: String, value: Boolean?) { if (value == null) map.remove(key) else map[key] = value }
}
