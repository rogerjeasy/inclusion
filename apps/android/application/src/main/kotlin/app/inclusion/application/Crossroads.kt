// Crossroads (mirror apps/web/src/application/crossroads): the paths the patient builds, the
// comparison table with cell IDs, the on-device narrative validator (fail closed to a template),
// the Keep-doors-open brief section and the saved scenarios. The JSON of a scenario and of the
// brief section is identical to the web's, so a brief shared from a phone opens in the web viewer.
package app.inclusion.application

import app.inclusion.domain.engine.BurdenItem
import app.inclusion.domain.engine.CalendarEntry
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.CrossroadsOutcome
import app.inclusion.domain.engine.CrossroadsPath
import app.inclusion.domain.engine.CrossroadsPathKind
import app.inclusion.domain.engine.CrossroadsResult
import app.inclusion.domain.engine.CrossroadsStatus
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.ScreeningResults
import app.inclusion.domain.engine.factDef
import app.inclusion.domain.engine.stopMonths
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.put

const val MIN_PATHS = 2
const val MAX_PATHS = 4
const val DEFAULT_STOP_MONTHS = 6
val STOP_CHOICES = listOf(3, 6, 12)
const val MAX_SAVED_SCENARIOS = 10

/** A path as the patient built it. [label] is the drug name they typed or picked, if any. */
data class PathSpec(
    val kind: CrossroadsPathKind,
    val therapyClass: String? = null,
    val nctId: String? = null,
    val label: String? = null,
)

data class CrossroadsScenario(
    val id: String,
    val name: String,
    val savedAt: String,
    val stopAfterMonths: Int,
    val paths: List<PathSpec>,
)

fun pathLetter(index: Int): String = ('A' + index).toString()

fun toEnginePaths(specs: List<PathSpec>): List<CrossroadsPath> =
    specs.take(MAX_PATHS).mapIndexed { i, s -> CrossroadsPath(pathLetter(i), s.kind, s.therapyClass, s.nctId) }

fun isComplete(s: PathSpec): Boolean = when (s.kind) {
    CrossroadsPathKind.WATCH -> true
    CrossroadsPathKind.THERAPY -> !s.therapyClass.isNullOrEmpty()
    else -> !s.nctId.isNullOrEmpty()
}

fun canCompare(specs: List<PathSpec>): Boolean = specs.size in MIN_PATHS..MAX_PATHS && specs.all(::isComplete)

/** The therapy a demo's synthetic story names at progression (demo only; the app never picks one). */
val DEMO_THERAPY: Map<String, Pair<String, String>> = mapOf(
    "rosa" to ("ADC_TOPO1" to "Sacituzumab govitecan"),
    "daniel" to ("PLATINUM" to "Carboplatin"),
    "mei" to ("ADC_TOPO1" to "Trastuzumab deruxtecan"),
)

/**
 * The other standard option each demo story weighs against it (the comparator arms of the trials
 * behind them, public NCI PDQ summaries): Mei, trastuzumab emtansine (DESTINY-Breast03,
 * NCT03529110); Rosa, eribulin, a chemotherapy of physician's choice (ASCENT, NCT02574455).
 */
val DEMO_COMPARATOR: Map<String, Pair<String, String>> = mapOf(
    "rosa" to ("CHEMOTHERAPY" to "Eribulin"),
    "mei" to ("ADC_OTHER" to "Trastuzumab emtansine"),
)

/**
 * Starting paths: a therapy (class left to the patient outside a demo; a demo story adds its other
 * option), the top possible match, a calendar door, waiting. With a second therapy the calendar
 * door gives way so waiting stays in the table.
 */
