// Results Before the Call (RBC-02/03), mirroring apps/web/src/domain/results/results.ts: which
// incoming results are new to the vault, how a lab moved against the patient's own history and the
// lab's range, and which trial doors a new value opens or closes. Pure: no clock, model or I/O.
// Checked against packages/conformance/results/results.json.
package app.inclusion.domain.results

import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.Facts
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.Outcome
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.engine.Verdicts
import app.inclusion.domain.engine.screen
import java.util.Locale
import kotlin.math.floor

/** One coded lab value, as a record states it. Private: it stays on the device. */
data class LabValue(
    val code: String,
    val value: Double,
    val unit: String,
    val date: String,
    val low: Double? = null,
    val high: Double? = null,
    val ref: String? = null,
)

enum class ReportKind { IMAGING, PATHOLOGY }

/** One narrative report. The text stays on the device. */
data class NarrativeReport(
    val kind: ReportKind,
    val code: String,
    val title: String,
    val date: String,
    val text: String,
    val ref: String? = null,
)

/** What identifies a report the vault has seen (no text). */
data class ReportStub(val kind: ReportKind, val code: String, val title: String, val date: String)

fun NarrativeReport.stub(): ReportStub = ReportStub(kind, code, title, date)

data class HeldResults(val labs: List<LabValue>, val reports: List<ReportStub>, val refs: List<String>)

data class ResultsDiff(
    val newLabs: List<LabValue>,
    val backfillLabs: List<LabValue>,
    val newReports: List<NarrativeReport>,
    val backfillReports: List<NarrativeReport>,
    val duplicates: Int,
)

/** Rounds to 4 decimals the same way on every platform (half up). */
fun round4(x: Double): Double = floor(x * 10_000 + 0.5) / 10_000

private val WS = Regex("\\s+")

fun squashText(s: String): String = s.replace(WS, " ").trim().lowercase(Locale.ROOT)

/** The number as JavaScript's String(n) writes it, for keys shared with the web. */
fun jsNumber(x: Double): String =
    if (x.isFinite() && x == floor(x) && kotlin.math.abs(x) < 1e15) x.toLong().toString() else x.toString()

fun labKey(code: String, date: String, value: Double): String = "$code|$date|${jsNumber(round4(value))}"

fun reportKey(kind: ReportKind, date: String, title: String): String = "${kind.name}|$date|${squashText(title)}"

/**
 * Diffs incoming results against what the vault holds. A duplicate's key or FHIR reference is
 * already held (or appeared earlier in the delivery). A new item older than the newest held item of
 * the same test (or report kind) is backfill. Sorted newest first.
 */
fun diffResults(held: HeldResults, labs: List<LabValue>, reports: List<NarrativeReport>): ResultsDiff {
    val keys = held.labs.map { labKey(it.code, it.date, it.value) }.toMutableSet()
    val refs = held.refs.toMutableSet()
    held.labs.forEach { l -> l.ref?.let(refs::add) }
    val latest = HashMap<String, String>()
    for (l in held.labs) if (l.date > (latest[l.code] ?: "")) latest[l.code] = l.date
    var duplicates = 0
    val newLabs = ArrayList<LabValue>()
    val backfillLabs = ArrayList<LabValue>()
    for (l in labs) {
        val k = labKey(l.code, l.date, l.value)
        if (k in keys || (l.ref != null && l.ref in refs)) {
            duplicates++
            continue
        }
        keys.add(k)
        l.ref?.let(refs::add)
        val last = latest[l.code]
        (if (last != null && l.date < last) backfillLabs else newLabs).add(l)
    }
    val rKeys = held.reports.map { reportKey(it.kind, it.date, it.title) }.toMutableSet()
    val rLatest = HashMap<ReportKind, String>()
    for (r in held.reports) if (r.date > (rLatest[r.kind] ?: "")) rLatest[r.kind] = r.date
    val newReports = ArrayList<NarrativeReport>()
    val backfillReports = ArrayList<NarrativeReport>()
    for (r in reports) {
        val k = reportKey(r.kind, r.date, r.title)
        if (k in rKeys || (r.ref != null && r.ref in refs)) {
            duplicates++
            continue
        }
        rKeys.add(k)
        r.ref?.let(refs::add)
        val last = rLatest[r.kind]
        (if (last != null && r.date < last) backfillReports else newReports).add(r)
    }
    val byLab = compareByDescending<LabValue> { it.date }.thenBy { it.code }
    val byReport = compareByDescending<NarrativeReport> { it.date }.thenBy { squashText(it.title) }
    return ResultsDiff(
        newLabs.sortedWith(byLab),
        backfillLabs.sortedWith(byLab),
        newReports.sortedWith(byReport),
        backfillReports.sortedWith(byReport),
        duplicates,
    )
}

// ---------- Trends ----------

enum class RangeFlag { LOW, HIGH, IN_RANGE, NO_RANGE }

data class TrendPoint(val date: String, val value: Double, val flag: RangeFlag)

enum class ChangeKind { FIRST, UP, DOWN, SAME }

enum class RangeMove { BACK_IN_RANGE, OUT_OF_RANGE, NONE }

data class ChangeLine(
    val kind: ChangeKind,
    val to: Double,
    val toDate: String,
    val from: Double? = null,
    val fromDate: String? = null,
    val delta: Double? = null,
    val range: RangeMove,
)

