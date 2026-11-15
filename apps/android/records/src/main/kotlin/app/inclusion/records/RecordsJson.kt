// JSON shapes for record values, identical to the web's (so the vault, the shared fixtures and the
// brief read the same on every platform). Numbers that are whole print without a fraction, as in JS.
package app.inclusion.records

import app.inclusion.domain.engine.RawValue
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

object RecordsJson {
    fun raw(v: RawValue): JsonElement = when (v) {
        is RawValue.Num -> if (v.value % 1.0 == 0.0 && kotlin.math.abs(v.value) < 1e15) JsonPrimitive(v.value.toLong()) else JsonPrimitive(v.value)
        is RawValue.Text -> JsonPrimitive(v.value)
        is RawValue.Bool -> JsonPrimitive(v.value)
        is RawValue.Items -> JsonArray(v.items.map(::raw))
        is RawValue.Fields -> JsonObject(v.fields.mapValues { raw(it.value) })
        RawValue.Null -> JsonNull
    }

    fun raw(e: JsonElement): RawValue = when (e) {
        is JsonNull -> RawValue.Null
        is JsonPrimitive -> when {
            e.isString -> RawValue.Text(e.content)
            e.booleanOrNull != null -> RawValue.Bool(e.content == "true")
            else -> RawValue.Num(e.content.toDouble())
        }
        is JsonArray -> RawValue.Items(e.map(::raw))
        is JsonObject -> RawValue.Fields(e.mapValues { raw(it.value) })
    }

    fun source(s: FactSource): JsonObject = buildJsonObject {
        put("document", s.document.name)
        s.title?.let { put("title", it) }
        s.date?.let { put("date", it) }
        s.quote?.let { put("quote", it) }
        s.ref?.let { put("ref", it) }
    }

    fun candidate(c: Candidate): JsonObject = buildJsonObject {
        put("id", c.id)
        put("value", raw(c.value))
        put("method", c.method.name)
        put("source", source(c.source))
        c.observedAt?.let { put("observedAt", it) }
        c.complete?.let { put("complete", it) }
        c.qualifier?.let { put("qualifier", it) }
    }

    fun forged(f: ForgedFact): JsonObject = JsonObject(
        candidate(f.candidate) + buildJsonObject {
            put("status", f.status.name)
            if (f.conflicts.isNotEmpty()) put("conflicts", JsonArray(f.conflicts.map(::candidate)))
            put("updatedAt", f.updatedAt)
        },
    )

    fun store(s: FactStore): JsonObject = JsonObject(s.mapValues { forged(it.value) })

    private fun JsonObject.str(k: String): String? = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content

    fun sourceOf(o: JsonObject): FactSource = FactSource(
        document = DocumentKind.valueOf(o.str("document") ?: "MANUAL"),
        title = o.str("title"),
        date = o.str("date"),
        quote = o.str("quote"),
        ref = o.str("ref"),
    )

    fun candidateOf(o: JsonObject): Candidate = Candidate(
        id = o.str("id") ?: error("candidate without id"),
        value = raw(o["value"] ?: JsonNull),
        method = FactMethod.valueOf(o.str("method") ?: "PATIENT"),
        source = sourceOf(o["source"]?.jsonObject ?: JsonObject(emptyMap())),
        observedAt = o.str("observedAt"),
        complete = (o["complete"] as? JsonPrimitive)?.booleanOrNull,
        qualifier = o.str("qualifier"),
    )

    fun forgedOf(o: JsonObject): ForgedFact = ForgedFact(
        candidate = candidateOf(o),
        status = FactStatus.valueOf(o.str("status") ?: "EXTRACTED"),
        conflicts = o["conflicts"]?.jsonArray?.map { candidateOf(it.jsonObject) }.orEmpty(),
        updatedAt = o.str("updatedAt") ?: "",
    )

    fun storeOf(o: JsonObject): FactStore = o.mapValues { forgedOf(it.value.jsonObject) }
}
