// Model Report Card (OPS-03, contract C6): how often each judge backend agreed with expert labels on
// the published benchmark, read from eval/results/report-card.json (shipped with the app at build
// time). Only rows marked measured, with every number in range, show numbers; anything else reads
// "Not measured yet". Numbers are never invented or filled in.
package app.inclusion.application

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull

val REPORT_BACKENDS = listOf("gemini-nano-android", "gemini-nano-web", "apple-foundation-models", "cloud-judge", "rules-only")

data class Measured(val agreement: Double, val unsafeErrorRate: Double, val unknownRate: Double, val n: Int, val measuredAt: String)

data class ReportRow(val backend: String, val model: String, val measured: Measured?, val note: String?)

data class ReportCard(val generatedAt: String, val benchmark: String, val benchmarkSize: Int, val rows: List<ReportRow>)

/** Parses the card; a malformed file is no card at all, and a doubtful row is not measured. */
fun parseReportCard(text: String): ReportCard? {
    val o = runCatching { Json.parseToJsonElement(text) }.getOrNull() as? JsonObject ?: return null
    fun JsonObject.s(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
    fun JsonObject.rate(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull?.takeIf { it.isFinite() && it in 0.0..1.0 }
    val rows = (o["rows"] as? JsonArray ?: return null).mapNotNull { e ->
        val r = e as? JsonObject ?: return@mapNotNull null
        val backend = r.s("backend")?.takeIf { it in REPORT_BACKENDS } ?: return@mapNotNull null
        val measured = if (r.s("status") != "measured") null else {
            val a = r.rate("agreement")
            val u = r.rate("unsafeErrorRate")
            val k = r.rate("unknownRate")
            val n = (r["n"] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull?.takeIf { it > 0 }
            val at = r.s("measuredAt")
            if (a != null && u != null && k != null && n != null && at != null) Measured(a, u, k, n, at) else null
        }
        ReportRow(backend, r.s("model") ?: backend, measured, r.s("note"))
    }.distinctBy { it.backend }.sortedBy { REPORT_BACKENDS.indexOf(it.backend) }
    return ReportCard(
        generatedAt = o.s("generatedAt") ?: "",
        benchmark = o.s("benchmark") ?: return null,
        benchmarkSize = (o["benchmarkSize"] as? JsonPrimitive)?.intOrNull ?: 0,
        rows = rows,
    )
}