fun defaultPaths(
    results: ScreeningResults,
    calendar: List<CalendarEntry>,
    therapy: Pair<String, String>?,
    comparator: Pair<String, String>? = null,
): List<PathSpec> {
    val out = arrayListOf(therapy?.let { PathSpec(CrossroadsPathKind.THERAPY, it.first, label = it.second) } ?: PathSpec(CrossroadsPathKind.THERAPY))
    if (therapy != null && comparator != null) out += PathSpec(CrossroadsPathKind.THERAPY, comparator.first, label = comparator.second)
    val byId = results.trials.associateBy { it.nctId }
    val top = results.ranking.firstOrNull { byId[it]?.group == Group.POSSIBLE_MATCH } ?: results.ranking.firstOrNull()
    top?.let { out += PathSpec(CrossroadsPathKind.TRIAL, nctId = it) }
    if (out.size < MAX_PATHS - 1) calendar.firstOrNull { it.nctId != top }?.let { out += PathSpec(CrossroadsPathKind.TRIAL_ON_DATE, nctId = it.nctId) }
    out += PathSpec(CrossroadsPathKind.WATCH)
    return out.take(MAX_PATHS)
}

/** A standard treatment the patient already looked at (Door Check), to open Crossroads on. */
data class TherapySeed(val therapyClass: String, val label: String)

/** Door Check's hand-off, checked like a vault read: a known drug type and a short label, or null. */
fun therapySeed(therapyClass: String?, label: String?): TherapySeed? {
    val classes = factDef("prior_therapy_classes")?.domain.orEmpty()
    if (therapyClass == null || therapyClass !in classes) return null
    return TherapySeed(therapyClass, label?.trim()?.takeIf { it.isNotEmpty() }?.take(80) ?: therapyClass)
}

/**
 * The starting paths with the patient's own treatment as path A (mirror withTherapy on the web):
 * a therapy path it would duplicate (same class, or none picked yet) gives way, and when that makes
 * one path too many, the last other therapy path gives way so the trial and waiting stay.
 */
fun withTherapy(paths: List<PathSpec>, seed: TherapySeed): List<PathSpec> {
    val out = arrayListOf(PathSpec(CrossroadsPathKind.THERAPY, seed.therapyClass, label = seed.label))
    out += paths.filter { it.kind != CrossroadsPathKind.THERAPY || (it.therapyClass != null && it.therapyClass != seed.therapyClass) }
    if (out.size > MAX_PATHS) {
        val last = out.indexOfLast { it.kind == CrossroadsPathKind.THERAPY }
        if (last > 0) out.removeAt(last)
    }
    return out.take(MAX_PATHS)
}

// ---------- the comparison table ----------

enum class CellRow(val key: String) { OPEN("open"), CLOSED("closed"), AFTER("after"), DATES("dates"), START("start"), STOP("stop"), VISITS("visits"), TRIP("trip"), TRAVEL("travel"), DISTANCE("distance"), BIOPSY("biopsy"), PLACEBO("placebo") }

data class Cell(val id: String, val row: CellRow, val value: String?)

data class DoorRef(val nctId: String, val title: String, val spans: List<String>)

data class DatedDoor(val nctId: String, val title: String, val date: String)

data class PathColumn(
    val letter: String,
    val kind: CrossroadsPathKind,
    val status: CrossroadsStatus,
    val label: String?,
    val therapyClass: String?,
    val nctId: String?,
    val trialTitle: String?,
    val outcome: CrossroadsOutcome,
    val closed: List<DoorRef>,
    val stillOpen: List<DoorRef>,
    val opened: List<DoorRef>,
    val opensOn: List<DatedDoor>,
    val burden: List<BurdenItem>,
    val cells: Map<CellRow, Cell>,
)

data class ComparisonTable(val now: String, val stopAfterMonths: Int, val openNow: Int, val columns: List<PathColumn>)

/** JS `String(n)` for the whole numbers the table holds. */
private fun numText(n: Number): String = if (n is Double && n % 1.0 != 0.0) n.toString() else n.toLong().toString()

