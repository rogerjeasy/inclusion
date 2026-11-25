// Hearth on Android: what the patient's own device shares with the circle, and what a caregiver
// sees of it (the same documents as the web's HearthProvider). The owner shares the confirmed facts
// as the engine reads them, the live trial results (Possible match and Needs a conversation, a
// tombstone for one that is gone) and the last screening's summary. Everything is sealed with the
// circle's full key, so viewers never open it. A caregiver sees it, copies it into the profile it
// keeps for the patient, and sends back its own changes for the patient to approve one by one.
package app.inclusion.application

import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.Facts
import app.inclusion.domain.engine.Group
import app.inclusion.domain.hearth.DocKind
import app.inclusion.domain.hearth.Envelope
import app.inclusion.domain.hearth.JudgeRung
import app.inclusion.domain.hearth.Lww
import app.inclusion.domain.pulse.CheckIn
import app.inclusion.domain.pulse.SYMPTOMS
import app.inclusion.domain.pulse.lastDays
import app.inclusion.domain.pulse.worst
import app.inclusion.records.engineFacts
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.time.Instant
import java.time.temporal.ChronoUnit

/** What the owner's device shares right now; each part is published only when it changed. */
data class HearthSnapshot(
    val facts: Map<String, JsonElement>,
    val results: Map<String, JsonElement>,
    /** The last screening's summary, or null before the first one. */
    val screening: JsonObject?,
)

/** What a caregiver sees of the patient's shared documents. */
data class HearthShared(
    val facts: Map<String, FactInput> = emptyMap(),
    val results: Map<String, String> = emptyMap(),
    val screening: HearthScreening? = null,
    /** Daily Pulse, newest day first. */
    val pulse: List<HearthPulseDay> = emptyList(),
    /** What the patient shares right now, as the circle document says (both on unless turned off). */
    val sharing: HearthSharing = HearthSharing(),
)

/** The patient's switches: facts, results and the screening summary; and Daily Pulse. Alerts are never covered. */
data class HearthSharing(val records: Boolean = true, val pulse: Boolean = true)

/** One shared Daily Pulse day: the level shown (null: none saved) and the worst rating per symptom. */
data class HearthPulseDay(val date: String, val level: String?, val worst: Map<String, Int>, val temperatureC: Double?)

data class HearthScreening(val at: String, val trials: Int, val possible: Int, val conversation: Int, val unknown: Int, val rung: JudgeRung)

object HearthShare {
    /** The owner's snapshot of one workspace. [familyAnswered]: questions a family device answered in the last screening. */
    fun snapshot(view: PatientView, familyAnswered: Int = 0): HearthSnapshot {
        val facts = engineFacts(view.state.facts).mapValues { HearthFacts.json(it.value) }
        val trials = view.insights?.results?.trials.orEmpty()
        val results = trials.filter { it.group != Group.NOT_A_MATCH }.associate { it.nctId to JsonPrimitive(it.group.name) as JsonElement }
        val last = view.state.lastScreening
        val at = last?.let { millis(it.at) }
        val screening = if (last == null || at == null) null else last.let { r ->
            buildJsonObject {
                put("at", at)
                put("trials", r.trials)
                put("possible", trials.count { it.group == Group.POSSIBLE_MATCH })
                put("conversation", trials.count { it.group == Group.NEEDS_CONVERSATION })
                put("unknown", r.unknown)
                put("rung", rungOf(familyAnswered, r.judgedOnDevice, r.judgedInCloud).name)
            }
        }
        return HearthSnapshot(facts, results, screening)
    }

    fun rungOf(onFamily: Int, onDevice: Int, inCloud: Int): JudgeRung = when {
        onFamily > 0 -> JudgeRung.FAMILY_DEVICE
        inCloud > 0 -> JudgeRung.CLOUD
        onDevice > 0 -> JudgeRung.THIS_DEVICE
        else -> JudgeRung.RULES_ONLY
    }

    /** The circle's time format: ISO 8601 with milliseconds, in UTC. */
    fun millis(at: String): String? = runCatching { Instant.parse(at).truncatedTo(ChronoUnit.MILLIS) }.getOrNull()?.let { i ->
        i.toString().let { if (it.length == 20) it.replace("Z", ".000Z") else it }
    }

    /** The fields to publish so a document reads [next]: every value, and a tombstone for each one gone. */
    fun fields(current: Map<String, JsonElement>, next: Map<String, JsonElement>): Map<String, JsonElement?> =
        next.mapValues<String, JsonElement, JsonElement?> { it.value } + current.keys.filter { it !in next }.associateWith { null }

