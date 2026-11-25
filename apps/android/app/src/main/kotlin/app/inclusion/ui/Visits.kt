// Visit Loop (mirror apps/web/src/ui/pages/VisitsPage.tsx): the ranked agenda (print, encrypted
// Round-Trip link), the proactive Door Check alert, the After-Visit Summary read on the device and
// confirmed item by item, and the visits with their morning-of reminder.
package app.inclusion.ui

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.print.PrintAttributes
import android.print.PrintManager
import android.text.Html
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.AgendaContribution
import app.inclusion.application.AgendaLine
import app.inclusion.application.DoorAlert
import app.inclusion.application.DrugExplainOutcome
import app.inclusion.application.Either
import app.inclusion.application.Feature
import app.inclusion.application.InferenceSource
import app.inclusion.application.PatientView
import app.inclusion.application.PlannedMedication
import app.inclusion.application.PolishOutcome
import app.inclusion.application.nearestClosingKm
import app.inclusion.application.SaveOutcome
import app.inclusion.application.SummaryChoice
import app.inclusion.application.SummaryError
import app.inclusion.application.SummaryReading
import app.inclusion.application.Visit
import app.inclusion.application.VisitError
import app.inclusion.application.VisitInput
import app.inclusion.records.MedStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** An item's params as the reader sees them (fact names, dates and numbers formatted). */
private fun Context.shownParams(c: AgendaContribution): List<Pair<String, String>> = c.params.map { (k, v) ->
    k to when {
        k == "fact" && v.isString -> factLabel(v.content)
        k == "date" && v.isString -> formatDate(v.content)
        !v.isString -> formatNumber(v.content.toDouble())
        else -> v.content
    }
}

/** An agenda item's text, filled following the web's params convention (fact, date, numbers). */
fun Context.agendaText(c: AgendaContribution): String? {
    val params = shownParams(c).toTypedArray()
    val n = (c.params["settles"] ?: c.params["count"])?.takeIf { !it.isString }?.content?.toDoubleOrNull()
    val base = c.messageKey.replace('.', '_')
    val name = if (n == 1.0 && key("${base}One", "") != "") "${base}One" else base
    val template = key(name, "")
    return if (template.isEmpty()) null else fill(template, params)
}

/**
 * An item as one line for the on-device polisher: its text, and the shown values (fact names, trial
 * IDs, medicines, dates) a rewrite must keep word for word. Numbers are checked separately.
 */
fun Context.agendaLine(c: AgendaContribution): AgendaLine? {
    val text = agendaText(c) ?: return null
    val strings = c.params.filterValues { it.isString }.keys
    val keep = shownParams(c).filter { (k, v) -> k in strings && v.isNotEmpty() && v in text }.map { it.second }
    return AgendaLine(c.id, text, keep)
}

@Composable
private fun UrgencyChip(u: Int) = Chip(key("visitLoop_urgency_$u", ""), if (u >= 2) Icons.Filled.Warning else null)

/** [polished]: the on-device rewrites by item ID (Visit Loop's optional polishing); others keep their wording. */
@Composable
fun AgendaList(items: List<AgendaContribution>, polished: Map<String, String>? = null) {
    val ctx = LocalContext.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items.forEachIndexed { i, c ->
            val original = ctx.agendaText(c) ?: return@forEachIndexed
            val text = polished?.get(c.id) ?: original
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("${i + 1}.")
                UrgencyChip(c.urgency)
                Text(text)
            }
        }
    }
}

private fun Context.agendaHtml(items: List<AgendaContribution>, visitDate: String?, polished: Map<String, String>? = null): String {
    val esc = { s: String -> Html.escapeHtml(s) }
    val rows = items.mapNotNull { c -> agendaText(c)?.let { polished?.get(c.id) ?: it }?.let { "<li><b>${esc(key("visitLoop_urgency_${c.urgency}", ""))}</b> · ${esc(it)}</li>" } }
    return "<html><body style=\"font-family:sans-serif\"><h1>${esc(getString(R.string.visitLoop_agendaTitle))}</h1>" +
        (visitDate?.let { "<p>${esc(t(R.string.visitLoop_agendaFor, "date" to formatDate(it)))}</p>" } ?: "") +
        "<ol>${rows.joinToString("")}</ol><p>${esc(getString(R.string.visitLoop_careTeamDecides))}</p></body></html>"
}