fun buildTable(result: CrossroadsResult, specs: List<PathSpec>, programs: Map<String, CriteriaProgram>): ComparisonTable {
    fun title(id: String) = programs[id]?.title ?: id
    fun ref(id: String, criteria: List<String> = emptyList()) =
        DoorRef(id, title(id), programs[id]?.hard.orEmpty().filter { it.id in criteria }.map { it.span })
    val columns = result.paths.mapIndexed { i, o ->
        val spec = specs.getOrNull(i)
        val own = o.nctId?.let { programs[it] }
        val ok = o.status == CrossroadsStatus.OK
        fun cell(row: CellRow, v: String?) = Cell("${o.pathId}.${row.key}", row, v)
        fun burden(item: String) = own?.burden?.firstOrNull { it.item == item }?.value
        val visits = o.travel?.visitsPerMonthTenths
        PathColumn(
            letter = o.pathId,
            kind = o.kind,
            status = o.status,
            label = when (o.kind) {
                CrossroadsPathKind.THERAPY -> spec?.label ?: o.therapyClass ?: spec?.therapyClass
                CrossroadsPathKind.WATCH -> null
                else -> o.nctId
            },
            therapyClass = o.therapyClass,
            nctId = o.nctId,
            trialTitle = own?.title,
            outcome = o,
            closed = o.closed.map { ref(it.nctId, it.criteria) },
            stillOpen = o.stillOpen.map { ref(it) },
            opened = o.opened.map { ref(it.nctId) },
            opensOn = o.opensOn.map { DatedDoor(it.nctId, title(it.nctId), it.date) },
            burden = own?.burden.orEmpty(),
            cells = linkedMapOf(
                CellRow.OPEN to cell(CellRow.OPEN, numText(o.openNow.size)),
                CellRow.CLOSED to cell(CellRow.CLOSED, if (ok) numText(o.closed.size) else null),
                CellRow.AFTER to cell(CellRow.AFTER, if (ok) numText(o.stillOpen.size + o.opened.size) else null),
                CellRow.DATES to cell(CellRow.DATES, if (ok) numText(o.opensOn.size) else null),
                CellRow.START to cell(CellRow.START, o.startDate),
                CellRow.STOP to cell(CellRow.STOP, o.stopDate),
                CellRow.VISITS to cell(CellRow.VISITS, visits?.let { "%d.%d".format(it / 10, it % 10) }),
                CellRow.TRIP to cell(CellRow.TRIP, o.travel?.roundTripMinutes?.let(::numText)),
                CellRow.TRAVEL to cell(CellRow.TRAVEL, o.travel?.monthlyMinutes?.let(::numText)),
                CellRow.DISTANCE to cell(CellRow.DISTANCE, o.travel?.let { numText(Math.round(it.km)) }),
                CellRow.BIOPSY to cell(CellRow.BIOPSY, burden("NEW_BIOPSY")),
                CellRow.PLACEBO to cell(CellRow.PLACEBO, burden("PLACEBO")),
            ),
        )
    }
    return ComparisonTable(result.now, result.stopAfterMonths, result.openNow.size, columns)
}

fun cellIndex(t: ComparisonTable): Map<String, Cell> = t.columns.flatMap { it.cells.values }.associateBy { it.id }

// ---------- the narrative (ONLY_ON_DEVICE, fail closed) ----------

data class NarrativeSentence(val text: String, val cites: List<String>)

const val MAX_NARRATIVE_SENTENCES = 6
private const val MAX_SENTENCE = 260

private val LANGUAGE_NAME = mapOf("en" to "English", "fr" to "French", "es" to "Spanish", "de" to "German", "it" to "Italian")

private val ROW_MEANING = mapOf(
    CellRow.OPEN to "trials open today", CellRow.CLOSED to "of those, trials that would close",
    CellRow.AFTER to "trials still open if the path stops working", CellRow.DATES to "trials that would open later on a date",
    CellRow.START to "start date", CellRow.STOP to "date the path is assumed to stop working",
    CellRow.VISITS to "study visits per month", CellRow.TRIP to "travel minutes for each round trip to the study site",
    CellRow.TRAVEL to "travel minutes per month",
    CellRow.DISTANCE to "km to the nearest study site", CellRow.BIOPSY to "new biopsy", CellRow.PLACEBO to "placebo",
)

