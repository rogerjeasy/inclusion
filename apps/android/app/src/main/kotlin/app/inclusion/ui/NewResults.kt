// Results Before the Call (RBC) on Android, mirroring apps/web/src/ui/pages/InboxPage.tsx: new lab
// values and reports, read on this device, with calm mode, the trial doors they moved and questions
// for the care team. The public test explainer shows which mode answered (cloud, device, glossary).
package app.inclusion.ui

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.CalmMode
import app.inclusion.application.CheckFailure
import app.inclusion.application.CheckOutcome
import app.inclusion.application.Delivery
import app.inclusion.application.DeliveryStatus
import app.inclusion.application.ExplainOutcome
import app.inclusion.application.Feature
import app.inclusion.application.HOLD_REMINDER_DAYS
import app.inclusion.application.InferenceSource
import app.inclusion.application.ModelAvailability
import app.inclusion.application.PatientView
import app.inclusion.application.ReadReport
import app.inclusion.application.doorAnnouncements
import app.inclusion.domain.results.ChangeKind
import app.inclusion.domain.results.LabValue
import app.inclusion.domain.results.RangeFlag
import app.inclusion.domain.results.RangeMove
import app.inclusion.domain.results.Trend
import app.inclusion.domain.results.flag
import app.inclusion.domain.results.publicTest
import app.inclusion.domain.results.trendOf
import app.inclusion.records.ReadingMethod
import app.inclusion.records.ResultTerm
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private fun plural(n: Int) = if (n == 1) "One" else "Other"

@Composable
fun NewResultsScreen(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val inbox = app.results.inbox(view.state)
    var busy by remember { mutableStateOf(false) }
    var outcome by remember { mutableStateOf<CheckOutcome?>(null) }
    val portalOutcome by app.results.lastOutcome.collectAsState()
    // Leaving the inbox: what it showed as new is now opened (the Today count goes back to zero).
    DisposableEffect(Unit) { onDispose { app.results.markAllSeen() } }
    // Reports that came in while nothing could read them (a background check) are read now.
    LaunchedEffect(Unit) { app.results.rereadPending() }

    fun go(block: suspend () -> CheckOutcome) {
        busy = true; outcome = null
        scope.launch { outcome = block(); busy = false }
    }

    val pickFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        uri ?: return@rememberLauncherForActivityResult
        go {
            val (name, text) = withContext(Dispatchers.IO) {
                val name = ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null } ?: "file"
                name to (ctx.contentResolver.openInputStream(uri)?.use { String(it.readBytes()) } ?: "")
            }
            app.results.importFile(text, name)
        }
    }
    val pickPhoto = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        uri ?: return@rememberLauncherForActivityResult
        go {
            val bmp = withContext(Dispatchers.IO) { decodePhoto(ctx, uri) } ?: return@go CheckOutcome.Failed(CheckFailure.UNREADABLE)
            // ONLY_ON_DEVICE: the photo is read here and never saved or sent.
            app.results.snapPhoto(bmp, ctx.getString(R.string.documents_REPORT_PHOTO))
        }
    }

    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.inbox_eyebrow), t(R.string.inbox_title), t(R.string.inbox_lede)) }
        item { CalmCard(app, inbox.results.calm) }
        item {
            SectionCard(t(R.string.inbox_sources_title)) {
                Muted(t(if (view.isDemo) R.string.inbox_sources_demo else R.string.inbox_sources_body))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (view.isDemo || inbox.portalConnected || app.medicalRecords != null) {
                        Button(onClick = { go { app.results.check() } }, enabled = !busy, modifier = Modifier.heightIn(min = Tap)) {
                            Text(t(if (view.isDemo) R.string.inbox_checkDemo else R.string.inbox_check))
                        }
                    }
                    if (!view.isDemo && !inbox.portalConnected) {
                        OutlinedButton(onClick = {
                            scope.launch { app.results.connectPortal()?.let { openInBrowser(ctx, it) } }
                        }, enabled = !busy, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_sources_connect)) }
                    }
                    OutlinedButton(
                        onClick = { pickFile.launch(arrayOf("application/json", "application/fhir+json", "application/x-ndjson", "text/plain", "*/*")) },
                        enabled = !view.isDemo && !busy, modifier = Modifier.heightIn(min = Tap),
                    ) { Text(t(R.string.inbox_sources_file)) }
                    OutlinedButton(
                        onClick = { pickPhoto.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                        enabled = !view.isDemo && !busy && view.modelAvailability == ModelAvailability.AVAILABLE && view.config.on(Feature.REPORT_SNAP),
                        modifier = Modifier.heightIn(min = Tap),
                    ) { Text(t(R.string.inbox_sources_photo)) }
                }
                if (inbox.portalConnected && !view.isDemo) Muted(t(R.string.android_resultsCheck_connected))
                Muted(t(R.string.inbox_sources_photoBody) + if (view.modelAvailability != ModelAvailability.AVAILABLE) " " + t(R.string.inbox_sources_photoNeedsModel) else "")
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                (outcome ?: portalOutcome)?.let { OutcomeBanner(it) }
            }
        }
        if (inbox.held > 0) item {
            SectionCard(t(R.string.inbox_held_title)) {
                if (inbox.reminderDue) Text(t(R.string.inbox_held_reminder))
                Muted(ctx.key("inbox_held_body${plural(inbox.held)}").let { fill(it, arrayOf("count" to inbox.held)) })
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { app.results.teamCalled() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_held_called)) }
                    OutlinedButton(onClick = { app.results.remindLater() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_held_later)) }
                }
            }
        }
        val shown = inbox.results.deliveries.filter { it.status != DeliveryStatus.HELD }
        if (shown.isEmpty() && inbox.held == 0) item {
            SectionCard(t(R.string.inbox_empty_title)) { Muted(t(R.string.inbox_empty_body)) }
        }
        for (d in shown) item(key = d.id) { DeliveryCard(app, nav, view, d, inbox.results.labs) }
    }
}