private fun printAgenda(ctx: Context, html: String) {
    val web = WebView(ctx)
    // Built on the device and printed locally: the print view never loads anything.
    web.settings.blockNetworkLoads = true
    web.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String?) {
            ctx.getSystemService(PrintManager::class.java).print("Inclusion agenda", view.createPrintDocumentAdapter("Inclusion agenda"), PrintAttributes.Builder().build())
        }
    }
    web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
}

@Composable
fun VisitsScreen(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val loop = app.visits
    val ctx = LocalContext.current
    val today = view.today
    val next = loop.next()
    // The in-app side of the morning-of reminder (the notification itself is scheduled locally).
    LaunchedEffect(view.ready) { if (view.ready) loop.takeDueReminders() }
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.visitLoop_eyebrow), t(R.string.visitLoop_title), t(R.string.visitLoop_lede)) }
        if (next?.date == today) item {
            SectionCard(t(R.string.visitLoop_todayTitle)) { Text(t(R.string.visitLoop_todayBody)) }
        }
        for (a in loop.alerts()) item { DoorAlertCard(app, nav, a) }
        item { AgendaCard(app, view, next) }
        item { AfterVisitCard(app, view) }
        item { VisitsCard(app, view) }
        item { Muted(ctx.getString(R.string.visitLoop_reminderNote)) }
    }
}

/** A running door alert (Visits and Today). */
@Composable
fun DoorAlertCard(app: InclusionApplication, nav: NavHostController, a: DoorAlert) {
    val ctx = LocalContext.current
    SectionCard(t(R.string.visitLoop_alertTitle)) {
        val one = a.closes.size == 1
        val count = "count" to ctx.formatNumber(a.closes.size.toDouble())
        val headline = nearestClosingKm(a)?.let { km ->
            ctx.t(if (one) R.string.visitLoop_alertBodyOneNear else R.string.visitLoop_alertBodyNear, "drug" to a.drug, count, "km" to ctx.formatNumber(Math.round(km).toDouble()))
        } ?: ctx.t(if (one) R.string.visitLoop_alertBodyOne else R.string.visitLoop_alertBody, "drug" to a.drug, count)
        Banner(headline, Tone.ERROR)
        for (c in a.closes) TextButton(onClick = { nav.navigate(Routes.trial(c.nctId)) }, modifier = Modifier.heightIn(min = Tap)) {
            Text(c.title + " · " + c.nctId + (c.distanceKm?.let { " · " + ctx.t(R.string.common_km, "km" to ctx.formatNumber(Math.round(it).toDouble())) } ?: ""))
        }
        Text(t(R.string.visitLoop_alertAsk))
        DrugExplainer(app, a.drug)
        Muted(t(R.string.visitLoop_alertUntil, "date" to ctx.formatDate(a.expiresOn)))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { nav.navigate(Routes.DOOR) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_openDoorCheck)) }
            TextButton(onClick = { app.visits.dismissAlert(a.therapyClass) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_dismiss)) }
        }
    }
}

