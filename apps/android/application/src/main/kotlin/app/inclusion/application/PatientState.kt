// The patient's private state on this device (mirror apps/web/src/application/patient/state.ts).
// Stored only in the vault, encrypted, in the same JSON shape as the web.
package app.inclusion.application

import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.Verdict
import app.inclusion.domain.engine.Verdicts
import app.inclusion.records.FactStore
import app.inclusion.records.RecordsJson
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import java.time.Instant

data class TravelProfile(val zip: String, val radiusKm: Int, val lat: Double, val lon: Double)

enum class SourceKind { SAMPLE, FILE, PORTAL, NOTE, PHOTO, CARE_TEAM }

data class SourceRecord(val kind: SourceKind, val label: String, val at: String, val facts: Int)

data class SharedBrief(val id: String, val key: String, val createdAt: String, val expiresAt: String, val reviewedAt: String? = null)

/** A trial whose group changed after a new trial list (Amendment Watch, TRI-06). from = null: new. */
data class WatchChange(val nctId: String, val from: Group?, val to: Group, val bundleVersion: Int, val at: String)

/** A local reminder for a date in Coming up (MAT-07): it fires the day before [date]. */
data class Reminder(val nctId: String, val date: String)

/** The reminder's opaque scheduler key: the system's job store never holds the trial or date. */
fun reminderKey(r: Reminder): String = "reminder-" + Integer.toHexString("${r.nctId}|${r.date}".hashCode())

data class ScreeningRecord(val at: String, val trials: Int, val judgedOnDevice: Int, val judgedInCloud: Int, val unknown: Int, val bundleVersion: Int?)

data class PatientState(
    val facts: FactStore = emptyMap(),
    val travel: TravelProfile? = null,
    val privacy: PrivacyMode = PrivacyMode.DEVICE_ONLY,
    val cloudConsentAt: String? = null,
    val verdicts: Verdicts = emptyMap(),
    /** Where each verdict came from, keyed like [verdicts] (absent for older records). */
    val verdictBy: VerdictSources = emptyMap(),
    /** The model that prepared a demo's answers in advance (the demo pack), for their label. */
    val preparedBy: String? = null,
    val sources: List<SourceRecord> = emptyList(),
    val saved: List<String> = emptyList(),
    val trialNotes: Map<String, String> = emptyMap(),
    val shares: List<SharedBrief> = emptyList(),
    val lastGroups: Map<String, Group>? = null,
    val lastBundleVersion: Int? = null,
    val changes: List<WatchChange> = emptyList(),
    val lastScreening: ScreeningRecord? = null,
    val airplaneOffered: Boolean = false,
    /** Days without use after which the app wipes itself (PRV-10); null = never. */
    val autoWipeDays: Int? = null,
    val lastUsedAt: String? = null,
    /** The sample patient this state came from (demo), for the "synthetic patient" label. */
    val sampleId: String? = null,
    /** Groups under the trial list before the current one (Amendment Watch: "your result changed"). */
    val previousGroups: Map<String, Group>? = null,
    /** A screening was started and hasn't finished: it resumes on its own (MAT-13). */
    val screeningPending: Boolean = false,
    val reminders: List<Reminder> = emptyList(),
    /** Saved Crossroads scenarios (paths only, never results). */
    val crossroads: List<CrossroadsScenario> = emptyList(),
    /** The Crossroads table chosen for the brief (Keep-doors-open section), same JSON as the web. */
    val crossroadsBrief: JsonObject? = null,
    /** Criteria Pressure Map opt-in (ECO-02); off unless the person turns it on. */
    val pressureOptIn: Boolean = false,
    val pressureSentAt: String? = null,
    /** Permanent randomized answers, one per true category. */
    val pressureMemo: Map<String, String> = emptyMap(),
    /** Visit Loop: visits, After-Visit Summaries and proactive Door Check alerts. */
    val visitLoop: VisitLoopState = VisitLoopState(),
    /** Results Before the Call: the results inbox (ResultsJson), sealed in the vault with the rest. */
    val results: JsonObject? = null,
    /** Daily Pulse, in the web's JSON shape (read and written through PulseJson). */
    val pulse: JsonObject? = null,
)

const val PATIENT_KEY = "patient"

/** Whether the app should wipe itself now (PRV-10 auto-expire). */
fun shouldAutoWipe(s: PatientState, nowIso: String): Boolean {
    val days = s.autoWipeDays ?: return false
    val last = s.lastUsedAt?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return false
    return Instant.parse(nowIso).toEpochMilli() - last.toEpochMilli() > days * 86_400_000L
}

