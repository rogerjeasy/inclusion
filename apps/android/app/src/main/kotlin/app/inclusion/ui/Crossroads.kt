// Crossroads (mirror apps/web/src/ui/pages/CrossroadsPage.tsx): two to four paths, each with the
// trial doors it leaves open, its burden, travel and a timeline, then a table with cell IDs, a
// summary in plain words (template, or the on-device model's cited sentences), saving and the
// Keep-doors-open section of the brief. For a conversation with the oncologist: never a
// recommendation, no survival or efficacy numbers.
package app.inclusion.ui

import android.content.Context
import android.icu.text.MeasureFormat
import android.icu.util.Measure
import android.icu.util.MeasureUnit
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.CellRow
import app.inclusion.application.ComparisonTable
import app.inclusion.application.CrossroadsScenario
import app.inclusion.application.DEFAULT_STOP_MONTHS
import app.inclusion.application.MAX_PATHS
import app.inclusion.application.MIN_PATHS
import app.inclusion.application.ModelAvailability
import app.inclusion.application.NarrativeSentence
import app.inclusion.application.PathColumn
import app.inclusion.application.PathSpec
import app.inclusion.application.PatientView
import app.inclusion.application.STOP_CHOICES
import app.inclusion.application.TherapySeed
import app.inclusion.application.pathLetter
import app.inclusion.application.templateSentences
import app.inclusion.application.withTherapy
import app.inclusion.domain.engine.CrossroadsEventKind
import app.inclusion.domain.engine.CrossroadsPathKind
import app.inclusion.domain.engine.CrossroadsStatus
import app.inclusion.domain.engine.factDef
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import java.time.Instant

private fun Context.months(n: Int) = t(if (n == 1) R.string.crossroads_monthsOne else R.string.crossroads_monthsOther, "n" to n)

/** A travel time in the device language's short units: "45 min", "2 hr", "9 hr, 20 min" (ICU). */
private fun Context.duration(minutes: Int): String {
    val total = maxOf(0, minutes)
    val f = MeasureFormat.getInstance(resources.configuration.locales[0], MeasureFormat.FormatWidth.SHORT)
    val h = total / 60
    val m = total % 60
    return when {
        h == 0 -> f.format(Measure(m, MeasureUnit.MINUTE))
        m == 0 -> f.format(Measure(h, MeasureUnit.HOUR))
        else -> f.formatMeasures(Measure(h, MeasureUnit.HOUR), Measure(m, MeasureUnit.MINUTE))
    }
}

private fun kindLabel(k: CrossroadsPathKind) = when (k) {
    CrossroadsPathKind.THERAPY -> R.string.crossroads_kindTHERAPY
    CrossroadsPathKind.TRIAL -> R.string.crossroads_kindTRIAL
    CrossroadsPathKind.TRIAL_ON_DATE -> R.string.crossroads_kindTRIAL_ON_DATE
    CrossroadsPathKind.WATCH -> R.string.crossroads_kindWATCH
}

/** What a path is, in a few words: the drug or class, the trial, or waiting. */
fun Context.crossroadsPathName(kind: CrossroadsPathKind, label: String?, therapyClass: String?, nctId: String?): String = when (kind) {
    CrossroadsPathKind.WATCH -> getString(R.string.crossroads_kindWATCH)
    CrossroadsPathKind.THERAPY -> {
        val cls = therapyClass?.let { key("values_$it", it) }
        if (label != null && label != therapyClass) (if (cls != null) "$label ($cls)" else label) else cls ?: getString(R.string.crossroads_kindTHERAPY)
    }
    else -> "${getString(kindLabel(kind))}: ${nctId.orEmpty()}"
}

