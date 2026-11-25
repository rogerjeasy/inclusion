// Daily Pulse state (mirror apps/web/src/application/pulse/state.ts and samples.ts), kept inside
// the patient's encrypted vault record as `pulse`, in the web's JSON shape.
package app.inclusion.application

import app.inclusion.domain.pulse.CheckIn
import app.inclusion.domain.pulse.PulseItem
import app.inclusion.domain.pulse.StoredTriage
import app.inclusion.domain.pulse.TriageLevel
import app.inclusion.domain.pulse.TriageProgram
import app.inclusion.domain.pulse.cleanTemperature
import app.inclusion.domain.pulse.cleanWeight
import app.inclusion.domain.pulse.lastDays
import app.inclusion.domain.pulse.mergeItems
import app.inclusion.domain.pulse.triage
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put

data class ClinicContact(val name: String? = null, val afterHours: String, val daytime: String? = null)
data class PulseReminder(val enabled: Boolean, val time: String, val lastShownOn: String? = null)
data class DriftDismissal(val fact: String, val value: Int, val until: String)

data class PulseState(
    val checkins: List<CheckIn> = emptyList(),
    val clinic: ClinicContact? = null,
    val reminder: PulseReminder? = null,
    val dismissed: List<DriftDismissal> = emptyList(),
    val seededFrom: String? = null,
)

const val MAX_CHECKINS = 400
const val DEFAULT_REMINDER_TIME = "19:00"

fun upsertCheckIn(s: PulseState, c: CheckIn): PulseState =
    s.copy(checkins = (s.checkins.filter { it.date != c.date } + c).sortedBy { it.date }.takeLast(MAX_CHECKINS))

/** A phone number a person might type: digits, spaces, + ( ) - . only. */
fun cleanPhone(raw: String): String? {
    val t = raw.trim().take(32)
    val digits = t.count { it.isDigit() }
    return if (Regex("^[+\\d\\s().-]+$").matches(t) && digits in 3..15) t else null
}

private val HHMM = Regex("^([01]\\d|2[0-3]):([0-5]\\d)$")
fun validTime(t: String): Boolean = HHMM.matches(t)

/** The reminder's time as (hour, minute), or null. */
fun reminderTime(t: String): Pair<Int, Int>? = HHMM.find(t)?.let { it.groupValues[1].toInt() to it.groupValues[2].toInt() }

/** The scheduler key: opaque, the system's job store never holds anything about health. */
const val PULSE_REMINDER_KEY = "pulse-daily"