private fun pathName(c: PathColumn): String = when (c.kind) {
    CrossroadsPathKind.THERAPY -> "standard therapy now (${c.therapyClass ?: "unknown class"})"
    CrossroadsPathKind.TRIAL -> "join trial ${c.nctId ?: ""} now"
    CrossroadsPathKind.TRIAL_ON_DATE -> "trial ${c.nctId ?: ""} from its calendar date"
    CrossroadsPathKind.WATCH -> "wait and watch"
}

/** The prompt: the table's cells only, each with its ID. Nothing else about the patient. */
fun narrativePrompt(t: ComparisonTable, language: String): String {
    val lines = ArrayList<String>()
    for (c in t.columns) {
        if (c.status != CrossroadsStatus.OK) continue
        lines += "Path ${c.letter}: ${pathName(c)}"
        for (row in CellRow.entries) {
            val cell = c.cells.getValue(row)
            if (cell.value != null) lines += "${cell.id} (${ROW_MEANING.getValue(row)}): ${cell.value}"
        }
    }
    return (
        listOf(
            "You describe a table that compares possible paths after a cancer scan, for a conversation",
            "with an oncologist. Use ONLY the cells below.",
            "Each path is assumed to stop working after ${t.stopAfterMonths} months.",
            "Rules:",
            "- Write 2 to 5 short, plain sentences (grade 6 reading level).",
            "- Write in ${LANGUAGE_NAME[language] ?: "English"}.",
            "- Every sentence must list in \"cites\" the IDs (like \"A.closed\") of the cells it uses.",
            "- Never recommend, rank or prefer a path. Never say better, best, should, or which to choose.",
            "- Never mention survival, response, how well a treatment works, or whether the reader can join a trial.",
            "- Only use numbers and dates that appear in the cited cells.",
            "",
            "CELLS",
        ) + lines + listOf("", "Return JSON: {\"sentences\":[{\"text\":\"...\",\"cites\":[\"A.closed\"]}]}")
        ).joinToString("\n")
}

/**
 * Advice, ranking, prognosis or a verdict about the reader, in the five app languages: the web's
 * word lists, checked equal by the shared vectors (packages/conformance/crossroads).
 */
val FORBIDDEN_WORDS = listOf(
    "recommend\\w*|should|best|better|worse|prefer\\w*|ideal|optimal|choose|wisest",
    "survival|survive|efficacy|effective\\w*|response rate|cure\\w*|prognosis|life expectancy",
    "eligible|ineligible|qualif\\w+",
    "recommand\\w*|devriez|meilleur\\w*|pire|survie|efficacit\\w*|éligible",
    "recomiend\\w*|recomend\\w*|debería\\w*|mejor\\w*|peor|supervivencia|eficacia|elegible",
    "empfehl\\w*|sollten|besser\\w*|beste\\w*|schlechter\\w*|überleben\\w*|wirksam\\w*|geeignet",
    "raccomand\\w*|dovrebbe|miglior\\w*|peggior\\w*|sopravvivenza|efficacia|idone\\w*",
)

/**
 * A word character in any script. `\b` and `\w` are ASCII-only on the JVM (and in JavaScript), so
 * the edges are spelled out: the same on the JVM, on ART and on the web.
 */
private const val WORD = "[\\p{L}\\p{N}_]"
private val FORBIDDEN = FORBIDDEN_WORDS.map { Regex("(?<!$WORD)(?:${it.replace("\\w", WORD)})(?!$WORD)", RegexOption.IGNORE_CASE) }

private val NUMBER = Regex("\\d+(?:[.,]\\d+)?")
private val CELL_REF = Regex("\\b[A-D]\\.[a-z]+\\b")

private fun unfence(text: String): String {
    val t = text.trim()
    val m = Regex("^```(?:json)?\\s*\\n?([\\s\\S]*?)\\n?```$").find(t)
    return m?.groupValues?.get(1)?.trim() ?: t
}