data class Range(val low: Double? = null, val high: Double? = null)

data class Trend(val code: String, val unit: String, val points: List<TrendPoint>, val range: Range?, val change: ChangeLine?)

const val MAX_TREND_POINTS = 24

fun flagOf(value: Double, low: Double?, high: Double?): RangeFlag = when {
    low == null && high == null -> RangeFlag.NO_RANGE
    low != null && value < low -> RangeFlag.LOW
    high != null && value > high -> RangeFlag.HIGH
    else -> RangeFlag.IN_RANGE
}

fun LabValue.flag(): RangeFlag = flagOf(value, low, high)

/** One test's history, oldest first, one point per date (last wins), and the change line. */
fun trendOf(history: List<LabValue>, code: String): Trend {
    val byDate = LinkedHashMap<String, LabValue>()
    for (l in history) if (l.code == code) byDate[l.date] = l
    val values = byDate.values.sortedBy { it.date }.takeLast(MAX_TREND_POINTS)
    val points = values.map { TrendPoint(it.date, it.value, it.flag()) }
    val withRange = values.lastOrNull { it.low != null || it.high != null }
    val range = withRange?.let { Range(it.low, it.high) }
    val last = points.lastOrNull()
    val prev = points.getOrNull(points.size - 2)
    val change = when {
        last == null -> null
        prev == null -> ChangeLine(ChangeKind.FIRST, last.value, last.date, range = RangeMove.NONE)
        else -> {
            val delta = round4(last.value - prev.value)
            val out = { f: RangeFlag -> f == RangeFlag.LOW || f == RangeFlag.HIGH }
            ChangeLine(
                kind = if (delta > 0) ChangeKind.UP else if (delta < 0) ChangeKind.DOWN else ChangeKind.SAME,
                to = last.value,
                toDate = last.date,
                from = prev.value,
                fromDate = prev.date,
                delta = delta,
                range = when {
                    out(prev.flag) && last.flag == RangeFlag.IN_RANGE -> RangeMove.BACK_IN_RANGE
                    prev.flag == RangeFlag.IN_RANGE && out(last.flag) -> RangeMove.OUT_OF_RANGE
                    else -> RangeMove.NONE
                },
            )
        }
    }
    return Trend(code, values.lastOrNull()?.unit ?: "", points, range, change)
}

// ---------- Door changes ----------

data class ResultDoor(val nctId: String, val from: Group, val to: Group)

data class RuleFlips(val category: TestCategory, val nowPass: List<String>, val nowFail: List<String>)

data class ResultDoorChanges(
    val opened: List<ResultDoor>,
    val closed: List<ResultDoor>,
    val shifted: List<ResultDoor>,
    val rules: List<RuleFlips>,
)

private fun dropVerdicts(trials: List<CriteriaProgram>, verdicts: Verdicts, changed: Set<String>): Verdicts {
    val stale = trials.flatMap { t -> t.soft.filter { q -> q.facts.any { it in changed } }.map { it.qhash } }.toSet()
    return verdicts.filterKeys { it !in stale }
}

/**
 * Screens before and after new values with the same engine, and reports the doors that opened or
 * closed and, per test group, the trials whose rules flipped.
 */
fun resultDoorChanges(input: ScreenInput, next: Facts, changed: List<String>): ResultDoorChanges {
    val changedSet = changed.toSet()
    val before = screen(input)
    val after = screen(input.copy(facts = next, verdicts = dropVerdicts(input.trials, input.verdicts, changedSet)))
    val afterById = after.trials.associateBy { it.nctId }
    val opened = ArrayList<ResultDoor>()
    val closed = ArrayList<ResultDoor>()
    val shifted = ArrayList<ResultDoor>()
    val pass = HashMap<TestCategory, MutableSet<String>>()
    val fail = HashMap<TestCategory, MutableSet<String>>()
    for (b in before.trials) {
        val a = afterById[b.nctId] ?: continue
        if (a.group != b.group) {
            val door = ResultDoor(b.nctId, b.group, a.group)
            when {
                a.group == Group.NOT_A_MATCH -> closed.add(door)
                b.group == Group.NOT_A_MATCH -> opened.add(door)
                else -> shifted.add(door)
            }
        }
        val prior = b.criteria.associateBy { it.id }
        for (c in a.criteria) {
            val p = prior[c.id] ?: continue
            for (f in c.facts) {
                if (f !in changedSet) continue
                val category = testForFact(f)?.category ?: continue
                if (p.outcome != Outcome.PASS && c.outcome == Outcome.PASS) pass.getOrPut(category) { mutableSetOf() }.add(b.nctId)
                if (p.outcome != Outcome.FAIL && c.outcome == Outcome.FAIL) fail.getOrPut(category) { mutableSetOf() }.add(b.nctId)
            }
        }
    }
    return ResultDoorChanges(
        opened.sortedBy { it.nctId },
        closed.sortedBy { it.nctId },
        shifted.sortedBy { it.nctId },
        TestCategory.entries.filter { it in pass || it in fail }.map {
            RuleFlips(it, pass[it].orEmpty().sorted(), fail[it].orEmpty().sorted())
        },
    )
}