private fun openInBrowser(ctx: android.content.Context, url: String) {
    runCatching {
        ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, Uri.parse(url)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}

@Composable
private fun OutcomeBanner(o: CheckOutcome) {
    val ctx = LocalContext.current
    when (o) {
        is CheckOutcome.New -> Banner(t(R.string.inbox_outcome_new), Tone.SUCCESS)
        is CheckOutcome.NothingNew ->
            if (o.backfill > 0) Banner(fill(ctx.key("inbox_outcome_backfill${plural(o.backfill)}"), arrayOf("count" to o.backfill)))
            else Banner(t(R.string.inbox_outcome_nothingNew))
        is CheckOutcome.Failed -> Banner(
            when (o.reason) {
                CheckFailure.NO_SOURCE -> t(R.string.inbox_outcome_noSource)
                CheckFailure.RECONNECT -> t(R.string.inbox_outcome_reconnect)
                CheckFailure.NOT_FHIR -> t(R.string.inbox_outcome_notFhir)
                CheckFailure.DEMO_ONLY -> t(R.string.inbox_outcome_demoOnly)
                CheckFailure.DISABLED -> t(R.string.inbox_outcome_disabled)
                CheckFailure.MODEL_UNAVAILABLE -> t(R.string.inbox_outcome_modelUnavailable)
                CheckFailure.UNREADABLE -> t(R.string.inbox_outcome_unreadable)
                CheckFailure.FAILED, CheckFailure.WORKSPACE_CHANGED -> t(R.string.inbox_outcome_failed)
            },
            Tone.ERROR,
        )
    }
}

@Composable
private fun CalmCard(app: InclusionApplication, calm: CalmMode?) {
    var editing by remember(calm) { mutableStateOf(calm == null) }
    if (!editing && calm != null) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(t(R.string.inbox_calm_current, "choice" to t(if (calm == CalmMode.AFTER_CALL) R.string.inbox_calm_afterCall else R.string.inbox_calm_explain)), Modifier.weight(1f))
            TextButton(onClick = { editing = true }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_calm_change)) }
        }
        return
    }
    SectionCard(t(R.string.inbox_calm_title)) {
        Muted(t(R.string.inbox_calm_body))
        for ((mode, label, hint) in listOf(
            Triple(CalmMode.AFTER_CALL, t(R.string.inbox_calm_afterCall), t(R.string.inbox_calm_afterCallHint, "days" to HOLD_REMINDER_DAYS)),
            Triple(CalmMode.EXPLAIN, t(R.string.inbox_calm_explain), t(R.string.inbox_calm_explainHint)),
        )) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = Tap).selectable(selected = calm == mode, onClick = { app.results.setCalm(mode); editing = false }),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RadioButton(selected = calm == mode, onClick = null)
                Column { Text(label, fontWeight = FontWeight.Medium); Muted(hint) }
            }
        }
    }
}