object PulseJson {
    private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun JsonObject.int(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
    private fun JsonObject.num(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
    private val DATE = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    fun decode(raw: JsonObject?): PulseState {
        val o = raw ?: return PulseState()
        if (o.int("v") != 1 || o["checkins"] !is JsonArray) return PulseState()
        val checkins = (o["checkins"] as JsonArray).mapNotNull { e ->
            val c = e as? JsonObject ?: return@mapNotNull null
            val date = c.str("date")?.takeIf { DATE.matches(it) } ?: return@mapNotNull null
            val ratings = (c["ratings"] as? JsonObject).orEmpty().mapNotNull { (s, r) ->
                val kept = (r as? JsonObject).orEmpty().mapNotNull { (a, v) ->
                    (v as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull?.takeIf { it in 1..4 }?.let { a to it }
                }.toMap()
                if (kept.isEmpty()) null else s to kept
            }.toMap()
            val items = (c["items"] as? JsonArray).orEmpty().mapNotNull { i ->
                (i as? JsonObject)?.let { PulseItem(it.str("symptom") ?: return@mapNotNull null, it.str("attribute") ?: return@mapNotNull null, it.int("value") ?: return@mapNotNull null, it.str("quote") ?: "") }
            }
            val triage = (c["triage"] as? JsonObject)?.let { t ->
                runCatching { StoredTriage(TriageLevel.valueOf(t.str("level")!!), (t["rules"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.content }, t.int("revision") ?: 0) }.getOrNull()
            }
            CheckIn(date, c.str("at") ?: "${date}T12:00:00.000Z", ratings, c.num("temperatureC")?.let(::cleanTemperature), c.str("note")?.takeIf { it.isNotEmpty() }, items, triage, c.num("weightKg")?.let(::cleanWeight))
        }.sortedBy { it.date }
        return PulseState(
            checkins = checkins,
            clinic = (o["clinic"] as? JsonObject)?.let { c -> c.str("afterHours")?.let { ClinicContact(c.str("name"), it, c.str("daytime")) } },
            reminder = (o["reminder"] as? JsonObject)?.let { r ->
                PulseReminder((r["enabled"] as? JsonPrimitive)?.booleanOrNull == true, r.str("time") ?: DEFAULT_REMINDER_TIME, r.str("lastShownOn"))
            },
            dismissed = (o["dismissed"] as? JsonArray).orEmpty().mapNotNull { d ->
                (d as? JsonObject)?.let { DriftDismissal(it.str("fact") ?: return@mapNotNull null, it.int("value") ?: return@mapNotNull null, it.str("until") ?: return@mapNotNull null) }
            },
            seededFrom = o.str("seededFrom"),
        )
    }

    fun encode(s: PulseState): JsonObject = buildJsonObject {
        put("v", 1)
        put("checkins", JsonArray(s.checkins.map { c ->
            buildJsonObject {
                put("date", c.date)
                put("at", c.at)
                put("ratings", JsonObject(c.ratings.mapValues { (_, r) -> JsonObject(r.filterValues { it > 0 }.mapValues { JsonPrimitive(it.value) }) }.filterValues { it.isNotEmpty() }))
                c.temperatureC?.let { put("temperatureC", it) }
                c.weightKg?.let { put("weightKg", it) }
                c.note?.let { put("note", it) }
                if (c.items.isNotEmpty()) put("items", JsonArray(c.items.map { i -> buildJsonObject { put("symptom", i.symptom); put("attribute", i.attribute); put("value", i.value); put("quote", i.quote) } }))
                c.triage?.let { t -> put("triage", buildJsonObject { put("level", t.level.name); put("rules", JsonArray(t.rules.map(::JsonPrimitive))); put("revision", t.revision) }) }
            }
        }))
        s.clinic?.let { c -> put("clinic", buildJsonObject { c.name?.let { put("name", it) }; put("afterHours", c.afterHours); c.daytime?.let { put("daytime", it) } }) }
        s.reminder?.let { r -> put("reminder", buildJsonObject { put("enabled", r.enabled); put("time", r.time); r.lastShownOn?.let { put("lastShownOn", it) } }) }
        if (s.dismissed.isNotEmpty()) put("dismissed", JsonArray(s.dismissed.map { d -> buildJsonObject { put("fact", d.fact); put("value", d.value); put("until", d.until) } }))
        s.seededFrom?.let { put("seededFrom", it) }
    }
}

// ---------- synthetic demo history (mirror apps/web/src/application/pulse/samples.ts) ----------

const val ROSA_DEMO_TEXT = "mouth sores, can't eat much, felt hot last night 38.4"

val DEMO_CLINIC = ClinicContact("Synthetic Cancer Center (demo)", "(555) 010-0142", "(555) 010-0100")

private data class SeedDay(val ago: Int, val ratings: Map<String, Map<String, Int>>, val temperatureC: Double? = null, val note: String? = null, val items: List<PulseItem> = emptyList())

private val SEEDS: Map<String, List<SeedDay>> = mapOf(
    "rosa" to listOf(
        SeedDay(6, mapOf("fatigue" to mapOf("severity" to 1, "interference" to 1)), 36.8),
        SeedDay(5, mapOf("fatigue" to mapOf("severity" to 2, "interference" to 3)), 37.0),
        SeedDay(4, mapOf("fatigue" to mapOf("severity" to 2, "interference" to 3), "nausea" to mapOf("frequency" to 1, "severity" to 1))),
        SeedDay(3, mapOf("fatigue" to mapOf("severity" to 3, "interference" to 3), "decreased_appetite" to mapOf("severity" to 1, "interference" to 1)), 37.3),
        SeedDay(2, mapOf("fatigue" to mapOf("severity" to 3, "interference" to 3), "decreased_appetite" to mapOf("severity" to 2, "interference" to 1), "mouth_sores" to mapOf("severity" to 1))),
        SeedDay(
            1, mapOf("fatigue" to mapOf("severity" to 3, "interference" to 3)), 38.4, ROSA_DEMO_TEXT,
            listOf(
                PulseItem("mouth_sores", "severity", 2, "mouth sores"),
                PulseItem("mouth_sores", "interference", 2, "can't eat much"),
                PulseItem("decreased_appetite", "interference", 2, "can't eat much"),
            ),
        ),
    ),
    "daniel" to listOf(
        SeedDay(4, mapOf("numbness_tingling" to mapOf("severity" to 1, "interference" to 1))),
        SeedDay(3, mapOf("numbness_tingling" to mapOf("severity" to 1, "interference" to 1)), 36.9),
        SeedDay(2, mapOf("numbness_tingling" to mapOf("severity" to 2, "interference" to 1), "fatigue" to mapOf("severity" to 1, "interference" to 1))),
        SeedDay(1, mapOf("numbness_tingling" to mapOf("severity" to 2, "interference" to 1)), 37.1),
    ),
    "mei" to listOf(
        SeedDay(3, mapOf("fatigue" to mapOf("severity" to 1))),
        SeedDay(2, mapOf("diarrhea" to mapOf("frequency" to 1), "fatigue" to mapOf("severity" to 1))),
        SeedDay(1, mapOf("diarrhea" to mapOf("frequency" to 2), "fatigue" to mapOf("severity" to 1)), 37.4),
    ),
)

fun samplePulse(id: String, today: String, program: TriageProgram): PulseState {
    val days = lastDays(today, 8)
    val checkins = mutableListOf<CheckIn>()
    for (d in SEEDS[id].orEmpty()) {
        val date = days.getOrNull(days.size - 1 - d.ago) ?: continue
        val base = CheckIn(date, "${date}T19:05:00.000Z", mergeItems(d.ratings, d.items), d.temperatureC, d.note, d.items)
        val r = triage(program, checkins + base, date)
        checkins += base.copy(triage = StoredTriage(r.level, r.fired.map { it.id }, r.revision))
    }
    return PulseState(checkins, DEMO_CLINIC, PulseReminder(false, DEFAULT_REMINDER_TIME), emptyList(), id)
}