/** Amendment Watch: only moves toward a match are reported ("a door just opened"). */
fun watchChanges(previous: Map<String, Group>?, next: Map<String, Group>, bundleVersion: Int, at: String): List<WatchChange> {
    if (previous == null) return emptyList()
    val rank = mapOf(Group.NOT_A_MATCH to 0, Group.NEEDS_CONVERSATION to 1, Group.POSSIBLE_MATCH to 2)
    return next.mapNotNull { (id, to) ->
        if (to == Group.NOT_A_MATCH) return@mapNotNull null
        val from = previous[id]
        when {
            from == null -> WatchChange(id, null, to, bundleVersion, at)
            rank.getValue(to) > rank.getValue(from) -> WatchChange(id, from, to, bundleVersion, at)
            else -> null
        }
    }.sortedBy { it.nctId }
}

/**
 * Whether a new trial list deserves a notification (C2): a saved or possible study changed group,
 * or a new study is a possible match. Moves inside "Not a match" never notify.
 */
fun watchNotifies(previous: Map<String, Group>?, next: Map<String, Group>, saved: Collection<String>): Boolean {
    if (previous == null) return false
    return next.any { (id, to) ->
        val from = previous[id]
        when {
            from == null -> to == Group.POSSIBLE_MATCH
            from == to -> false
            else -> id in saved || from == Group.POSSIBLE_MATCH || to == Group.POSSIBLE_MATCH
        }
    } || previous.any { (id, from) -> id !in next && (id in saved || from == Group.POSSIBLE_MATCH) }
}

fun toggleSaved(s: PatientState, nctId: String): PatientState =
    s.copy(saved = if (nctId in s.saved) s.saved - nctId else s.saved + nctId)

// ---------- JSON (the web's shape, so a vault reads the same everywhere) ----------

