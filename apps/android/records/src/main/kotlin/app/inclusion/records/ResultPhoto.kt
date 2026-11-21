// Results Before the Call (RBC-05), port of apps/web/src/records/results/photo.ts: a photo of a
// paper report, read ONLY_ON_DEVICE. The model copies what is printed; this turns its copy into
// ordinary FHIR resources, so a photographed CBC goes through the same LOINC mapping, diff and trend
// code as a portal result. Sentences must be found in the words the device's own text recognizer
// saw on the photo, or they are dropped; numbers must be printed there too when it ran.
package app.inclusion.records

import app.inclusion.domain.results.publicTest
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import java.util.Base64

/** English names as printed on lab reports → public test id. First match wins (order matters). */
val PRINTED_NAMES: List<Pair<Regex, String>> = listOf(
    Regex("absolute neutrophil|\\bANC\\b|neutrophils?,? (?:abs|absolute)", RegexOption.IGNORE_CASE) to "anc",
    Regex("platelet|\\bPLT\\b", RegexOption.IGNORE_CASE) to "platelets",
    Regex("ha?emoglobin|\\bHGB\\b|\\bHb\\b", RegexOption.IGNORE_CASE) to "hemoglobin",
    Regex("white blood cell|\\bWBC\\b|leukocyte", RegexOption.IGNORE_CASE) to "wbc",
    Regex("creatinine clearance|\\bCrCl\\b", RegexOption.IGNORE_CASE) to "creatinine_clearance",
    Regex("\\beGFR\\b|glomerular filtration", RegexOption.IGNORE_CASE) to "egfr_kidney",
    Regex("creatinine", RegexOption.IGNORE_CASE) to "creatinine",
    Regex("bilirubin", RegexOption.IGNORE_CASE) to "bilirubin",
    Regex("\\bAST\\b|aspartate", RegexOption.IGNORE_CASE) to "ast",
    Regex("\\bALT\\b|alanine", RegexOption.IGNORE_CASE) to "alt",
    Regex("ejection fraction|\\bLVEF\\b", RegexOption.IGNORE_CASE) to "lvef",
    Regex("\\bCEA\\b|carcinoembryonic", RegexOption.IGNORE_CASE) to "cea",
    Regex("\\bCA ?15-3\\b", RegexOption.IGNORE_CASE) to "ca153",
    Regex("\\bCA ?27[.-]29\\b", RegexOption.IGNORE_CASE) to "ca2729",
)

fun testForPrintedName(name: String): String? = PRINTED_NAMES.firstOrNull { it.first.containsMatchIn(name) }?.second

data class PhotoReading(val resources: List<JsonObject>, val labs: Int, val sentences: Int, val dropped: Int)

private fun num(x: Any?): Double? {
    val p = x as? JsonPrimitive ?: return null
    val d = if (p.isString) p.content.replace(",", "").toDoubleOrNull() else p.doubleOrNull
    return d?.takeIf { it.isFinite() }
}

private fun jsNumber(x: Double): String = if (x == Math.floor(x) && kotlin.math.abs(x) < 1e15) x.toLong().toString() else x.toString()

private val ISO = Regex("^\\d{4}-\\d{2}-\\d{2}$")

/** Validates the device model's copy of a photographed report. `words` is what the text recognizer saw, or null. */
fun validatePhoto(reply: String, words: String?, today: String, id: String): PhotoReading {
    val p = try {
        Json.parseToJsonElement(unfenceReply(reply)) as? JsonObject
    } catch (_: Exception) {
        null
    } ?: return PhotoReading(emptyList(), 0, 0, 0)
    val rawDate = (p["date"] as? JsonPrimitive)?.takeIf { it.isString }?.content
    val date = if (rawDate != null && ISO.matches(rawDate) && rawDate <= today) rawDate else today
    val title = (p["title"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.trim()?.take(120) ?: ""
    val hay = words?.let(::squashReport)
    val resources = ArrayList<JsonObject>()
    var dropped = 0
    ((p["labs"] as? JsonArray) ?: JsonArray(emptyList())).take(30).forEachIndexed { i, raw ->
        val l = raw as? JsonObject ?: JsonObject(emptyMap())
        val name = (l["name"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: ""
        val test = testForPrintedName(name)?.let(::publicTest)
        val value = num(l["value"])
        val printed = hay == null || (value != null && hay.contains(jsNumber(value)))
        if (test == null || value == null || !printed) {
            dropped++
            return@forEachIndexed
        }
        val unit = (l["unit"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.take(20) ?: ""
        val low = num(l["low"])
        val high = num(l["high"])
        resources += buildJsonObject {
            put("resourceType", "Observation")
            put("id", "$id-lab-${i + 1}")
            put("status", "final")
            putJsonObject("code") {
                putJsonArray("coding") { addJsonObject { put("system", "http://loinc.org"); put("code", test.loinc.firstOrNull() ?: ""); put("display", name) } }
                put("text", name)
            }
            put("effectiveDateTime", date)
            putJsonObject("valueQuantity") { put("value", value); put("unit", unit) }
            if (low != null || high != null) putJsonArray("referenceRange") {
                addJsonObject {
                    if (low != null) putJsonObject("low") { put("value", low); put("unit", unit) }
                    if (high != null) putJsonObject("high") { put("value", high); put("unit", unit) }
                }
            }
        }
    }
    val imp = quoteChecked(p.stringList("impression"), words)
    val comp = quoteChecked(p.stringList("comparison"), words)
    dropped += imp.dropped + comp.dropped
    val kept = imp.kept.size + comp.kept.size
    if (kept > 0) {
        val text = (listOfNotNull(
            comp.kept.takeIf { it.isNotEmpty() }?.let { "COMPARISON: ${it.joinToString(" ")}" },
            imp.kept.takeIf { it.isNotEmpty() }?.let { "IMPRESSION: ${it.joinToString(" ")}" },
        )).joinToString("\n")
        resources += buildJsonObject {
            put("resourceType", "DocumentReference")
            put("id", "$id-report")
            put("status", "current")
            putJsonObject("type") { put("text", title.ifEmpty { "Imaging report" }) }
            put("date", "${date}T12:00:00Z")
            putJsonArray("content") {
                addJsonObject {
                    putJsonObject("attachment") {
                        put("contentType", "text/plain")
                        put("data", Base64.getEncoder().encodeToString(text.toByteArray(Charsets.UTF_8)))
                    }
                }
            }
        }
    }
    return PhotoReading(resources, resources.size - (if (kept > 0) 1 else 0), kept, dropped)
}
