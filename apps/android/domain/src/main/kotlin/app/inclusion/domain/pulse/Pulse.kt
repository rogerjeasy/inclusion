// Daily Pulse, deterministic half (mirror apps/web/src/domain/pulse/pulse.ts and
// apps/web/src/application/pulse/agenda.ts). The triage engine evaluates triage-program-1 over the
// check-ins (its rules and its self-care tips); trends, weight change, the weekly Symptom Story, ECOG
// drift proposals and the visit-agenda items come from the same data. No model anywhere.
// packages/conformance/triage keeps the three engines equal.
package app.inclusion.domain.pulse

import app.inclusion.domain.engine.addDays
import app.inclusion.domain.engine.formatIsoDate
import app.inclusion.domain.engine.jsRound
import app.inclusion.domain.engine.parseIsoDate
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull

/** The tap-scale symptoms, in the order the check-in shows them. */
val SYMPTOMS: List<String> = listOf(
    "fatigue", "pain", "decreased_appetite", "nausea", "vomiting", "diarrhea", "constipation",
    "mouth_sores", "shortness_of_breath", "numbness_tingling", "chills",
)
val ATTRIBUTES: List<String> = listOf("frequency", "severity", "interference")

/** Which PRO-CTCAE attributes each symptom is rated on (as in triage-program-1). */
val SYMPTOM_ATTRIBUTES: Map<String, List<String>> = mapOf(
    "mouth_sores" to listOf("severity", "interference"),
    "decreased_appetite" to listOf("severity", "interference"),
    "nausea" to listOf("frequency", "severity"),
    "vomiting" to listOf("frequency", "severity"),
    "diarrhea" to listOf("frequency"),
    "constipation" to listOf("severity"),
    "shortness_of_breath" to listOf("severity", "interference"),
    "fatigue" to listOf("severity", "interference"),
    "pain" to listOf("frequency", "severity", "interference"),
    "numbness_tingling" to listOf("severity", "interference"),
    "chills" to listOf("frequency", "severity"),
)

const val FEVER_C = 38.0
const val MIN_TEMPERATURE_C = 34.0
const val MAX_TEMPERATURE_C = 43.0

/** symptom -> attribute -> 0..4. A symptom left out was rated "none". */
typealias Ratings = Map<String, Map<String, Int>>

data class PulseItem(val symptom: String, val attribute: String, val value: Int, val quote: String)

enum class TriageLevel { RED, AMBER, GREEN }

data class StoredTriage(val level: TriageLevel, val rules: List<String>, val revision: Int)

data class CheckIn(
    val date: String,
    val at: String,
    val ratings: Ratings,
    val temperatureC: Double? = null,
    val note: String? = null,
    val items: List<PulseItem> = emptyList(),
    val triage: StoredTriage? = null,
    /** Body weight in kg, one decimal (optional; the trend goes to the visit agenda). */
    val weightKg: Double? = null,
)

// ---------- triage-program-1 ----------

sealed interface Condition {
    data class TemperatureAtLeast(val celsius: Double) : Condition
    data class ScoreAtLeast(val symptom: String, val attribute: String, val value: Int) : Condition
    data class Sustained(val days: Int, val whenTrue: Condition) : Condition
    data class AnyOf(val args: List<Condition>) : Condition
    data class AllOf(val args: List<Condition>) : Condition
}

data class Cite(val source: String, val span: String)
data class TriageRule(val id: String, val level: TriageLevel, val whenTrue: Condition, val message: String, val cites: List<Cite>)
data class TriageSource(val id: String, val publisher: String, val title: String, val url: String)
/** A self-care tip: shown under the day's triage when [whenTrue] holds; never changes the level. */
data class TriageTip(val id: String, val whenTrue: Condition, val message: String, val cites: List<Cite>)
data class TriageProgram(val revision: Int, val rules: List<TriageRule>, val sources: List<TriageSource>, val tips: List<TriageTip> = emptyList())