@Composable
private fun AgendaCard(app: InclusionApplication, view: PatientView, next: Visit?) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val agenda = app.visits.agenda(view)
    var message by remember { mutableStateOf<Pair<String, Tone>?>(null) }
    var busy by remember { mutableStateOf(false) }
    // Optional polishing of the wording, on this device only; the ranking and the link are unchanged.
    var polish by remember { mutableStateOf<Pair<List<AgendaContribution>, Map<String, String>>?>(null) }
    var polishNote by remember { mutableStateOf<Int?>(null) }
    var showOriginal by remember { mutableStateOf(false) }
    var polishing by remember { mutableStateOf(false) }
    // A new agenda (a save, a new symptom) means the old rewrites no longer match it.
    val hasPolish = polish?.first == agenda
    val polished = if (hasPolish && !showOriginal) polish?.second else null
    SectionCard(t(R.string.visitLoop_agendaTitle)) {
        next?.let { Muted(t(R.string.visitLoop_agendaFor, "date" to ctx.formatDate(it.date))) }
        Muted(t(R.string.visitLoop_agendaLede))
        if (agenda.isEmpty()) Muted(t(R.string.visitLoop_agendaEmpty)) else AgendaList(agenda, polished)
        if (polished != null) Muted(t(R.string.visitLoop_polished))
        Text(t(R.string.visitLoop_careTeamDecides), style = MaterialTheme.typography.bodySmall)
        if (agenda.isNotEmpty()) {
            if (hasPolish) TextButton(onClick = { showOriginal = !showOriginal }, modifier = Modifier.heightIn(min = Tap)) {
                Text(t(if (showOriginal) R.string.visitLoop_polishShow else R.string.visitLoop_polishOriginal))
            } else TextButton(enabled = !polishing, modifier = Modifier.heightIn(min = Tap), onClick = {
                polishing = true; polishNote = null
                val language = ctx.resources.configuration.locales[0].language
                scope.launch {
                    when (val r = app.visits.polishAgenda(agenda.mapNotNull { ctx.agendaLine(it) }, language)) {
                        is PolishOutcome.Unavailable -> polishNote = R.string.visitLoop_polishUnavailable
                        is PolishOutcome.Polished -> if (r.lines.isEmpty()) polishNote = R.string.visitLoop_polishNothing else { polish = agenda to r.lines; showOriginal = false }
                    }
                    polishing = false
                }
            }) { Text(t(R.string.visitLoop_polish)) }
            polishNote?.let { Muted(t(it)) }
        }
        if (agenda.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { printAgenda(ctx, ctx.agendaHtml(agenda, next?.date, polished)) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_print)) }
            if (view.insights != null && view.config.on(Feature.SHARE_LINK)) Button(enabled = !busy, modifier = Modifier.heightIn(min = Tap), onClick = {
                busy = true
                scope.launch {
                    message = runCatching { app.visits.shareAgenda(next) }.fold(
                        { s ->
                            ctx.t(R.string.visitLoop_shared, "date" to ctx.formatDate(s.expiresAt)) + " " + ctx.getString(R.string.visitLoop_answersHint) +
                                (if (hasPolish) " " + ctx.getString(R.string.visitLoop_polishShareNote) else "") to Tone.SUCCESS
                        },
                        { ctx.getString(R.string.visitLoop_shareFailed) to Tone.ERROR },
                    )
                    busy = false
                }
            }) { Text(t(R.string.visitLoop_share)) }
        }
        message?.let { (m, tone) -> Banner(m, tone) }
    }
}