private val ROW_LABEL = mapOf(
    CellRow.OPEN to R.string.crossroads_rowOpen, CellRow.CLOSED to R.string.crossroads_rowClosed, CellRow.AFTER to R.string.crossroads_rowAfter,
    CellRow.DATES to R.string.crossroads_rowDates, CellRow.START to R.string.crossroads_rowStart, CellRow.STOP to R.string.crossroads_rowStop,
    CellRow.VISITS to R.string.crossroads_rowVisits, CellRow.TRIP to R.string.crossroads_rowTrip, CellRow.TRAVEL to R.string.crossroads_rowTravel, CellRow.DISTANCE to R.string.crossroads_rowDistance,
    CellRow.BIOPSY to R.string.crossroads_rowBiopsy, CellRow.PLACEBO to R.string.crossroads_rowPlacebo,
)

@Composable
fun CrossroadsScreen(
    app: InclusionApplication,
    view: PatientView,
    seed: TherapySeed? = null,
    onSeedUsed: () -> Unit = {},
    onOpenBrief: () -> Unit,
) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var paths by remember { mutableStateOf<List<PathSpec>>(emptyList()) }
    var months by remember { mutableIntStateOf(DEFAULT_STOP_MONTHS) }
    var scenarioId by remember { mutableStateOf<String?>(null) }
    var name by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf<Int?>(null) }
    var narrative by remember { mutableStateOf<List<NarrativeSentence>?>(null) }
    var narrativeNote by remember { mutableIntStateOf(R.string.crossroads_summaryTemplate) }
    // Start from sensible paths; opened from Door Check, the drug just checked is path A.
    LaunchedEffect(view.insights) {
        if (paths.isEmpty()) {
            val defaults = app.patient.crossroadsDefaults()
            paths = if (seed != null && defaults.isNotEmpty()) withTherapy(defaults, seed) else defaults
            if (defaults.isNotEmpty()) onSeedUsed()
        }
    }
    val table = remember(paths, months, view.insights) { app.patient.crossroadsCompare(paths, months) }
    LaunchedEffect(table) { narrative = null; narrativeNote = R.string.crossroads_summaryTemplate }
    fun change(next: List<PathSpec>) { notice = null; paths = next }

    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.crossroads_eyebrow), t(R.string.crossroads_title), t(R.string.crossroads_lede)) }
        item { Banner(t(R.string.crossroads_conversation)) }
        if (view.insights == null) {
            item { SectionCard(t(R.string.crossroads_emptyTitle)) { Muted(t(R.string.crossroads_emptyBody)) } }
            return@Screen
        }
        if (view.isDemo) paths.firstOrNull { it.kind == CrossroadsPathKind.THERAPY && it.label != null }?.label?.let { drug ->
            item { Muted(t(R.string.crossroads_demoStory, "drug" to drug)) }
        }
        item { Text(t(R.string.crossroads_pathsTitle), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold) }
        paths.forEachIndexed { i, spec ->
            item(key = "edit-$i-${spec.kind}") {
                PathEditor(app, view, pathLetter(i), spec, canRemove = paths.size > MIN_PATHS, onChange = { s -> change(paths.mapIndexed { j, p -> if (j == i) s else p }) }, onRemove = { change(paths.filterIndexed { j, _ -> j != i }) })
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (paths.size < MAX_PATHS) OutlinedButton(onClick = { change(paths + PathSpec(CrossroadsPathKind.WATCH)) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_addPath)) }
                Text(t(R.string.crossroads_stop))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (m in STOP_CHOICES) FilterChip(months == m, { notice = null; months = m }, label = { Text(ctx.months(m)) })
                }
            }
        }
        if (table == null) {
            item { Banner(t(R.string.crossroads_needTwo)) }
        } else {
            item { Text(t(R.string.crossroads_compareTitle), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold) }
            val span = maxOf(1L, table.columns.flatMap { c -> c.outcome.timeline.map { it.day } }.maxOrNull() ?: 1L)
            for (c in table.columns) item(key = "card-${c.letter}") { PathCard(c, table.stopAfterMonths, span) }
            item {
                SectionCard(t(R.string.crossroads_summaryTitle)) {
                    val sentences = narrative
                    if (sentences != null) {
                        for (s in sentences) Text("${s.text} [${s.cites.joinToString(", ")}]")
                        Muted(t(R.string.crossroads_summaryDevice))
                    } else {
                        for (s in templateSentences(table)) {
                            val params = s.params.map { (k, v) -> k to ctx.formatNumber(v.toDouble()) }.toTypedArray()
                            Text(fill(ctx.key(s.key), arrayOf("letter" to s.letter, *params)) + " [${s.cites.joinToString(", ")}]")
                        }
                        Muted(t(narrativeNote))
                        if (view.modelAvailability == ModelAvailability.AVAILABLE && narrativeNote == R.string.crossroads_summaryTemplate) {
                            OutlinedButton(onClick = {
                                scope.launch {
                                    val lang = ctx.resources.configuration.locales[0].language
                                    val r = app.patient.narrateCrossroads(table, lang)
                                    when {
                                        r == null -> narrativeNote = R.string.crossroads_deviceUnavailable
                                        r.isEmpty() -> narrativeNote = R.string.crossroads_deviceNothing
                                        else -> narrative = r
                                    }
                                }
                            }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_writeOnDevice)) }
                        }
                    }
                }
            }
            item { CrossroadsTableCard(table) }
            item {
                SectionCard(t(R.string.crossroads_keepTitle)) {
                    OutlinedTextField(name, { name = it.take(80) }, label = { Text(t(R.string.crossroads_saveName)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = {
                            val id = scenarioId ?: "s${System.currentTimeMillis().toString(36)}"
                            app.patient.saveCrossroads(CrossroadsScenario(id, name.trim(), Instant.now().toString(), months, paths))
                            scenarioId = id
                            notice = R.string.crossroads_saved
                        }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_save)) }
                        Button(onClick = { app.patient.setCrossroadsBrief(table); notice = R.string.crossroads_addedToBrief }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_addToBrief)) }
                        if (view.state.crossroadsBrief != null) TextButton(onClick = onOpenBrief, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_openBrief)) }
                    }
                    notice?.let { Banner(t(it), Tone.SUCCESS) }
                }
            }
        }
        if (view.state.crossroads.isNotEmpty()) item {
            SectionCard(t(R.string.crossroads_savedTitle)) {
                for (s in view.state.crossroads) {
                    val label = s.name.ifBlank { ctx.t(R.string.crossroads_untitled, "date" to ctx.formatDate(s.savedAt)) }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(label, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 12.dp))
                        OutlinedButton(onClick = { paths = s.paths; months = s.stopAfterMonths; scenarioId = s.id; name = s.name; notice = null }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_load)) }
                        TextButton(onClick = { app.patient.removeCrossroads(s.id) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_delete, "name" to label)) }
                    }
                }
            }
        }
        item { Muted(t(R.string.crossroads_notAdvice)) }
        table?.let { item { Muted(t(R.string.crossroads_asOf, "date" to ctx.formatDate(it.now))) } }
    }
}