/** "Up from 0.9 on 6 Nov. Back inside the lab's range." */
fun android.content.Context.changeLine(trend: Trend): String {
    val c = trend.change ?: return ""
    val head = when (c.kind) {
        ChangeKind.FIRST -> getString(R.string.inbox_labs_change_FIRST)
        else -> fill(key("inbox_labs_change_${c.kind.name}"), arrayOf("from" to formatNumber(c.from ?: 0.0), "date" to formatDate(c.fromDate ?: "")))
    }
    val range = when (c.range) {
        RangeMove.BACK_IN_RANGE -> " " + getString(R.string.inbox_labs_change_back)
        RangeMove.OUT_OF_RANGE -> " " + getString(R.string.inbox_labs_change_out)
        RangeMove.NONE -> ""
    }
    return head + range
}

@Composable
private fun TrendCanvas(trend: Trend, label: String) {
    val pts = trend.points
    if (pts.size < 2) return
    val line = MaterialTheme.colorScheme.primary
    val band = MaterialTheme.colorScheme.primaryContainer
    val out = MaterialTheme.colorScheme.error
    val ctx = LocalContext.current
    // The same values as words, for TalkBack (status never by colour alone).
    val description = label + ": " + pts.joinToString("; ") { "${ctx.formatDate(it.date)} ${ctx.formatNumber(it.value)} ${trend.unit} (${ctx.key("inbox_labs_flag_${it.flag.name}")})" }
    Canvas(Modifier.fillMaxWidth().height(120.dp).semantics { contentDescription = description }) {
        val values = pts.map { it.value } + listOfNotNull(trend.range?.low, trend.range?.high)
        var min = values.min(); var max = values.max()
        if (max == min) { min -= 1; max += 1 }
        val pad = (max - min) * 0.1; min -= pad; max += pad
        fun x(i: Int) = 16f + i * (size.width - 32f) / (pts.size - 1)
        fun y(v: Double) = (12f + (max - v) * (size.height - 24f) / (max - min)).toFloat()
        trend.range?.let { r ->
            val top = y(r.high ?: max); val bottom = y(r.low ?: min)
            drawRect(band, Offset(16f, top), Size(size.width - 32f, (bottom - top).coerceAtLeast(1f)))
        }
        val path = Path()
        pts.forEachIndexed { i, p -> if (i == 0) path.moveTo(x(i), y(p.value)) else path.lineTo(x(i), y(p.value)) }
        drawPath(path, line, style = Stroke(width = 4f))
        pts.forEachIndexed { i, p ->
            val outside = p.flag == RangeFlag.LOW || p.flag == RangeFlag.HIGH
            // Outside the range: a filled square, not only another colour.
            if (outside) drawRect(out, Offset(x(i) - 9f, y(p.value) - 9f), Size(18f, 18f))
            else drawCircle(line, 9f, Offset(x(i), y(p.value)))
        }
    }
}

@Composable
private fun TestExplainer(app: InclusionApplication, testId: String) {
    val test = publicTest(testId) ?: return
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var out by remember { mutableStateOf<ExplainOutcome?>(null) }
    TextButton(onClick = {
        busy = true
        scope.launch { out = app.results.explain(testId, ctx.resources.configuration.locales[0].language); busy = false }
    }, enabled = !busy, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_explain_ask, "test" to test.abbr)) }
    if (busy) Muted(t(R.string.inbox_explain_loading))
    out?.let { o ->
        val (label, icon) = when {
            o is ExplainOutcome.Model && o.source == InferenceSource.IN_CLOUD -> t(R.string.inbox_explain_cloud) to Icons.Filled.Cloud
            o is ExplainOutcome.Model -> t(R.string.inbox_explain_device) to Icons.Filled.PhoneAndroid
            else -> t(R.string.inbox_explain_glossary) to Icons.Filled.MenuBook
        }
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(ctx.key("resultsTests_${testId}_name", test.abbr), fontWeight = FontWeight.SemiBold)
                Chip(label, icon)
            }
            Text(if (o is ExplainOutcome.Model) o.text else ctx.key("resultsTests_${testId}_body", ""))
            Muted(t(R.string.inbox_explain_disclaimer) + " " + t(R.string.inbox_explain_hint))
        }
    }
}

