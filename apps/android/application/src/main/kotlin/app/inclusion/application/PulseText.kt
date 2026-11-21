// Daily Pulse free text (mirror apps/web/src/records/pulse/text.ts): the patient's words are read
// ONLY_ON_DEVICE into graded PRO-CTCAE items; no verbatim quote, no item. A temperature is read by a
// deterministic rule, never by the model. Nothing here triages.
package app.inclusion.application

import app.inclusion.domain.pulse.ATTRIBUTES
import app.inclusion.domain.pulse.PulseItem
import app.inclusion.domain.pulse.SYMPTOMS
import app.inclusion.domain.pulse.SYMPTOM_ATTRIBUTES
import app.inclusion.domain.pulse.cleanTemperature
import app.inclusion.domain.pulse.fahrenheitToCelsius
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull

const val MAX_PULSE_TEXT = 600

fun cleanPulseText(raw: String): String = raw.replace(Regex("\\s+"), " ").trim().take(MAX_PULSE_TEXT)

fun pulseTextPrompt(text: String): String {
    val list = SYMPTOMS.joinToString("\n") { "$it: rated on ${SYMPTOM_ATTRIBUTES.getValue(it).joinToString(", ")}" }
    return listOf(
        "You read one short symptom diary entry from a person with cancer and grade the symptoms it names.",
        "Only grade a symptom the entry states. Do not guess and do not give advice.",
        "Copy the exact words that state each symptom into \"quote\".",
        "Scales (PRO-CTCAE): severity 1 mild, 2 moderate, 3 severe, 4 very severe.",
        "frequency 1 rarely, 2 occasionally, 3 frequently, 4 almost constantly.",
        "interference with usual or daily activities (eating counts): 1 a little bit, 2 somewhat, 3 quite a bit, 4 very much.",
        "Ignore temperatures and numbers; they are read separately.",
        "",
        "SYMPTOMS AND THEIR ATTRIBUTES",
        list,
        "",
        "ENTRY",
        text,
        "",
        "Return JSON: {\"items\":[{\"symptom\":\"...\",\"attribute\":\"...\",\"value\":1,\"quote\":\"...\"}]}. Return {\"items\":[]} if none.",
    ).joinToString("\n")
}

data class PulseReading(val items: List<PulseItem>, val rejected: Int)

private fun squash(s: String) = s.replace(Regex("\\s+"), " ").trim().lowercase()

private fun unfence(text: String): String {
    val t = text.trim()
    val m = Regex("^```(?:json)?\\s*\\n?([\\s\\S]*?)\\n?```$").find(t)
    return m?.groupValues?.get(1)?.trim() ?: t
}

fun validatePulseText(reply: String, text: String): PulseReading {
    val payload = runCatching { Json.parseToJsonElement(unfence(reply)) }.getOrNull() as? JsonObject ?: return PulseReading(emptyList(), 0)
    val list = payload["items"] as? JsonArray ?: return PulseReading(emptyList(), 0)
    val haystack = squash(text)
    val seen = mutableSetOf<String>()
    val items = mutableListOf<PulseItem>()
    var rejected = 0
    for (raw in list.take(20)) {
        val o = raw as? JsonObject
        val s = (o?.get("symptom") as? JsonPrimitive)?.content?.takeIf { it in SYMPTOMS }
        val a = (o?.get("attribute") as? JsonPrimitive)?.content?.takeIf { s != null && it in ATTRIBUTES && it in SYMPTOM_ATTRIBUTES.getValue(s) }
        val v = (o?.get("value") as? JsonPrimitive)?.doubleOrNull
        val q = (o?.get("quote") as? JsonPrimitive)?.takeIf { it.isString }?.content?.trim()?.take(200) ?: ""
        if (s == null || a == null || v == null || v % 1.0 != 0.0 || v < 1 || v > 4 || q.length < 2 || !haystack.contains(squash(q))) {
            rejected++
            continue
        }
        if (!seen.add("$s:$a")) continue
        items += PulseItem(s, a, v.toInt(), q)
    }
    return PulseReading(items, rejected)
}

data class TemperatureReading(val celsius: Double, val quote: String)

private val TEMP = Regex("(\\d{2,3}(?:[.,]\\d{1,2})?)\\s*(°|º|degrees?|deg)?\\s*([CFcf])?(?!\\d)", RegexOption.IGNORE_CASE)

/** A body temperature written in the entry, read by a rule (mirror of the web's readTemperature). */
fun readTemperature(text: String): TemperatureReading? {
    var best: TemperatureReading? = null
    for (m in TEMP.findAll(text)) {
        val n = m.groupValues[1].replace(',', '.').toDoubleOrNull() ?: continue
        val unit = m.groupValues[3].uppercase()
        val c = when {
            unit == "F" || (unit.isEmpty() && n >= 93 && n <= 109.4) -> cleanTemperature(fahrenheitToCelsius(n))
            unit == "C" || (n >= 34 && n <= 43) -> cleanTemperature(n)
            else -> null
        } ?: continue
        if (best == null || c > best.celsius) best = TemperatureReading(c, m.value.trim())
    }
    return best
}