    /** What this device sees of the circle's shared documents (empty for a viewer: it can't open them). */
    fun shared(view: CircleView): HearthShared {
        val facts = Lww.values(view.merged[DocKind.facts].orEmpty()).mapNotNull { (id, v) -> HearthFacts.parse(id, v)?.let { id to it } }.toMap()
        val results = Lww.values(view.merged[DocKind.results].orEmpty()).mapNotNull { (id, v) -> Envelope.str(v)?.let { id to it } }
            .filter { it.second != Group.NOT_A_MATCH.name }.toMap()
        val screening = (view.merged[DocKind.screening]?.get("last")?.v as? JsonObject)?.let { o ->
            runCatching {
                HearthScreening(
                    Envelope.str(o["at"])!!, o["trials"]!!.jsonPrimitive.int, o["possible"]!!.jsonPrimitive.int,
                    o["conversation"]!!.jsonPrimitive.int, o["unknown"]!!.jsonPrimitive.int, JudgeRung.valueOf(Envelope.str(o["rung"])!!),
                )
            }.getOrNull()
        }
        val pulse = view.merged[DocKind.pulse].orEmpty().mapNotNull { (date, f) ->
            val o = f.v as? JsonObject ?: return@mapNotNull null
            if (!Envelope.parsePulseDay(o)) return@mapNotNull null
            HearthPulseDay(
                date, Envelope.str(o["level"]),
                (o["worst"] as JsonObject).mapValues { it.value.jsonPrimitive.int },
                (o["temperatureC"] as? JsonPrimitive)?.content?.toDoubleOrNull(),
            )
        }.sortedByDescending { it.date }
        return HearthShared(facts, results, screening, pulse, sharing(view.merged[DocKind.circle]))
    }

    /** The documents each switch covers. */
    val RECORD_DOCS = listOf(DocKind.facts, DocKind.results, DocKind.screening)
    val PULSE_DOCS = listOf(DocKind.pulse)

    /** What the patient shares, as the circle document says (a missing switch means on). */
    fun sharing(circle: Map<String, Envelope.Field>?): HearthSharing = HearthSharing(
        records = Envelope.bool(circle?.get("shareRecords")?.v) != false,
        pulse = Envelope.bool(circle?.get("sharePulse")?.v) != false,
    )

    /**
     * What the patient's device publishes so the circle matches its switches (the web's
     * sharingWrites): first a changed switch in the circle document, then, for a switch that is off,
     * a tombstone for every value it still shares. Empty when all matches, and always for a caregiver or viewer.
     */
    fun sharingWrites(m: HearthMembership): List<Pair<DocKind, Map<String, JsonElement?>>> {
        if (m.keys.role != app.inclusion.domain.hearth.CircleRole.owner) return emptyList()
        val said = sharing(m.own[DocKind.circle])
        val switches = buildMap<String, JsonElement?> {
            if (said.records != m.share) put("shareRecords", JsonPrimitive(m.share))
            if (said.pulse != m.sharePulse) put("sharePulse", JsonPrimitive(m.sharePulse))
        }
        val out = mutableListOf<Pair<DocKind, Map<String, JsonElement?>>>()
        if (switches.isNotEmpty()) out += DocKind.circle to switches
        val off = (if (m.share) emptyList() else RECORD_DOCS) + (if (m.sharePulse) emptyList() else PULSE_DOCS)
        for (kind in off) {
            val live = Lww.values(m.own[kind].orEmpty()).keys
            if (live.isNotEmpty()) out += kind to live.associateWith { null }
        }
        return out
    }

    /** One check-in as the circle sees it: never the patient's words, a quote or a note. */
    fun pulseDay(c: CheckIn): JsonObject = buildJsonObject {
        c.triage?.let { put("level", it.level.name) }
        put("worst", buildJsonObject { for (s in SYMPTOMS) worst(c, s).takeIf { it > 0 }?.let { put(s, it) } })
        c.temperatureC?.let { put("temperatureC", it) }
    }

    /** The last [Envelope.PULSE_SHARE_DAYS] days with a check-in, by local date (the newest of a day wins). */
    fun pulseDays(checkins: List<CheckIn>, today: String): Map<String, JsonElement> {
        val window = lastDays(today, Envelope.PULSE_SHARE_DAYS).toSet()
        return checkins.filter { it.date in window }.groupBy { it.date }
            .mapValues { (_, cs) -> pulseDay(cs.maxBy { it.at }) }
            .filterValues { Envelope.parsePulseDay(it) }
    }

    /** Caregiver: the facts this profile holds that differ from what the circle shares. */
    fun localChanges(facts: Facts, shared: Map<String, FactInput>): Map<String, FactInput> = facts.filter { (id, f) -> shared[id] != f }

    /** Caregiver: the shared facts this profile doesn't hold yet, or holds differently. */
    fun toCopy(facts: Facts, shared: Map<String, FactInput>): Map<String, FactInput> = shared.filter { (id, f) -> facts[id] != f }
}