@Composable
private fun LabRow(app: InclusionApplication, lab: LabValue, history: List<LabValue>) {
    val ctx = LocalContext.current
    val trend = trendOf(history.filter { it.date <= lab.date }, lab.code)
    val f = lab.flag()
    val name = ctx.key("resultsTests_${lab.code}_name", publicTest(lab.code)?.abbr ?: lab.code)
    val range = when {
        lab.low != null && lab.high != null -> t(R.string.inbox_labs_range, "low" to ctx.formatNumber(lab.low!!), "high" to ctx.formatNumber(lab.high!!))
        lab.low != null -> t(R.string.inbox_labs_rangeLow, "low" to ctx.formatNumber(lab.low!!))
        lab.high != null -> t(R.string.inbox_labs_rangeHigh, "high" to ctx.formatNumber(lab.high!!))
        else -> null
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
        val outside = f == RangeFlag.LOW || f == RangeFlag.HIGH
        Chip(ctx.key("inbox_labs_flag_${f.name}"), if (outside) Icons.Filled.Warning else Icons.Filled.CheckCircle)
        Text("${ctx.formatNumber(lab.value)} ${lab.unit}" + (range?.let { " · $it" } ?: ""), style = MaterialTheme.typography.bodyLarge)
        Text(ctx.changeLine(trend))
        TrendCanvas(trend, t(R.string.inbox_labs_trendLabel, "test" to name))
        TestExplainer(app, lab.code)
    }
}

/** A report sentence: glossary and report terms tappable, the whole sentence highlighted when [mark]. */
@Composable
private fun ReportText(app: InclusionApplication, text: String, mark: Boolean) {
    var open by remember { mutableStateOf<ResultTerm?>(null) }
    val linkStyle = TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline, color = MaterialTheme.colorScheme.primary))
    val highlight = MaterialTheme.colorScheme.tertiaryContainer
    val annotated = remember(text, mark) {
        buildAnnotatedString {
            val segments = app.reportGlossary.segments(text)
            val wrap: (() -> Unit) -> Unit = { f -> if (mark) withStyle(SpanStyle(background = highlight, fontWeight = FontWeight.Medium)) { f() } else f() }
            wrap {
                for (s in segments) {
                    val term = s.term
                    if (term == null) append(s.text) else withLink(LinkAnnotation.Clickable(term.id, linkStyle) { open = term }) { append(s.text) }
                }
            }
        }
    }
    Text(annotated, style = MaterialTheme.typography.bodyLarge)
    open?.let { term ->
        val prefix = if (term is ResultTerm.Glossary) "glossary_terms_${term.id}" else "resultsGlossary_terms_${term.id}"
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { open = null },
            title = { Text(key("${prefix}_name", term.id)) },
            text = { Text(key("${prefix}_body", "")) },
            confirmButton = { TextButton(onClick = { open = null }) { Text(t(R.string.common_close)) } },
        )
    }
}

@Composable
private fun ReportReading(app: InclusionApplication, r: ReadReport) {
    val ctx = LocalContext.current
    var full by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(r.report.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            Chip(t(R.string.inbox_reports_badge), Icons.Filled.PhoneAndroid)
        }
        Muted(ctx.formatDate(r.report.date))
        val reading = r.reading
        if (reading.method == ReadingMethod.NONE) Muted(t(R.string.inbox_reports_noReading)) else {
            if (reading.changes.isNotEmpty()) {
                Text(t(R.string.inbox_reports_changedTitle), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                for (s in reading.changes) ReportText(app, s, mark = true)
                Muted(t(R.string.inbox_reports_changedHint))
            }
            val others = reading.impression.filter { it !in reading.changes }
            if (others.isNotEmpty()) {
                Text(t(R.string.inbox_reports_impression), style = MaterialTheme.typography.labelLarge)
                for (s in others) ReportText(app, s, mark = false)
            }
            if (reading.comparison.isNotEmpty()) {
                Text(t(R.string.inbox_reports_comparison), style = MaterialTheme.typography.labelLarge)
                for (s in reading.comparison) ReportText(app, s, mark = false)
            }
            if (reading.dropped > 0) Muted(fill(ctx.key("inbox_reports_dropped${plural(reading.dropped)}"), arrayOf("count" to reading.dropped)))
        }
        TextButton(onClick = { full = !full }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_reports_fullReport)) }
        if (full) ReportText(app, r.report.text, mark = false)
        TestExplainer(app, r.report.code)
    }
}