object TriageProgramJson {
    private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun JsonObject.num(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
    private fun JsonObject.int(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull

    private fun condition(e: JsonElement?, depth: Int = 0): Condition? {
        val o = e as? JsonObject ?: return null
        if (depth > 6) return null
        return when (o.str("op")) {
            "temperatureAtLeast" -> o.num("celsius")?.let { Condition.TemperatureAtLeast(it) }
            "scoreAtLeast" -> {
                val s = o.str("symptom") ?: return null
                val a = o.str("attribute") ?: return null
                val v = o.int("value") ?: return null
                Condition.ScoreAtLeast(s, a, v)
            }
            "sustained" -> {
                val d = o.int("days") ?: return null
                condition(o["when"], depth + 1)?.let { Condition.Sustained(d, it) }
            }
            "any", "all" -> {
                val args = (o["args"] as? JsonArray)?.map { condition(it, depth + 1) ?: return null } ?: return null
                if (args.isEmpty()) null else if (o.str("op") == "any") Condition.AnyOf(args) else Condition.AllOf(args)
            }
            else -> null
        }
    }

    private fun cites(x: JsonObject): List<Cite> = (x["cites"] as? JsonArray)?.mapNotNull { c ->
        (c as? JsonObject)?.let { Cite(it.str("source") ?: return@mapNotNull null, it.str("span") ?: return@mapNotNull null) }
    }.orEmpty()

    /** A light structural check (the full gates ran before publishing); anything unexpected is null. */
    fun parse(raw: JsonElement?): TriageProgram? {
        val o = raw as? JsonObject ?: return null
        if (o.str("programVersion") != "triage-program-1") return null
        val revision = o.int("revision") ?: return null
        val rules = (o["rules"] as? JsonArray ?: return null).map { r ->
            val x = r as? JsonObject ?: return null
            val level = when (x.str("level")) { "RED" -> TriageLevel.RED; "AMBER" -> TriageLevel.AMBER; else -> return null }
            val cites = cites(x)
            if (cites.isEmpty()) return null
            TriageRule(x.str("id") ?: return null, level, condition(x["when"]) ?: return null, x.str("message") ?: return null, cites)
        }
        val sources = (o["sources"] as? JsonArray ?: return null).mapNotNull { s ->
            (s as? JsonObject)?.let { TriageSource(it.str("id") ?: return@mapNotNull null, it.str("publisher") ?: "", it.str("title") ?: "", it.str("url") ?: "") }
        }
        val tips = when (val t = o["tips"]) {
            null -> emptyList()
            is JsonArray -> t.map { e ->
                val x = e as? JsonObject ?: return null
                val cites = cites(x)
                if (cites.isEmpty()) return null
                TriageTip(x.str("id") ?: return null, condition(x["when"]) ?: return null, x.str("message") ?: return null, cites)
            }
            else -> return null
        }
        val fever = rules.any { it.level == TriageLevel.RED && (it.whenTrue as? Condition.TemperatureAtLeast)?.let { c -> c.celsius <= FEVER_C } == true }
        return if (fever) TriageProgram(revision, rules, sources, tips) else null
    }

    /** The newer valid program (by revision), else [fallback]. */
    fun newest(fallback: TriageProgram, candidate: JsonElement?): TriageProgram {
        val p = parse(candidate)
        return if (p != null && p.revision > fallback.revision) p else fallback
    }
}

// ---------- numbers ----------

private fun round1(x: Double): Double = jsRound(x * 10) / 10
private fun tenths(x: Double): Double = jsRound(x * 10)

fun fahrenheitToCelsius(f: Double): Double = round1((f - 32) * 5 / 9)
fun celsiusToFahrenheit(c: Double): Double = round1(c * 9 / 5 + 32)

fun cleanTemperature(c: Double): Double? {
    if (!c.isFinite()) return null
    val r = round1(c)
    return if (r >= MIN_TEMPERATURE_C && r <= MAX_TEMPERATURE_C) r else null
}

const val MIN_WEIGHT_KG = 20.0
const val MAX_WEIGHT_KG = 300.0
private const val KG_PER_POUND = 0.45359237

fun poundsToKg(lb: Double): Double = round1(lb * KG_PER_POUND)
fun kgToPounds(kg: Double): Double = round1(kg / KG_PER_POUND)

/** A plausible body weight in kg (one decimal), or null. */
fun cleanWeight(kg: Double): Double? {
    if (!kg.isFinite()) return null
    val r = round1(kg)
    return if (r >= MIN_WEIGHT_KG && r <= MAX_WEIGHT_KG) r else null
}

fun score(c: CheckIn?, symptom: String, attribute: String): Int {
    val v = c?.ratings?.get(symptom)?.get(attribute) ?: return 0
    return if (v in 0..4) v else 0
}

fun worst(c: CheckIn, symptom: String): Int = ATTRIBUTES.maxOf { score(c, symptom, it) }

fun mergeItems(ratings: Ratings, items: List<PulseItem>): Ratings {
    val out = ratings.mapValues { it.value.toMutableMap() }.toMutableMap()
    for (i in items) {
        val r = out.getOrPut(i.symptom) { mutableMapOf() }
        r[i.attribute] = maxOf(r[i.attribute] ?: 0, i.value)
    }
    return out
}

// ---------- days ----------

private fun shift(date: String, days: Long): String = parseIsoDate(date)?.let { formatIsoDate(addDays(it, days)) } ?: date

fun lastDays(end: String, n: Int): List<String> = (0 until n).map { shift(end, (it - (n - 1)).toLong()) }

private fun byDate(checkins: List<CheckIn>): Map<String, CheckIn> {
    val m = LinkedHashMap<String, CheckIn>()
    for (c in checkins) {
        val prev = m[c.date]
        if (prev == null || prev.at <= c.at) m[c.date] = c
    }
    return m
}

// ---------- triage ----------

data class FiredRule(val id: String, val level: TriageLevel, val message: String, val cites: List<Cite>)
/** A self-care tip whose condition holds today. */
data class ShownTip(val id: String, val message: String, val cites: List<Cite>)
data class TriageResult(val level: TriageLevel, val fired: List<FiredRule>, val revision: Int, val tips: List<ShownTip> = emptyList())

private fun holds(cond: Condition, date: String, days: Map<String, CheckIn>, depth: Int): Boolean {
    val today = days[date]
    return when (cond) {
        is Condition.TemperatureAtLeast -> today?.temperatureC?.let { tenths(it) >= tenths(cond.celsius) } == true
        is Condition.ScoreAtLeast -> score(today, cond.symptom, cond.attribute) >= cond.value
        is Condition.Sustained -> depth == 0 && (0 until cond.days).all { k ->
            val d = shift(date, -k.toLong())
            days.containsKey(d) && holds(cond.whenTrue, d, days, depth + 1)
        }
        is Condition.AnyOf -> cond.args.any { holds(it, date, days, depth) }
        is Condition.AllOf -> cond.args.all { holds(it, date, days, depth) }
    }
}

/** Triage for the check-in on [date], with the earlier check-ins as history. */
fun triage(program: TriageProgram, checkins: List<CheckIn>, date: String): TriageResult {
    val days = byDate(checkins.filter { it.date <= date })
    val fired = if (!days.containsKey(date)) emptyList() else program.rules.filter { holds(it.whenTrue, date, days, 0) }
        .map { FiredRule(it.id, it.level, it.message, it.cites) }
    val tips = if (!days.containsKey(date)) emptyList() else program.tips.filter { holds(it.whenTrue, date, days, 0) }
        .map { ShownTip(it.id, it.message, it.cites) }
    val ordered = fired.filter { it.level == TriageLevel.RED } + fired.filter { it.level == TriageLevel.AMBER }
    return TriageResult(ordered.firstOrNull()?.level ?: TriageLevel.GREEN, ordered, program.revision, tips)
}

// ---------- trends ----------

fun symptomSeries(checkins: List<CheckIn>, symptom: String, end: String, n: Int): List<Int?> {
    val days = byDate(checkins)
    return lastDays(end, n).map { d -> days[d]?.let { worst(it, symptom) } }
}

fun temperatureSeries(checkins: List<CheckIn>, end: String, n: Int): List<Double?> {
    val days = byDate(checkins)
    return lastDays(end, n).map { days[it]?.temperatureC }
}

fun fatigueStreak(checkins: List<CheckIn>, end: String): Int {
    val days = byDate(checkins)
    var d = if (days.containsKey(end)) end else shift(end, -1)
    var n = 0
    while (true) {
        val c = days[d] ?: return n
        if (score(c, "fatigue", "severity") < 2) return n
        n++
        d = shift(d, -1)
    }
}

/** The first and the latest weight logged in the window, and the percent lost (negative: gained). */
data class WeightChange(val fromKg: Double, val fromDate: String, val toKg: Double, val toDate: String, val lossPercent: Double)

const val WEIGHT_WINDOW_DAYS = 30

fun weightChange(checkins: List<CheckIn>, end: String, n: Int = WEIGHT_WINDOW_DAYS): WeightChange? {
    val days = byDate(checkins)
    val weighed = lastDays(end, n).mapNotNull { d -> days[d]?.weightKg?.let { d to it } }
    if (weighed.size < 2) return null
    val (fromDate, from) = weighed.first()
    val (toDate, to) = weighed.last()
    return WeightChange(from, fromDate, to, toDate, round1((from - to) / from * 100))
}

// ---------- fact drift (ECOG) ----------

data class DriftProposal(val fact: String, val value: Int, val days: Int, val window: Int)

const val DRIFT_WINDOW = 7
const val DRIFT_MIN_DAYS = 5

fun activityLimit(c: CheckIn): Int = maxOf(score(c, "fatigue", "interference"), score(c, "pain", "interference"), score(c, "shortness_of_breath", "interference"))

fun driftProposals(checkins: List<CheckIn>, end: String, currentEcog: Int?): List<DriftProposal> {
    val days = byDate(checkins)
    val limits = lastDays(end, DRIFT_WINDOW).mapNotNull { days[it]?.let(::activityLimit) }
    val at3 = limits.count { it >= 3 }
    val at4 = limits.count { it >= 4 }
    val proposal = when {
        at4 >= DRIFT_MIN_DAYS -> 3 to at4
        at3 >= DRIFT_MIN_DAYS -> 2 to at3
        else -> return emptyList()
    }
    if (currentEcog != null && currentEcog >= proposal.first) return emptyList()
    return listOf(DriftProposal("ecog", proposal.first, proposal.second, DRIFT_WINDOW))
}

// ---------- weekly Symptom Story ----------

data class StorySymptom(val symptom: String, val values: List<Int?>, val worst: Int, val daysAtLeast2: Int)
data class StoryTemperature(val values: List<Double?>, val max: Double?, val feverDays: Int)
data class SymptomStory(
    val from: String,
    val to: String,
    val days: List<String>,
    val logged: Int,
    val symptoms: List<StorySymptom>,
    val temperature: StoryTemperature,
    val red: Int,
    val amber: Int,
)

fun symptomStory(checkins: List<CheckIn>, end: String, n: Int = DRIFT_WINDOW): SymptomStory {
    val days = lastDays(end, n)
    val map = byDate(checkins)
    val inWeek = days.mapNotNull { map[it] }
    val symptoms = SYMPTOMS.map { s ->
        val values = symptomSeries(checkins, s, end, n)
        val rated = values.filterNotNull()
        StorySymptom(s, values, rated.maxOrNull() ?: 0, rated.count { it >= 2 })
    }.filter { it.worst > 0 }.sortedWith(compareByDescending<StorySymptom> { it.worst }.thenByDescending { it.daysAtLeast2 })
    val temps = temperatureSeries(checkins, end, n)
    val measured = temps.filterNotNull()
    return SymptomStory(
        days.first(), end, days, inWeek.size, symptoms,
        StoryTemperature(temps, measured.maxOrNull(), measured.count { tenths(it) >= tenths(FEVER_C) }),
        inWeek.count { it.triage?.level == TriageLevel.RED },
        inWeek.count { it.triage?.level == TriageLevel.AMBER },
    )
}

// ---------- visit agenda (Visit Loop contract) ----------

/** One item for the visit agenda (mirror apps/web/src/application/patient/agendaContribution.ts). */
data class AgendaContribution(
    val id: String,
    /** symptom | result | unknown | door */
    val kind: String,
    /** 0 (for the record) to 3 (call before the visit). */
    val urgency: Int,
    /** A catalog key with dots, e.g. pulse.agenda.fever (Android resource: dots become "_"). */
    val messageKey: String,
    val params: Map<String, Any>,
    val sourceRef: String,
)

const val AGENDA_WINDOW_DAYS = 14
const val ACTIVITY_STREAK_DAYS = 3
/** Weight lost (percent) before the agenda raises it: CTCAE grade 1 starts at 5%, grade 2 at 10%. */
const val WEIGHT_LOSS_PERCENT = 5.0
const val WEIGHT_LOSS_SOONER_PERCENT = 10.0

fun pulseAgendaItems(checkins: List<CheckIn>, now: String): List<AgendaContribution> {
    val today = now.take(10)
    val window = lastDays(today, AGENDA_WINDOW_DAYS).toSet()
    val recent = checkins.filter { it.date in window }.sortedBy { it.date }
    val out = mutableListOf<AgendaContribution>()
    val fevers = recent.filter { c -> c.temperatureC?.let { jsRound(it * 10) >= FEVER_C * 10 } == true }
    fevers.lastOrNull()?.let { last ->
        out += AgendaContribution(
            "pulse-fever", "symptom", 3, "pulse.agenda.fever",
            mapOf("days" to fevers.size, "max" to fevers.maxOf { it.temperatureC ?: 0.0 }, "date" to last.date),
            "pulse:checkin:${last.date}",
        )
    }
    for (s in SYMPTOMS) {
        val rated = recent.map { worst(it, s) }
        val days = rated.count { it >= 2 }
        if (days == 0) continue
        out += AgendaContribution(
            "pulse-symptom-$s", "symptom", if ((rated.maxOrNull() ?: 0) >= 3) 2 else 1,
            "pulse.agenda.symptoms.$s", mapOf("days" to days, "window" to AGENDA_WINDOW_DAYS), "pulse:symptom:$s",
        )
    }
    weightChange(checkins, today)?.takeIf { it.lossPercent >= WEIGHT_LOSS_PERCENT }?.let { w ->
        out += AgendaContribution(
            "pulse-weight", "symptom", if (w.lossPercent >= WEIGHT_LOSS_SOONER_PERCENT) 2 else 1, "pulse.agenda.weight",
            mapOf("percent" to w.lossPercent, "from" to w.fromKg, "to" to w.toKg, "date" to w.fromDate, "window" to WEIGHT_WINDOW_DAYS),
            "pulse:trend:weight",
        )
    }
    val streak = fatigueStreak(checkins, today)
    if (streak >= ACTIVITY_STREAK_DAYS) {
        out += AgendaContribution("pulse-activity", "unknown", 1, "pulse.agenda.activity", mapOf("days" to streak), "pulse:trend:activity")
    }
    // Stable: equal urgency keeps the order above.
    return out.withIndex().sortedWith(compareByDescending<IndexedValue<AgendaContribution>> { it.value.urgency }.thenBy { it.index }).map { it.value }
}