@Composable
private fun AfterVisitCard(app: InclusionApplication, view: PatientView) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var notes by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<SummaryError?>(null) }
    var reading by remember { mutableStateOf<SummaryReading?>(null) }
    var saved by remember { mutableStateOf<SaveOutcome?>(null) }
    val title = t(R.string.visitLoop_summaryTitle)
    val visitId = view.state.visitLoop.visits.lastOrNull { it.date <= view.today }?.id
    fun done(r: Either<SummaryReading, SummaryError>) {
        busy = false
        when (r) { is Either.Ok -> { reading = r.value; error = null }; is Either.Err -> error = r.error }
    }
    fun readPhoto(bmp: Bitmap?) {
        if (bmp == null) { error = SummaryError.NOTHING_FOUND; return }
        busy = true; saved = null
        scope.launch { done(app.visits.readPhoto(bmp, title, visitId)) }
    }
    val gallery = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        uri ?: return@rememberLauncherForActivityResult
        scope.launch { readPhoto(withContext(Dispatchers.IO) { decodePhoto(ctx, uri) }) }
    }
    SectionCard(t(R.string.visitLoop_afterTitle)) {
        Muted(t(R.string.visitLoop_afterLede))
        saved?.let {
            Banner(t(R.string.visitLoop_saved, "rescreened" to ctx.formatNumber(it.rescreened.toDouble()), "possible" to ctx.formatNumber(it.nowPossible.toDouble())) +
                (if (it.medications > 0) " " + ctx.t(R.string.visitLoop_medsSaved, "count" to ctx.formatNumber(it.medications.toDouble())) else ""), Tone.SUCCESS)
        }
        val r = reading
        if (r != null) {
            Review(app, r, onSave = { choice -> saved = app.visits.save(r, choice, title); reading = null; notes = "" }, onDiscard = { reading = null })
            return@SectionCard
        }
        val sample = app.visits.sample()
        if (view.isDemo) {
            if (sample != null) {
                Muted(t(R.string.visitLoop_sampleNote))
                Text(sample, style = MaterialTheme.typography.bodySmall)
                Button(enabled = !busy, modifier = Modifier.heightIn(min = Tap), onClick = {
                    busy = true; saved = null
                    scope.launch { done(app.visits.readText(sample, title, visitId)) }
                }) { Text(t(R.string.visitLoop_useSample)) }
            }
        } else {
            if (view.config.on(Feature.REPORT_SNAP)) OutlinedButton(enabled = !busy, modifier = Modifier.heightIn(min = Tap), onClick = {
                gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }) { Text(t(R.string.visitLoop_photo)) }
            Muted(t(R.string.visitLoop_photoHint))
            OutlinedTextField(notes, { notes = it.take(8000) }, label = { Text(t(R.string.visitLoop_notes)) }, placeholder = { Text(t(R.string.visitLoop_notesHint)) }, minLines = 4, modifier = Modifier.fillMaxWidth())
            Button(enabled = !busy, modifier = Modifier.heightIn(min = Tap), onClick = {
                busy = true; saved = null
                scope.launch { done(app.visits.readText(notes, title, visitId)) }
            }) { Text(t(R.string.visitLoop_read)) }
        }
        error?.let { Banner(key("visitLoop_readErrors_${it.name}", ""), Tone.ERROR) }
    }
}

