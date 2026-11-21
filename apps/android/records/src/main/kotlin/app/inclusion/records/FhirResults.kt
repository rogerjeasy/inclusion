// Results Before the Call (RBC-02), port of apps/web/src/records/results/fhirResults.ts: coded lab
// values and narrative reports out of the patient's FHIR resources, on the device. Labs are matched
// by LOINC code only (the public test table), never guessed from a name.
package app.inclusion.records

import app.inclusion.domain.results.LabValue
import app.inclusion.domain.results.NarrativeReport
import app.inclusion.domain.results.PUBLIC_TESTS
import app.inclusion.domain.results.ReportKind
import app.inclusion.domain.results.TestCategory
import app.inclusion.domain.results.testForLoinc
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import java.util.Base64

private fun JsonElement?.ob(): JsonObject? = this as? JsonObject
private fun JsonObject?.ob(k: String): JsonObject? = this?.get(k).ob()
private fun JsonObject?.ar(k: String): List<JsonElement> = (this?.get(k) as? JsonArray).orEmpty()
private fun JsonObject?.st(k: String): String? = (this?.get(k) as? JsonPrimitive)?.takeIf { it.isString }?.content
private fun JsonObject?.nu(k: String): Double? = (this?.get(k) as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull

private val DATE10 = Regex("^\\d{4}-\\d{2}-\\d{2}")
private fun date10(s: String?): String? = if (s != null && DATE10.containsMatchIn(s)) s.take(10) else null
private val LOINC_SYSTEM = Regex("loinc", RegexOption.IGNORE_CASE)

private fun loincOf(cc: JsonObject?): List<String> =
    cc.ar("coding").mapNotNull { it.ob() }
        .filter { c -> c.st("system")?.let { LOINC_SYSTEM.containsMatchIn(it) } == true && c.st("code") != null }
        .map { it.st("code")!! }

private fun textOf(cc: JsonObject?): String =
    cc.st("text") ?: cc.ar("coding").firstNotNullOfOrNull { it.ob().st("display") } ?: ""

private fun refOf(r: JsonObject): String? = r.st("id")?.let { "${r.st("resourceType")}/$it" }

fun labOf(o: JsonObject): LabValue? {
    val status = o.st("status")
    if (status == "entered-in-error" || status == "cancelled") return null
    val test = testForLoinc(loincOf(o.ob("code"))) ?: return null
    val q = o.ob("valueQuantity") ?: return null
    val value = q.nu("value")?.takeIf { it.isFinite() } ?: return null
    val date = date10(o.st("effectiveDateTime")) ?: date10(o.ob("effectivePeriod").st("start")) ?: date10(o.st("issued")) ?: return null
    val range = o.ar("referenceRange").firstOrNull().ob()
    return LabValue(test.id, value, q.st("unit") ?: q.st("code") ?: "", date, range.ob("low").nu("value"), range.ob("high").nu("value"), refOf(o))
}

private val IMAGING_TITLE = Regex("\\b(ct|mri|pet|x-ray|imaging|radiology|scan|mammogra\\w*|ultrasound)\\b", RegexOption.IGNORE_CASE)
private val PATHOLOGY_TITLE = Regex("patholog|biopsy|surgical specimen|cytology", RegexOption.IGNORE_CASE)

/** The report kind and its public test id, from its LOINC code first, then its title. */
fun reportKindOf(title: String, codes: List<String>): Pair<ReportKind, String>? {
    for (t in PUBLIC_TESTS) {
        if (t.category != TestCategory.IMAGING && t.category != TestCategory.PATHOLOGY) continue
        if (t.loinc.any { it in codes }) return (if (t.category == TestCategory.IMAGING) ReportKind.IMAGING else ReportKind.PATHOLOGY) to t.id
    }
    if (PATHOLOGY_TITLE.containsMatchIn(title)) return ReportKind.PATHOLOGY to "pathology"
    if (IMAGING_TITLE.containsMatchIn(title)) {
        val code = when {
            Regex("\\bmri\\b", RegexOption.IGNORE_CASE).containsMatchIn(title) -> "mri"
            Regex("\\bpet\\b", RegexOption.IGNORE_CASE).containsMatchIn(title) -> "pet"
            else -> "ct"
        }
        return ReportKind.IMAGING to code
    }
    return null
}

private fun attachmentText(list: List<JsonObject?>): String =
    list.mapNotNull { a ->
        val data = a.st("data") ?: return@mapNotNull null
        val ct = a.st("contentType")
        if (ct != null && !Regex("^text/", RegexOption.IGNORE_CASE).containsMatchIn(ct)) return@mapNotNull null
        val raw = try { String(Base64.getMimeDecoder().decode(data), Charsets.UTF_8) } catch (_: IllegalArgumentException) { return@mapNotNull null }
        if (raw.isEmpty()) null else if (Regex("html", RegexOption.IGNORE_CASE).containsMatchIn(ct ?: "")) raw.replace(Regex("<[^>]+>"), " ") else raw
    }.joinToString("\n").trim()

fun reportOf(r: JsonObject): NarrativeReport? {
    val isDoc = r.st("resourceType") == "DocumentReference"
    val status = r.st("status")
    if (status == "entered-in-error" || (!isDoc && status == "cancelled")) return null
    val cc = if (isDoc) r.ob("type") else r.ob("code")
    val title = textOf(cc).ifEmpty { if (isDoc) r.st("description") ?: "" else "" }.trim()
    val kind = reportKindOf(title, loincOf(cc)) ?: return null
    val date = (if (isDoc) date10(r.st("date")) ?: date10(r.ob("context").ob("period").st("start")) else date10(r.st("effectiveDateTime")) ?: date10(r.st("issued"))) ?: return null
    val body = if (isDoc) {
        attachmentText(r.ar("content").map { it.ob().ob("attachment") })
    } else {
        listOf(attachmentText(r.ar("presentedForm").map { it.ob() }), r.st("conclusion") ?: "").filter { it.isNotEmpty() }.joinToString("\n")
    }
    if (body.isBlank()) return null
    return NarrativeReport(kind.first, kind.second, title, date, body, refOf(r))
}

data class ResultsRead(val labs: List<LabValue>, val reports: List<NarrativeReport>)

/** Every coded lab value and narrative report in the resources, in their order. */
fun resultsOf(resources: List<JsonObject>): ResultsRead {
    val labs = ArrayList<LabValue>()
    val reports = ArrayList<NarrativeReport>()
    for (r in resources) when (r.st("resourceType")) {
        "Observation" -> labOf(r)?.let(labs::add)
        "DiagnosticReport", "DocumentReference" -> reportOf(r)?.let(reports::add)
    }
    return ResultsRead(labs, reports)
}