@Composable
private fun PathEditor(app: InclusionApplication, view: PatientView, letter: String, spec: PathSpec, canRemove: Boolean, onChange: (PathSpec) -> Unit, onRemove: () -> Unit) {
    val ctx = LocalContext.current
    var drug by remember(spec.kind) { mutableStateOf(spec.label ?: "") }
    var unknown by remember(spec.kind) { mutableStateOf(false) }
    val open = view.insights?.results?.ranking.orEmpty()
    val dated = view.insights?.calendar.orEmpty()
    val classes = factDef("prior_therapy_classes")?.domain.orEmpty()
    SectionCard(t(R.string.crossroads_pathLabel, "letter" to letter)) {
        Text(t(R.string.crossroads_kind))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for (k in CrossroadsPathKind.entries) FilterChip(spec.kind == k, {
                val nct = when (k) { CrossroadsPathKind.TRIAL -> open.firstOrNull(); CrossroadsPathKind.TRIAL_ON_DATE -> dated.firstOrNull()?.nctId; else -> null }
                onChange(PathSpec(k, nctId = nct))
            }, label = { Text(t(kindLabel(k))) })
        }
        when (spec.kind) {
            CrossroadsPathKind.THERAPY -> {
                OutlinedTextField(drug, { text ->
                    drug = text
                    val found = text.takeIf { it.isNotBlank() }?.let(app.patient::crossroadsDrug)
                    unknown = text.isNotBlank() && found == null
                    found?.let { onChange(PathSpec(CrossroadsPathKind.THERAPY, it.second, label = it.first)) }
                }, label = { Text(t(R.string.crossroads_drug)) }, supportingText = { Text(t(R.string.crossroads_drugHint)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                if (unknown) Banner(t(R.string.crossroads_unknownDrug), Tone.WARNING)
                Text(t(R.string.crossroads_orClass))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (c in classes) FilterChip(spec.therapyClass == c, { drug = ""; unknown = false; onChange(PathSpec(CrossroadsPathKind.THERAPY, c)) }, label = { Text(ctx.key("values_$c", c)) })
                }
            }
            CrossroadsPathKind.TRIAL ->
                if (open.isEmpty()) Muted(t(R.string.crossroads_noTrials)) else FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (n in open) FilterChip(spec.nctId == n, { onChange(PathSpec(CrossroadsPathKind.TRIAL, nctId = n)) }, label = { Text(n) })
                }
            CrossroadsPathKind.TRIAL_ON_DATE ->
                if (dated.isEmpty()) Muted(t(R.string.crossroads_noDates)) else FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (c in dated) FilterChip(spec.nctId == c.nctId, { onChange(PathSpec(CrossroadsPathKind.TRIAL_ON_DATE, nctId = c.nctId)) }, label = { Text(t(R.string.crossroads_dateOption, "nctId" to c.nctId, "date" to ctx.formatDate(c.date))) })
                }
            CrossroadsPathKind.WATCH -> Unit
        }
        if (canRemove) TextButton(onClick = onRemove, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_removePath, "letter" to letter)) }
    }
}

