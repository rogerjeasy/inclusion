// Daily Pulse's weekly Symptom Story in the Oncologist Brief (mirror storyOf in
// apps/web/src/application/patient/brief.ts). The brief JSON carries `symptomStory` in the web's exact
// shape, so the web viewer of an encrypted share link shows it; only ratings and temperatures travel,
// never the patient's own words. Checked against packages/conformance/pulse/story-brief-rosa.json.
package app.inclusion.application

import app.inclusion.domain.pulse.SymptomStory
import app.inclusion.domain.pulse.symptomStory
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** The last seven days of check-ins, or null when none were logged in that week (the web's rule). */
fun briefSymptomStory(pulse: JsonObject?, today: String): SymptomStory? {
    val checkins = PulseJson.decode(pulse).checkins
    if (checkins.isEmpty()) return null
    return symptomStory(checkins, today).takeIf { it.logged > 0 }
}

/** A number as JavaScript writes it: 37.0 is `37`. */
private fun num(d: Double?): JsonElement = when {
    d == null -> JsonNull
    d % 1.0 == 0.0 && kotlin.math.abs(d) < 1e15 -> JsonPrimitive(d.toLong())
    else -> JsonPrimitive(d)
}

private fun int(i: Int?): JsonElement = i?.let { JsonPrimitive(it) } ?: JsonNull

/** The story as the web's `SymptomStory` JSON. */
fun symptomStoryJson(s: SymptomStory): JsonObject = buildJsonObject {
    put("from", s.from)
    put("to", s.to)
    put("days", JsonArray(s.days.map { JsonPrimitive(it) }))
    put("logged", s.logged)
    put("symptoms", JsonArray(s.symptoms.map { x ->
        buildJsonObject {
            put("symptom", x.symptom)
            put("values", JsonArray(x.values.map(::int)))
            put("worst", x.worst)
            put("daysAtLeast2", x.daysAtLeast2)
        }
    }))
    put("temperature", buildJsonObject {
        put("values", JsonArray(s.temperature.values.map(::num)))
        put("max", num(s.temperature.max))
        put("feverDays", s.temperature.feverDays)
    })
    put("red", s.red)
    put("amber", s.amber)
}

/** Adds the story to a brief's JSON (nothing when there is no story). */
fun withSymptomStory(brief: JsonObject, story: SymptomStory?): JsonObject =
    if (story == null) brief else JsonObject(brief + ("symptomStory" to symptomStoryJson(story)))