@Composable
private fun Review(app: InclusionApplication, r: SummaryReading, onSave: (SummaryChoice) -> Unit, onDiscard: () -> Unit) {
    val ctx = LocalContext.current
    val reading = r.reading
    val answers = remember(r) { mutableStateListOf<Int>() }
    val meds = remember(r) { mutableStateListOf<Int>() }
    val procs = remember(r) { mutableStateListOf<Int>() }
    var next by remember(r) { mutableStateOf(false) }
    var empty by remember(r) { mutableStateOf(false) }
    fun toggle(list: MutableList<Int>, i: Int) { if (i in list) list.remove(i) else list.add(i) }

    @Composable
    fun ItemRow(on: Boolean, title: String, quote: String, checked: Boolean, notes: List<String>, onToggle: () -> Unit) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            Text("“$quote”", fontStyle = FontStyle.Italic)
            Muted(t(if (checked) R.string.visitLoop_quoteChecked else R.string.visitLoop_quoteUnchecked))
            for (n in notes) Muted(n)
            FilterChip(selected = on, onClick = onToggle, label = { Text(t(if (on) R.string.visitLoop_confirmed else R.string.visitLoop_confirm)) }, modifier = Modifier.heightIn(min = Tap))
        }
    }
    val model = { from: Boolean -> if (from) listOf(ctx.getString(R.string.visitLoop_fromModel)) else emptyList() }
    Text(t(R.string.visitLoop_reviewTitle), style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
    Muted(t(R.string.visitLoop_reviewLede))
    if (reading.answers.isNotEmpty()) Text(t(R.string.visitLoop_groupAnswers), style = MaterialTheme.typography.titleSmall)
    reading.answers.forEachIndexed { i, a ->
        ItemRow(i in answers, "${ctx.factLabel(a.candidate.id)}: ${ctx.valueLabel(a.candidate.id, a.candidate.value)}", a.candidate.source.quote ?: "", a.checked,
            (if (a.open) listOf(ctx.getString(R.string.visitLoop_answersAgenda)) else emptyList()) + model(a.candidate.method.name == "DEVICE_MODEL")) { toggle(answers, i) }
    }
    if (reading.medications.isNotEmpty()) Text(t(R.string.visitLoop_groupMeds), style = MaterialTheme.typography.titleSmall)
    reading.medications.forEachIndexed { i, m ->
        ItemRow(i in meds, "${m.drug} (${ctx.key("values_${m.therapyClass}", m.therapyClass)}) · ${ctx.key("visitLoop_status_${m.status.name}", m.status.name)}", m.quote, m.checked, model(m.fromModel)) { toggle(meds, i) }
        // The public "what is this drug" question, next to the private reading.
        DrugExplainer(app, m.drug)
    }
    if (reading.procedures.isNotEmpty() || reading.nextVisit != null) Text(t(R.string.visitLoop_groupPlans), style = MaterialTheme.typography.titleSmall)
    reading.procedures.forEachIndexed { i, p ->
        ItemRow(i in procs, ctx.key("visitLoop_procedures_${p.kind}", p.kind), p.quote, p.checked, model(p.fromModel)) { toggle(procs, i) }
    }
    reading.nextVisit?.let { nv ->
        ItemRow(next, t(R.string.visitLoop_nextVisitLine, "date" to ctx.formatDate(nv.date)), nv.quote, nv.checked, listOf(ctx.getString(R.string.visitLoop_nextVisitAdds)) + model(nv.fromModel)) { next = !next }
    }
    if (empty) Banner(t(R.string.visitLoop_nothingConfirmed), Tone.ERROR)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(modifier = Modifier.heightIn(min = Tap), onClick = {
            if (answers.isEmpty() && meds.isEmpty() && procs.isEmpty() && !next) { empty = true; return@Button }
            onSave(SummaryChoice(
                answers = answers.sorted().map { reading.answers[it].candidate },
                medications = meds.sorted().map { reading.medications[it] }.filter { it.status == MedStatus.PLANNED || it.status == MedStatus.NEW }
                    .map { PlannedMedication(it.drug, it.therapyClass, it.status.name, it.quote, it.startOn) },
                procedures = procs.sorted().map { reading.procedures[it].let { p -> p.kind to p.quote } },
                nextVisit = if (next) reading.nextVisit?.date else null,
            ))
        }) { Text(t(R.string.visitLoop_saveConfirmed)) }
        TextButton(onClick = onDiscard, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_discard)) }
    }
}

@Composable
private fun VisitsCard(app: InclusionApplication, view: PatientView) {
    val ctx = LocalContext.current
    val upcoming = app.visits.upcoming()
    var editing by remember { mutableStateOf<Visit?>(null) }
    SectionCard(t(R.string.visitLoop_upcomingTitle)) {
        if (upcoming.isEmpty()) Muted(t(R.string.visitLoop_noVisits))
        for (v in upcoming) {
            if (editing?.id == v.id) { VisitForm(app, v) { editing = null }; continue }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                val day = ctx.formatDate(v.date)
                Text(if (v.time != null) t(R.string.visitLoop_visitAt, "date" to day, "time" to v.time) else day, style = MaterialTheme.typography.titleSmall)
                if (v.date == view.today) Chip(t(R.string.visitLoop_today))
                listOf(v.clinician, v.place).filter { it.isNotEmpty() }.joinToString(" · ").takeIf { it.isNotEmpty() }?.let { Muted(it) }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = { editing = v }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_edit)) }
                    TextButton(onClick = { app.visits.deleteVisit(v.id) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_delete)) }
                }
            }
        }
        if (view.isDemo && upcoming.isEmpty() && app.visits.sample() != null)
            OutlinedButton(onClick = { app.visits.addSampleVisit() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_addSample)) }
        Text(t(R.string.visitLoop_addTitle), style = MaterialTheme.typography.titleSmall)
        VisitForm(app, null) {}
    }
}