@Composable
private fun PathCard(c: PathColumn, months: Int, span: Long) {
    val ctx = LocalContext.current
    fun n(r: CellRow) = c.cells[r]?.value?.toIntOrNull() ?: 0
    SectionCard("${ctx.t(R.string.crossroads_pathLabel, "letter" to c.letter)}: ${ctx.crossroadsPathName(c.kind, c.label, c.therapyClass, c.nctId)}") {
        c.trialTitle?.let { Muted(it) }
        if (c.status != CrossroadsStatus.OK) {
            Muted(t(when (c.status) { CrossroadsStatus.NO_DATE -> R.string.crossroads_statusNO_DATE; CrossroadsStatus.UNKNOWN_TRIAL -> R.string.crossroads_statusUNKNOWN_TRIAL; else -> R.string.crossroads_statusUNKNOWN_CLASS }))
            return@SectionCard
        }
        Text(t(R.string.crossroads_headline, "closed" to n(CellRow.CLOSED), "open" to n(CellRow.OPEN), "after" to n(CellRow.AFTER), "months" to ctx.months(months)), fontWeight = FontWeight.SemiBold)
        Text("${t(R.string.crossroads_rowDates)}: ${n(CellRow.DATES)}")
        c.outcome.ownGroup?.let { Muted(t(R.string.crossroads_ownTrial, "group" to key("groups_${it.name}"))) }
        Timeline(c, span)
        Text(t(R.string.crossroads_burden), fontWeight = FontWeight.SemiBold)
        when {
            c.kind == CrossroadsPathKind.THERAPY -> Muted(t(R.string.crossroads_therapyBurden))
            c.kind == CrossroadsPathKind.WATCH -> Muted(t(R.string.crossroads_watchBurden))
            c.burden.isEmpty() -> Muted(t(R.string.crossroads_noBurden))
            else -> for (b in c.burden) Text("• ${ctx.key("burden_${b.item}")}: ${burdenValue(ctx, b.value)}")
        }
        Text(t(R.string.crossroads_travel), fontWeight = FontWeight.SemiBold)
        val travel = c.outcome.travel
        Muted(
            when {
                c.kind == CrossroadsPathKind.THERAPY || c.kind == CrossroadsPathKind.WATCH -> t(R.string.crossroads_usualClinic)
                travel == null -> t(R.string.crossroads_noTravel)
                travel.monthlyMinutes == null -> t(R.string.crossroads_travelKmOnly, "km" to Math.round(travel.km))
                else -> t(R.string.crossroads_travelLine, "km" to Math.round(travel.km), "duration" to ctx.duration(travel.monthlyMinutes ?: 0))
            },
        )
        if (travel != null && c.kind != CrossroadsPathKind.THERAPY && c.kind != CrossroadsPathKind.WATCH) {
            Muted(t(R.string.crossroads_travelTrip, "duration" to ctx.duration(travel.roundTripMinutes)))
        }
        if (c.closed.isNotEmpty()) {
            Text("${t(R.string.crossroads_closedList)} (${c.closed.size})", fontWeight = FontWeight.SemiBold)
            for (d in c.closed) Column {
                Text("${d.title} (${d.nctId})")
                d.spans.firstOrNull()?.let { Muted("${t(R.string.crossroads_because)} “${it.take(200)}”") }
            }
        }
        if (c.stillOpen.isNotEmpty()) {
            Text("${t(R.string.crossroads_stillOpenList)} (${c.stillOpen.size})", fontWeight = FontWeight.SemiBold)
            for (d in c.stillOpen) Text("• ${d.title} (${d.nctId})")
        }
        if (c.opened.isNotEmpty()) {
            Text("${t(R.string.crossroads_openedList)} (${c.opened.size})", fontWeight = FontWeight.SemiBold)
            for (d in c.opened) Text("• ${d.title} (${d.nctId})")
        }
        if (c.opensOn.isNotEmpty()) {
            Text("${t(R.string.crossroads_datesList)} (${c.opensOn.size})", fontWeight = FontWeight.SemiBold)
            for (d in c.opensOn) Text("• ${d.title} (${d.nctId}): ${ctx.formatDate(d.date)}")
        }
    }
}