@Composable
private fun DeliveryCard(app: InclusionApplication, nav: NavHostController, view: PatientView, d: Delivery, history: List<LabValue>) {
    val ctx = LocalContext.current
    val status = when (d.status) {
        DeliveryStatus.ADDED -> R.string.inbox_delivery_statusAdded
        DeliveryStatus.SEEN -> R.string.inbox_delivery_statusSeen
        else -> R.string.inbox_delivery_statusNew
    }
    SectionCard(t(R.string.inbox_delivery_from, "source" to d.label, "date" to ctx.formatDate(d.at))) {
        Chip(t(status))
        if (d.backfill > 0) Muted(fill(ctx.key("inbox_delivery_backfill${plural(d.backfill)}"), arrayOf("count" to d.backfill)))
        if (d.dropped > 0) Muted(fill(ctx.key("inbox_delivery_dropped${plural(d.dropped)}"), arrayOf("count" to d.dropped)))
        if (d.labs.isNotEmpty()) {
            Text(t(R.string.inbox_labs_title), style = MaterialTheme.typography.titleSmall)
            for (l in d.labs) LabRow(app, l, history)
        }
        if (d.reports.isNotEmpty()) {
            Text(t(R.string.inbox_reports_title), style = MaterialTheme.typography.titleSmall)
            for (r in d.reports) ReportReading(app, r)
        }
        Muted(t(R.string.inbox_notMeaning))
        val questions = app.results.questions(d, view.state)
        if (questions.isNotEmpty()) {
            // "Questions for Dr. Patel" when the next visit names who it is with.
            val title = app.results.questionsHeading(app.visits.next())
            Text(fill(ctx.key(title.key.replace('.', '_')), title.params.toList().toTypedArray()), style = MaterialTheme.typography.titleSmall, modifier = Modifier.semantics { heading() })
            Muted(t(R.string.inbox_questions_hint))
            questions.forEachIndexed { i, q -> Text("${i + 1}. " + fill(ctx.key(q.key.replace('.', '_')), q.params.toList().toTypedArray())) }
        }
        if (d.status == DeliveryStatus.ADDED) Doors(nav, view, d, history)
        else if (d.candidates.isNotEmpty()) {
            Button(onClick = { app.results.addToFacts(d.id) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_add)) }
            Muted(t(R.string.inbox_addHint))
        }
    }
}

@Composable
private fun Doors(nav: NavHostController, view: PatientView, d: Delivery, history: List<LabValue>) {
    val doors = d.doors ?: run { Muted(t(R.string.inbox_addedNoTrials)); return }
    val lines = doorAnnouncements(d, history)
    // TalkBack announces the door changes as they appear (opened and closed doors are announced).
    Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        DoorLines(nav, view, d, doors, lines)
    }
}

@Composable
private fun DoorLines(nav: NavHostController, view: PatientView, d: Delivery, doors: app.inclusion.domain.results.ResultDoorChanges, lines: List<app.inclusion.application.DoorAnnouncement>) {
    val ctx = LocalContext.current
    if (lines.isEmpty() && doors.opened.isEmpty() && doors.closed.isEmpty()) { Banner(t(R.string.inbox_addedNone)); return }
    for (a in lines) {
        val group = ctx.key("inbox_doors_groups_${a.category.name}")
        val test = publicTest(a.lab.code)?.abbr ?: a.lab.code
        val lead = t(if (a.back) R.string.inbox_doors_leadBack else R.string.inbox_doors_leadNow, "test" to test, "value" to ctx.formatNumber(a.lab.value))
        val pass = if (a.nowPass.isNotEmpty()) " " + fill(ctx.key("inbox_doors_pass${plural(a.nowPass.size)}"), arrayOf("count" to a.nowPass.size, "group" to group)) else ""
        val fail = if (a.nowFail.isNotEmpty()) " " + fill(ctx.key("inbox_doors_fail${plural(a.nowFail.size)}"), arrayOf("count" to a.nowFail.size, "group" to group)) else ""
        Banner(lead + pass + fail, Tone.SUCCESS)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (id in (a.nowPass + a.nowFail).distinct()) TextButton(onClick = { nav.navigate(Routes.trial(id)) }, modifier = Modifier.heightIn(min = Tap)) { Text(id) }
        }
    }
    for ((title, list) in listOf(R.string.inbox_doors_openedTitle to doors.opened, R.string.inbox_doors_closedTitle to doors.closed)) {
        if (list.isEmpty()) continue
        Text(t(title), style = MaterialTheme.typography.labelLarge)
        for (x in list) TextButton(onClick = { nav.navigate(Routes.trial(x.nctId)) }, modifier = Modifier.heightIn(min = Tap)) {
            Text(view.programsById[x.nctId]?.title ?: x.nctId)
        }
    }
    OutlinedButton(onClick = { nav.navigate(Routes.RESULTS) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_doors_viewTrials)) }
}