/** Keeps only sentences that cite real cells and quote nothing else; [] when nothing survives. */
fun validateNarrative(reply: String, t: ComparisonTable): List<NarrativeSentence> {
    val parsed = runCatching { Json.parseToJsonElement(unfence(reply)) }.getOrNull() as? JsonObject ?: return emptyList()
    val list = parsed["sentences"] as? JsonArray ?: return emptyList()
    val cells = cellIndex(t)
    val out = ArrayList<NarrativeSentence>()
    for (raw in list) {
        if (out.size == MAX_NARRATIVE_SENTENCES) break
        val o = raw as? JsonObject ?: continue
        val text = (o["text"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: continue
        val cites = o["cites"] as? JsonArray ?: continue
        val sentence = text.replace(Regex("\\s+"), " ").trim()
        if (sentence.isEmpty() || sentence.length > MAX_SENTENCE) continue
        if (cites.any { (it as? JsonPrimitive)?.isString != true }) continue
        val ids = cites.map { (it as JsonPrimitive).content.trim() }.distinct()
        if (ids.isEmpty()) continue
        val cited = ids.map { cells[it] }
        if (cited.any { it?.value == null }) continue
        if (FORBIDDEN.any { it.containsMatchIn(sentence) }) continue
        val allowed = hashSetOf(t.stopAfterMonths.toString())
        for (c in cited) {
            val v = c?.value ?: continue
            allowed += v
            for (n in NUMBER.findAll(v).map { it.value }) {
                allowed += n
                n.toDoubleOrNull()?.let { d -> allowed += if (d % 1.0 == 0.0) d.toLong().toString() else d.toString() }
            }
        }
        val stripped = CELL_REF.replace(sentence, "")
        if (NUMBER.findAll(stripped).any { it.value !in allowed && it.value.replace(',', '.') !in allowed }) continue
        out += NarrativeSentence(sentence, ids)
    }
    return out
}

/** One template sentence: a catalog key, its parameters and the cells it is built from. */
data class TemplateSentence(val key: String, val letter: String, val params: Map<String, Int>, val cites: List<String>)

fun templateSentences(t: ComparisonTable): List<TemplateSentence> {
    val out = ArrayList<TemplateSentence>()
    for (c in t.columns) {
        if (c.status != CrossroadsStatus.OK) continue
        val k = c.cells
        fun n(r: CellRow) = k.getValue(r).value?.toIntOrNull() ?: 0
        val open = n(CellRow.OPEN); val closed = n(CellRow.CLOSED); val after = n(CellRow.AFTER); val dates = n(CellRow.DATES)
        fun id(r: CellRow) = k.getValue(r).id
        if (c.kind == CrossroadsPathKind.WATCH && closed == 0) {
            out += TemplateSentence("crossroads_tplWatch", c.letter, mapOf("open" to open, "after" to after, "months" to t.stopAfterMonths), listOf(id(CellRow.OPEN), id(CellRow.AFTER)))
        } else {
            out += TemplateSentence("crossroads_tplCloses", c.letter, mapOf("closed" to closed, "open" to open), listOf(id(CellRow.CLOSED), id(CellRow.OPEN)))
            out += TemplateSentence("crossroads_tplKeeps", c.letter, mapOf("after" to after, "months" to t.stopAfterMonths), listOf(id(CellRow.AFTER)))
        }
        if (dates > 0) out += TemplateSentence("crossroads_tplDates", c.letter, mapOf("dates" to dates), listOf(id(CellRow.DATES)))
        k.getValue(CellRow.TRAVEL).value?.toIntOrNull()?.let {
            out += TemplateSentence("crossroads_tplTravel", c.letter, mapOf("minutes" to it), listOf(id(CellRow.TRAVEL)))
        }
    }
    return out
}

// ---------- the Keep-doors-open brief section (same JSON as the web) ----------

fun keepDoorsOpen(t: ComparisonTable, createdAt: String): JsonObject = buildJsonObject {
    put("createdAt", createdAt)
    put("stopAfterMonths", t.stopAfterMonths)
    put("openNow", t.openNow)
    put("paths", JsonArray(t.columns.filter { it.status == CrossroadsStatus.OK }.map { c ->
        buildJsonObject {
            put("letter", c.letter)
            put("kind", c.kind.name)
            put("label", c.label?.let(::JsonPrimitive) ?: JsonNull)
            put("therapyClass", c.therapyClass?.let(::JsonPrimitive) ?: JsonNull)
            put("nctId", c.nctId?.let(::JsonPrimitive) ?: JsonNull)
            put("startDate", c.outcome.startDate?.let(::JsonPrimitive) ?: JsonNull)
            put("stopDate", c.outcome.stopDate?.let(::JsonPrimitive) ?: JsonNull)
            put("openNow", c.outcome.openNow.size)
            put("closed", JsonArray(c.closed.take(20).map { d -> buildJsonObject { put("nctId", d.nctId); put("spans", JsonArray(d.spans.take(3).map(::JsonPrimitive))) } }))
            put("stillOpen", JsonArray(c.stillOpen.take(20).map { JsonPrimitive(it.nctId) }))
            put("opened", JsonArray(c.opened.take(20).map { JsonPrimitive(it.nctId) }))
            put("opensOn", JsonArray(c.opensOn.take(20).map { d -> buildJsonObject { put("nctId", d.nctId); put("date", d.date) } }))
            put("km", c.outcome.travel?.let { JsonPrimitive(Math.round(it.km)) } ?: JsonNull)
            put("monthlyMinutes", c.outcome.travel?.monthlyMinutes?.let(::JsonPrimitive) ?: JsonNull)
        }
    }))
}

// ---------- saved scenarios (the vault copy; trusts nothing it reads back) ----------

private val NCT = Regex("^NCT\\d{8}$")
private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content

private fun parseSpec(raw: JsonElement): PathSpec? {
    val o = raw as? JsonObject ?: return null
    val kind = o.str("kind")?.let { k -> CrossroadsPathKind.entries.firstOrNull { it.name == k } } ?: return null
    val classes = factDef("prior_therapy_classes")?.domain.orEmpty()
    val cls = o.str("therapyClass")?.takeIf { it in classes }
    val nct = o.str("nctId")?.takeIf { NCT.matches(it) }
    val label = o.str("label")?.take(80)
    return PathSpec(
        kind,
        therapyClass = cls.takeIf { kind != CrossroadsPathKind.WATCH },
        nctId = nct.takeIf { kind == CrossroadsPathKind.TRIAL || kind == CrossroadsPathKind.TRIAL_ON_DATE },
        label = label.takeIf { kind == CrossroadsPathKind.THERAPY },
    )
}

fun parseScenarios(raw: JsonElement?): List<CrossroadsScenario> =
    (raw as? JsonArray).orEmpty().mapNotNull { el ->
        val o = el as? JsonObject ?: return@mapNotNull null
        val id = o.str("id") ?: return@mapNotNull null
        val savedAt = o.str("savedAt") ?: return@mapNotNull null
        val paths = (o["paths"] as? JsonArray ?: return@mapNotNull null).mapNotNull(::parseSpec).take(MAX_PATHS)
        if (paths.size < MIN_PATHS) return@mapNotNull null
        val months = (o["stopAfterMonths"] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull ?: DEFAULT_STOP_MONTHS.toDouble()
        CrossroadsScenario(id.take(64), o.str("name")?.take(80) ?: "", savedAt, stopMonths(months), paths)
    }.take(MAX_SAVED_SCENARIOS)

fun scenarioJson(s: CrossroadsScenario): JsonObject = buildJsonObject {
    put("id", s.id)
    put("name", s.name)
    put("savedAt", s.savedAt)
    put("stopAfterMonths", s.stopAfterMonths)
    put("paths", JsonArray(s.paths.map { p ->
        buildJsonObject {
            put("kind", p.kind.name)
            p.therapyClass?.let { put("therapyClass", it) }
            p.nctId?.let { put("nctId", it) }
            p.label?.let { put("label", it) }
        }
    }))
}

/** Newest first; saving again with the same id replaces the old copy. */
fun saveScenario(list: List<CrossroadsScenario>, s: CrossroadsScenario): List<CrossroadsScenario> =
    (listOf(s) + list.filter { it.id != s.id }).take(MAX_SAVED_SCENARIOS)