@Composable
private fun Timeline(c: PathColumn, span: Long) {
    val ctx = LocalContext.current
    val primary = MaterialTheme.colorScheme.primary
    val track = MaterialTheme.colorScheme.outlineVariant
    val dot = MaterialTheme.colorScheme.tertiary
    val events = c.outcome.timeline
    fun x(day: Long, w: Float) = (minOf(day, span).toFloat() / span) * (w * 0.96f) + w * 0.02f
    // The bar is decoration; the events are listed in words underneath.
    Canvas(Modifier.fillMaxWidth().height(20.dp).clearAndSetSemantics { }) {
        val y = size.height / 2
        drawRoundRect(track, Offset(0f, y - 2f), Size(size.width, 4f), CornerRadius(2f))
        val start = events.firstOrNull { it.kind == CrossroadsEventKind.START }
        val stop = events.firstOrNull { it.kind == CrossroadsEventKind.STOP }
        if (start != null && stop != null) {
            val a = x(start.day, size.width)
            drawRoundRect(primary, Offset(a, y - 5f), Size(maxOf(4f, x(stop.day, size.width) - a), 10f), CornerRadius(5f))
        }
        for (e in events) drawCircle(if (e.kind == CrossroadsEventKind.OPENS) dot else primary, 8f, Offset(x(e.day, size.width), y))
    }
    for (e in events) {
        val line = when (e.kind) {
            CrossroadsEventKind.TODAY -> null
            CrossroadsEventKind.START -> if (e.day == 0L) ctx.getString(R.string.crossroads_startToday) else ctx.t(R.string.crossroads_startOn, "date" to ctx.formatDate(e.date))
            CrossroadsEventKind.STOP -> if (c.kind == CrossroadsPathKind.WATCH) ctx.t(R.string.crossroads_checkOn, "date" to ctx.formatDate(e.date)) else ctx.t(R.string.crossroads_stopOn, "date" to ctx.formatDate(e.date))
            CrossroadsEventKind.OPENS -> ctx.t(R.string.crossroads_opensOn, "nctId" to (e.nctId ?: ""), "date" to ctx.formatDate(e.date))
        }
        line?.let { Text("• $it", style = MaterialTheme.typography.bodySmall) }
    }
}