@Composable
private fun VisitForm(app: InclusionApplication, initial: Visit?, onDone: () -> Unit) {
    var date by remember(initial) { mutableStateOf(initial?.date ?: app.patient.view.value.today) }
    var time by remember(initial) { mutableStateOf(initial?.time ?: "") }
    var clinician by remember(initial) { mutableStateOf(initial?.clinician ?: "") }
    var place by remember(initial) { mutableStateOf(initial?.place ?: "") }
    var error by remember(initial) { mutableStateOf<VisitError?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(date, { date = it }, label = { Text(t(R.string.visitLoop_date)) }, placeholder = { Text("2026-12-01") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(time, { time = it }, label = { Text(t(R.string.visitLoop_time)) }, placeholder = { Text("09:30") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(clinician, { clinician = it.take(120) }, label = { Text(t(R.string.visitLoop_clinician)) }, placeholder = { Text(t(R.string.visitLoop_clinicianHint)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(place, { place = it.take(120) }, label = { Text(t(R.string.visitLoop_place)) }, placeholder = { Text(t(R.string.visitLoop_placeHint)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
        error?.let { Banner(key("visitLoop_errors_${it.name}", ""), Tone.ERROR) }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(modifier = Modifier.heightIn(min = Tap), onClick = {
                val input = VisitInput(date, time.ifBlank { null }, clinician, place)
                error = if (initial != null) app.visits.editVisit(initial.id, input) else app.visits.addVisit(input)
                if (error == null) { if (initial == null) { clinician = ""; place = ""; time = "" }; onDone() }
            }) { Text(t(R.string.visitLoop_save)) }
            if (initial != null) TextButton(onClick = onDone, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_cancel)) }
        }
    }
}

/** Home's card: shown only when a visit is planned or a door alert is running. */
@Composable
fun NextVisitCard(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val ctx = LocalContext.current
    val next = app.visits.next()
    val alerts = app.visits.alerts()
    if (next == null && alerts.isEmpty()) return
    SectionCard(t(R.string.visitLoop_nextTitle)) {
        Text(next?.let { ctx.formatDate(it.date) } ?: t(R.string.visitLoop_nextNone))
        val n = app.visits.agenda(view).size
        if (n > 0) Muted(t(R.string.visitLoop_nextQuestions, "count" to ctx.formatNumber(n.toDouble())))
        if (alerts.isNotEmpty()) Banner(t(R.string.visitLoop_alertTitle), Tone.ERROR)
        OutlinedButton(onClick = { nav.navigate(Routes.VISITS) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_openVisits)) }
    }
}

/**
 * "What is capecitabine?" (Visit Loop): public medicine, so the question may go to the cloud model
 * (PREFER_IN_CLOUD); only the drug's public name from the RxNorm table is ever asked. The chip says
 * which answered: the cloud, this device, or the built-in glossary for the drug's class.
 */
@Composable
fun DrugExplainer(app: InclusionApplication, drug: String) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember(drug) { mutableStateOf(false) }
    var out by remember(drug) { mutableStateOf<DrugExplainOutcome?>(null) }
    TextButton(onClick = {
        busy = true
        scope.launch { out = app.visits.explainDrug(drug, ctx.resources.configuration.locales[0].language); busy = false }
    }, enabled = !busy, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.visitLoop_drugAsk, "drug" to drug)) }
    if (busy) Muted(t(R.string.inbox_explain_loading))
    out?.let { o ->
        val (label, icon) = when {
            o is DrugExplainOutcome.Model && o.source == InferenceSource.IN_CLOUD -> t(R.string.inbox_explain_cloud) to Icons.Filled.Cloud
            o is DrugExplainOutcome.Model -> t(R.string.inbox_explain_device) to Icons.Filled.PhoneAndroid
            else -> t(R.string.inbox_explain_glossary) to Icons.Filled.MenuBook
        }
        val none = ctx.getString(R.string.visitLoop_drugGlossaryNone)
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(t(R.string.visitLoop_drugTitle, "drug" to drug), fontWeight = FontWeight.SemiBold)
                Chip(label, icon)
            }
            Text(
                when (o) {
                    is DrugExplainOutcome.Model -> o.text
                    is DrugExplainOutcome.Glossary -> o.therapyClass?.let { ctx.key("visitLoop_drugGlossary_$it", none) } ?: none
                },
            )
            Muted(t(R.string.visitLoop_drugDisclaimer) + " " + t(R.string.visitLoop_drugHint))
        }
    }
}
