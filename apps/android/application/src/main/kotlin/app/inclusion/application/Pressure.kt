// Criteria Pressure Map (ECO-02), patient side (mirror packages/schema/src/pressure.ts and
// apps/web/src/application/patient/pressure.ts). After a screening, and only with the person's
// opt-in, the device finds ONE category, the kind of rule that most often made trials "Not a
// match", randomizes it here (k-ary randomized response, ε = ln 4) and hands only the randomized
// word to the PressurePort. Never from a demo, at most once a week, and the randomized answer per
// true category is drawn once and kept (permanent randomized response, as in RAPPOR).
package app.inclusion.application

import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.Outcome
import app.inclusion.domain.engine.ScreeningResults
import java.time.Instant
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong

val PRESSURE_CATEGORIES = listOf(
    "PRIOR_TREATMENT", "TIME_SINCE_TREATMENT", "BRAIN_METASTASES", "PERFORMANCE_STATUS", "BLOOD_COUNTS",
    "ORGAN_FUNCTION", "BIOMARKER", "STAGE_OR_TYPE", "OTHER_CONDITIONS", "AGE_OR_SEX",
)

val PRESSURE_EPSILON = ln(4.0)
const val PRESSURE_MIN_REPORTS = 50
const val PRESSURE_MIN_ESTIMATE = 10
const val PRESSURE_REPORT_INTERVAL_DAYS = 7
const val PRESSURE_METHOD = "rr-k10-ln4-v1"

private val K = PRESSURE_CATEGORIES.size

fun truthProbability(epsilon: Double = PRESSURE_EPSILON): Double {
    val e = exp(epsilon)
    return e / (e + K - 1)
}

private val FACT_CATEGORY: Map<String, String> = buildMap {
    for (f in listOf("prior_therapy_classes", "prior_lines_metastatic", "prior_radiation")) put(f, "PRIOR_TREATMENT")
    for (f in listOf("last_systemic_therapy_date", "last_chemotherapy_date", "last_radiation_date")) put(f, "TIME_SINCE_TREATMENT")
    put("brain_mets_status", "BRAIN_METASTASES")
    put("ecog", "PERFORMANCE_STATUS")
    for (f in listOf("anc", "platelets", "hemoglobin")) put(f, "BLOOD_COUNTS")
    for (f in listOf("lvef_percent", "creatinine_clearance", "estimated_gfr", "bilirubin_x_uln", "ast_x_uln", "alt_x_uln")) put(f, "ORGAN_FUNCTION")
    for (f in listOf(
        "er_status", "pr_status", "her2_status", "germline_brca", "pik3ca_status", "esr1_status", "egfr_status", "alk_status",
        "ros1_status", "kras_g12c_status", "braf_v600e_status", "met_exon14_status", "ret_status", "ntrk_status", "erbb2_status", "pdl1_tps_percent",
    )) put(f, "BIOMARKER")
    for (f in listOf("primary_cancer", "histology", "stage", "metastatic_sites", "measurable_disease", "diagnosis_date")) put(f, "STAGE_OR_TYPE")
    for (f in listOf("conditions", "allergies", "pregnancy_status")) put(f, "OTHER_CONDITIONS")
    for (f in listOf("age_years", "sex_at_birth")) put(f, "AGE_OR_SEX")
}

fun factCategory(factId: String): String? = FACT_CATEGORY[factId]

/** The category that blocked the most trials; ties break by list order. */
fun topBlocker(failedFactsPerTrial: List<List<String>>): String? {
    val counts = HashMap<String, Int>()
    for (facts in failedFactsPerTrial) for (c in facts.mapNotNull(::factCategory).toSet()) counts[c] = (counts[c] ?: 0) + 1
    var best: String? = null
    for (c in PRESSURE_CATEGORIES) {
        val n = counts[c] ?: 0
        if (n > 0 && (best == null || n > (counts[best] ?: 0))) best = c
    }
    return best
}

/** k-ary randomized response; [random] returns numbers in [0, 1). */
fun randomize(truth: String, random: () -> Double, epsilon: Double = PRESSURE_EPSILON): String {
    if (random() < truthProbability(epsilon)) return truth
    val others = PRESSURE_CATEGORIES.filter { it != truth }
    val i = min(others.size - 1, floor(random() * others.size).toInt())
    return others[i]
}

fun screeningBlocker(results: ScreeningResults): String? = topBlocker(
    results.trials.filter { it.group == Group.NOT_A_MATCH }.map { t -> t.criteria.filter { it.outcome == Outcome.FAIL }.flatMap { it.facts } },
)

fun pressureDue(optedIn: Boolean, lastSentAt: String?, isDemo: Boolean, nowIso: String): Boolean {
    if (!optedIn || isDemo) return false
    val last = lastSentAt?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return true
    return Instant.parse(nowIso).toEpochMilli() - last.toEpochMilli() >= PRESSURE_REPORT_INTERVAL_DAYS * 86_400_000L
}

data class PressureReport(val send: String, val memo: Map<String, String>)

fun pressureReport(results: ScreeningResults, random: () -> Double, memo: Map<String, String> = emptyMap()): PressureReport? {
    val truth = screeningBlocker(results) ?: return null
    val kept = memo[truth]?.takeIf { it in PRESSURE_CATEGORIES }
    val send = kept ?: randomize(truth, random)
    return PressureReport(send, memo + (truth to send))
}

data class PressureEstimate(val category: String, val share: Double, val estimate: Long)

data class PressureMap(val reports: Int, val enough: Boolean, val categories: List<PressureEstimate>, val suppressed: Int)

/** Debiases raw totals into estimates, with suppression (the same rule as the web). */
fun estimatePressure(counts: Map<String, Int>, epsilon: Double = PRESSURE_EPSILON): PressureMap {
    val raw = PRESSURE_CATEGORIES.map { c -> counts[c]?.takeIf { it > 0 } ?: 0 }
    val n = raw.sum()
    if (n < PRESSURE_MIN_REPORTS) return PressureMap(n, false, emptyList(), 0)
    val p = truthProbability(epsilon)
    val q = (1 - p) / (K - 1)
    val est = raw.map { c -> max(0.0, (c - n * q) / (p - q)) }
    val total = est.sum().takeIf { it > 0 } ?: 1.0
    val shown = ArrayList<PressureEstimate>()
    var suppressed = 0
    PRESSURE_CATEGORIES.forEachIndexed { i, c ->
        val e = est[i]
        if (e < PRESSURE_MIN_ESTIMATE) suppressed++ else shown += PressureEstimate(c, e / total, e.roundToLong())
    }
    shown.sortWith(compareByDescending<PressureEstimate> { it.estimate }.thenBy { it.category })
    return PressureMap(n, true, shown, suppressed)
}