object PatientJson {
    private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun JsonObject.int(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
    private fun JsonObject.num(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
    private fun JsonObject.arr(k: String) = (this[k] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
    private fun JsonObject.obj(k: String) = this[k] as? JsonObject

    fun encode(s: PatientState): JsonObject = buildJsonObject {
        put("v", 1)
        put("facts", RecordsJson.store(s.facts))
        put("travel", s.travel?.let { buildJsonObject { put("zip", it.zip); put("radiusKm", it.radiusKm); put("lat", it.lat); put("lon", it.lon) } } ?: JsonNull)
        put("privacy", s.privacy.name)
        s.cloudConsentAt?.let { put("cloudConsentAt", it) }
        put("verdicts", JsonObject(s.verdicts.mapValues { JsonPrimitive(it.value.name) }))
        if (s.verdictBy.isNotEmpty()) put("verdictBy", JsonObject(s.verdictBy.mapValues { JsonPrimitive(it.value.name) }))
        s.preparedBy?.let { put("preparedBy", it) }
        put("sources", JsonArray(s.sources.map { buildJsonObject { put("kind", it.kind.name); put("label", it.label); put("at", it.at); put("facts", it.facts) } }))
        put("saved", JsonArray(s.saved.map(::JsonPrimitive)))
        put("trialNotes", JsonObject(s.trialNotes.mapValues { JsonPrimitive(it.value) }))
        put("shares", JsonArray(s.shares.map { b ->
            buildJsonObject { put("id", b.id); put("key", b.key); put("createdAt", b.createdAt); put("expiresAt", b.expiresAt); b.reviewedAt?.let { put("reviewedAt", it) } }
        }))
        s.lastGroups?.let { g -> put("lastGroups", JsonObject(g.mapValues { JsonPrimitive(it.value.name) })) }
        s.lastBundleVersion?.let { put("lastBundleVersion", it) }
        put("changes", JsonArray(s.changes.map { c ->
            buildJsonObject { put("nctId", c.nctId); put("from", c.from?.name ?: "NEW"); put("to", c.to.name); put("bundleVersion", c.bundleVersion); put("at", c.at) }
        }))
        s.lastScreening?.let { r ->
            put("lastScreening", buildJsonObject {
                put("at", r.at); put("trials", r.trials); put("judgedOnDevice", r.judgedOnDevice); put("judgedInCloud", r.judgedInCloud); put("unknown", r.unknown)
                put("bundleVersion", r.bundleVersion?.let(::JsonPrimitive) ?: JsonNull)
            })
        }
        if (s.airplaneOffered) put("airplaneOffered", true)
        put("autoWipeDays", s.autoWipeDays?.let(::JsonPrimitive) ?: JsonNull)
        s.lastUsedAt?.let { put("lastUsedAt", it) }
        s.sampleId?.let { put("sampleId", it) }
        s.previousGroups?.let { g -> put("previousGroups", JsonObject(g.mapValues { JsonPrimitive(it.value.name) })) }
        if (s.screeningPending) put("screeningPending", true)
        if (s.reminders.isNotEmpty()) put("reminders", JsonArray(s.reminders.map { r -> buildJsonObject { put("nctId", r.nctId); put("date", r.date) } }))
        if (s.crossroads.isNotEmpty()) put("crossroads", JsonArray(s.crossroads.map(::scenarioJson)))
        s.crossroadsBrief?.let { put("crossroadsBrief", it) }
        if (s.pressureOptIn) put("pressureOptIn", true)
        s.pressureSentAt?.let { put("pressureSentAt", it) }
        if (s.pressureMemo.isNotEmpty()) put("pressureMemo", JsonObject(s.pressureMemo.mapValues { JsonPrimitive(it.value) }))
        if (s.visitLoop != VisitLoopState()) put("visitLoop", VisitLoopJson.encode(s.visitLoop))
        s.results?.let { put("results", it) }
        s.pulse?.let { put("pulse", it) }
    }

    /** Narrows what came out of the vault; an older or damaged record becomes a fresh start. */
    fun decode(raw: JsonElement?): PatientState {
        val o = raw as? JsonObject ?: return PatientState()
        if (o.int("v") != 1 || o["facts"] !is JsonObject) return PatientState()
        return runCatching {
            val consent = o.str("cloudConsentAt")
            PatientState(
                facts = RecordsJson.storeOf(o.getValue("facts").jsonObject),
                travel = o.obj("travel")?.let { t ->
                    TravelProfile(t.str("zip") ?: "", t.int("radiusKm") ?: 0, t.num("lat") ?: 0.0, t.num("lon") ?: 0.0)
                },
                privacy = if (o.str("privacy") == "CLOUD_BACKUP" && consent != null) PrivacyMode.CLOUD_BACKUP else PrivacyMode.DEVICE_ONLY,
                cloudConsentAt = consent,
                verdicts = o.obj("verdicts").orEmpty().mapNotNull { (k, v) ->
                    (v as? JsonPrimitive)?.content?.let { runCatching { k to Verdict.valueOf(it) }.getOrNull() }
                }.toMap(),
                verdictBy = o.obj("verdictBy").orEmpty().mapNotNull { (k, v) ->
                    (v as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { runCatching { k to VerdictSource.valueOf(it) }.getOrNull() }
                }.toMap(),
                preparedBy = o.str("preparedBy"),
                sources = o.arr("sources").map { SourceRecord(SourceKind.valueOf(it.str("kind") ?: "FILE"), it.str("label") ?: "", it.str("at") ?: "", it.int("facts") ?: 0) },
                saved = (o["saved"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.content },
                trialNotes = o.obj("trialNotes").orEmpty().mapNotNull { (k, v) -> (v as? JsonPrimitive)?.content?.let { k to it } }.toMap(),
                shares = o.arr("shares").map { SharedBrief(it.str("id") ?: "", it.str("key") ?: "", it.str("createdAt") ?: "", it.str("expiresAt") ?: "", it.str("reviewedAt")) },
                lastGroups = o.obj("lastGroups")?.mapNotNull { (k, v) -> (v as? JsonPrimitive)?.content?.let { runCatching { k to Group.valueOf(it) }.getOrNull() } }?.toMap(),
                lastBundleVersion = o.int("lastBundleVersion"),
                changes = o.arr("changes").mapNotNull { c ->
                    runCatching {
                        WatchChange(c.str("nctId")!!, c.str("from")?.takeIf { it != "NEW" }?.let(Group::valueOf), Group.valueOf(c.str("to")!!), c.int("bundleVersion") ?: 0, c.str("at") ?: "")
                    }.getOrNull()
                },
                lastScreening = o.obj("lastScreening")?.let { r ->
                    ScreeningRecord(r.str("at") ?: "", r.int("trials") ?: 0, r.int("judgedOnDevice") ?: 0, r.int("judgedInCloud") ?: 0, r.int("unknown") ?: 0, r.int("bundleVersion"))
                },
                airplaneOffered = (o["airplaneOffered"] as? JsonPrimitive)?.booleanOrNull == true,
                autoWipeDays = o.int("autoWipeDays"),
                lastUsedAt = o.str("lastUsedAt"),
                sampleId = o.str("sampleId"),
                previousGroups = o.obj("previousGroups")?.mapNotNull { (k, v) -> (v as? JsonPrimitive)?.content?.let { runCatching { k to Group.valueOf(it) }.getOrNull() } }?.toMap(),
                screeningPending = (o["screeningPending"] as? JsonPrimitive)?.booleanOrNull == true,
                reminders = o.arr("reminders").mapNotNull { r -> Reminder(r.str("nctId") ?: return@mapNotNull null, r.str("date") ?: return@mapNotNull null) },
                crossroads = parseScenarios(o["crossroads"]),
                crossroadsBrief = o.obj("crossroadsBrief"),
                pressureOptIn = (o["pressureOptIn"] as? JsonPrimitive)?.booleanOrNull == true,
                pressureSentAt = o.str("pressureSentAt"),
                pressureMemo = o.obj("pressureMemo").orEmpty().mapNotNull { (k, v) -> (v as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { k to it } }.toMap(),
                visitLoop = VisitLoopJson.decode(o["visitLoop"]),
                results = o.obj("results"),
                pulse = o.obj("pulse"),
            )
        }.getOrElse { PatientState() }
    }
}
