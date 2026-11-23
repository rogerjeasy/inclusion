// Hearth on Android: changes a caregiver suggested for the patient's facts, for the owner to accept
// or ignore one by one (the same rule as the web's HearthProvider). Accepting sets the fact on this
// device; ignoring re-asserts the patient's own value in the circle, newer, which settles it.
package app.inclusion.application

import app.inclusion.domain.engine.Decode
import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.Facts
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.hearth.CircleRole
import app.inclusion.domain.hearth.DocKind
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** A fact a caregiver changed that differs from the patient's own value. [value] null: removed. */
data class FactSuggestion(val id: String, val value: FactInput?, val by: String, val at: String)

object HearthFacts {
    /** The wire form of a fact (the web's FactInput JSON): value, and only the optional parts set. */
    fun json(f: FactInput): JsonObject = buildJsonObject {
        put("value", raw(f.value))
        f.observedAt?.let { put("observedAt", it) }
        if (f.complete) put("complete", true)
        f.qualifier?.let { put("qualifier", it) }
    }

    fun raw(v: RawValue): JsonElement = when (v) {
        is RawValue.Num -> if (v.value % 1.0 == 0.0 && kotlin.math.abs(v.value) < 1e15) JsonPrimitive(v.value.toLong()) else JsonPrimitive(v.value)
        is RawValue.Text -> JsonPrimitive(v.value)
        is RawValue.Bool -> JsonPrimitive(v.value)
        is RawValue.Items -> JsonArray(v.items.map(::raw))
        is RawValue.Fields -> JsonObject(v.fields.mapValues { raw(it.value) })
        RawValue.Null -> JsonNull
    }

    /** One shared fact as the engine reads it; null for a removal or anything unreadable. */
    fun parse(id: String, e: JsonElement): FactInput? = (e as? JsonObject)?.let { Decode.facts(JsonObject(mapOf(id to it)))[id] }

    /**
     * Owner only: each fact whose newest circle value came from another member, is newer than the
     * patient's own shared value, and differs from what this profile holds now.
     */
    fun suggestions(m: HearthMembership, view: CircleView, facts: Facts): List<FactSuggestion> {
        if (m.keys.role != CircleRole.owner) return emptyList()
        return view.merged[DocKind.facts].orEmpty().mapNotNull { (id, f) ->
            if (f.by == m.deviceId) return@mapNotNull null
            val mine = m.own[DocKind.facts]?.get(id)
            if (mine != null && mine.at >= f.at) return@mapNotNull null
            val value = if (f.v is JsonNull) null else parse(id, f.v) ?: return@mapNotNull null
            if (value == facts[id]) return@mapNotNull null
            FactSuggestion(id, value, view.members[f.by]?.name ?: "", f.at)
        }.sortedBy { it.id }
    }
}