/** The table alternative: one row per measure, one value per path, each with its cell ID. */
@Composable
private fun CrossroadsTableCard(table: ComparisonTable) {
    val ctx = LocalContext.current
    SectionCard(t(R.string.crossroads_tableTitle)) {
        Muted(t(R.string.crossroads_tableCaption))
        for (row in CellRow.entries) {
            Text(t(ROW_LABEL.getValue(row)), fontWeight = FontWeight.SemiBold)
            for (c in table.columns) {
                val cell = c.cells.getValue(row)
                val v = cell.value?.let { value ->
                    when (row) {
                        CellRow.START, CellRow.STOP -> ctx.formatDate(value)
                        CellRow.BIOPSY, CellRow.PLACEBO -> burdenValue(ctx, value)
                        CellRow.TRIP, CellRow.TRAVEL -> value.toIntOrNull()?.let { ctx.duration(it) } ?: value
                        CellRow.DISTANCE -> ctx.t(R.string.common_km, "km" to value)
                        else -> value
                    }
                } ?: ctx.getString(R.string.crossroads_notListed)
                Row(Modifier.widthIn(min = 0.dp)) { Text("${ctx.t(R.string.crossroads_pathLabel, "letter" to c.letter)}: $v  ", modifier = Modifier.weight(1f)); Muted(cell.id) }
            }
        }
        Muted(t(R.string.crossroads_travelNote))
    }
}

/** The Keep-doors-open section of the printed brief and its PDF, from the saved JSON. */
fun Context.crossroadsBriefSection(json: JsonObject?): BriefSection? {
    val paths = (json?.get("paths") as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()
    if (paths.isEmpty()) return null
    fun JsonObject.s(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
    fun JsonObject.i(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
    fun JsonObject.list(k: String) = (this[k] as? JsonArray).orEmpty()
    val months = json?.i("stopAfterMonths") ?: DEFAULT_STOP_MONTHS
    val lines = arrayListOf(BriefLine(getString(R.string.crossroads_briefIntro), italic = true))
    for (p in paths) {
        val kind = CrossroadsPathKind.entries.firstOrNull { it.name == p.s("kind") } ?: continue
        lines += BriefLine("${t(R.string.crossroads_pathLabel, "letter" to (p.s("letter") ?: ""))}: ${crossroadsPathName(kind, p.s("label"), p.s("therapyClass"), p.s("nctId"))}", bold = true)
        lines += BriefLine(
            t(R.string.crossroads_briefLine, "closed" to p.list("closed").size, "open" to (p.i("openNow") ?: 0), "months" to months(months), "after" to (p.list("stillOpen").size + p.list("opened").size), "dates" to p.list("opensOn").size),
            indent = true,
        )
        p.i("km")?.let { km ->
            lines += BriefLine(p.i("monthlyMinutes")?.let { t(R.string.crossroads_travelLine, "km" to km, "duration" to duration(it)) } ?: t(R.string.crossroads_travelKmOnly, "km" to km), indent = true)
        }
        val closed = p.list("closed").mapNotNull { it as? JsonObject }
        if (closed.isNotEmpty()) lines += BriefLine(getString(R.string.crossroads_briefClosed) + " " + closed.joinToString("; ") { d ->
            (d.s("nctId") ?: "") + ((d["spans"] as? JsonArray)?.firstOrNull()?.let { ": " + (it as JsonPrimitive).content.take(160) } ?: "")
        }, italic = true, indent = true)
        val dates = p.list("opensOn").mapNotNull { it as? JsonObject }
        if (dates.isNotEmpty()) lines += BriefLine(getString(R.string.crossroads_briefDates) + " " + dates.joinToString("; ") { "${it.s("nctId")}: ${formatDate(it.s("date") ?: "")}" }, indent = true)
    }
    lines += BriefLine(getString(R.string.crossroads_notAdvice), italic = true)
    return BriefSection(getString(R.string.crossroads_briefTitle), lines)
}
