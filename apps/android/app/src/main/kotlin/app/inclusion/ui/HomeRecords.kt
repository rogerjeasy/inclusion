// Home (workspace overview) and Records (sample patients, Health Connect, patient portal, FHIR
// file, pasted report, report photo, treatment timeline). Records are read on this device; every fact found waits for confirmation.
package app.inclusion.ui

import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.Either
import app.inclusion.application.ImportError
import app.inclusion.application.ImportSummary
import app.inclusion.application.ModelAvailability
import app.inclusion.application.PatientView
import app.inclusion.application.SourceKind
import app.inclusion.domain.engine.Group
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val SAMPLES = listOf(
    Triple("rosa", R.string.home_sampleRosa, R.string.home_sampleRosaBody),
    Triple("daniel", R.string.home_sampleDaniel, R.string.home_sampleDanielBody),
    Triple("mei", R.string.home_sampleMei, R.string.home_sampleMeiBody),
)

/** REC-12: the way in for people without electronic records. */
@Composable
fun InterviewCard(nav: NavHostController) {
    SectionCard(t(R.string.interview_cardTitle)) {
        Muted(t(R.string.interview_cardBody))
        Button(onClick = { nav.navigate(Routes.INTERVIEW) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_start)) }
    }
}

@Composable
fun SamplePicker(app: InclusionApplication, nav: NavHostController) {
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        for ((id, name, body) in SAMPLES) {
            SectionCard(t(name)) {
                Muted(t(body))
                Button(onClick = { scope.launch { app.patient.loadSample(id); nav.navigate(Routes.FACTS) } }, modifier = Modifier.heightIn(min = Tap)) {
                    Text(t(R.string.home_loadSample, "name" to ctx.getString(name).substringBefore(',')))
                }
            }
        }
        Muted(t(R.string.home_replaceWarning))
    }
}

@Composable
fun HomeScreen(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val s = view.state
    val sampleName = s.sources.firstOrNull { it.kind == SourceKind.SAMPLE }?.label
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        view.activeProfile?.let { p -> item { Banner(t(R.string.profiles_active, "name" to p.label)) } }
        item {
            PageHeader(
                t(R.string.home_eyebrow),
                if (sampleName != null) t(R.string.home_titleSample, "name" to sampleName) else t(R.string.home_title),
                t(R.string.home_lede),
            )
        }
        // Today leads with the daily things: Daily Pulse, the twenty-second check-in, on the device.
        item { Button(onClick = { nav.navigate(Routes.PULSE) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.pulse_dashboard_open) + " · " + t(R.string.pulse_nav)) } }
        // Results Before the Call: new lab values and reports, read on this device.
        item {
            val inbox = app.results.inbox(s)
            SectionCard(t(R.string.inbox_title)) {
                Muted(t(R.string.inbox_sources_body))
                // "1 new result to read.": never a value here; results are read on their own screen.
                if (inbox.unread > 0) Text(fill(key("inbox_today_new${if (inbox.unread == 1) "One" else "Other"}"), arrayOf("count" to inbox.unread)), fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold)
                if (inbox.held > 0) Text(fill(key("inbox_held_body${if (inbox.held == 1) "One" else "Other"}"), arrayOf("count" to inbox.held)))
                Button(onClick = { nav.navigate(Routes.NEW_RESULTS) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.inbox_nav)) }
            }
        }
        // The next visit and any door alert, before the trial summary.
        item { NextVisitCard(app, nav, view) }
        for (a in app.visits.alerts()) item { DoorAlertCard(app, nav, a) }
        if (s.changes.isNotEmpty()) item {
            SectionCard(t(R.string.home_changesTitle)) {
                Muted(t(R.string.home_changesBody))
                for (c in s.changes.take(5)) TextButton(onClick = { nav.navigate(Routes.trial(c.nctId)) }) {
                    Text("${c.nctId}: ${if (c.from == null) t(R.string.home_changeNew) else key("groups_${c.from!!.name}")} → ${key("groups_${c.to.name}")}")
                }
                TextButton(onClick = { app.patient.dismissChanges() }) { Text(t(R.string.home_dismiss)) }
            }
        }
        amendedTrials(view).takeIf { it.isNotEmpty() }?.let { amended ->
            item {
                SectionCard(t(R.string.android_watch_homeTitle)) {
                    Muted(t(R.string.android_watch_homeBody))
                    for (id in amended.take(6)) TextButton(onClick = { nav.navigate(Routes.trial(id)) }, modifier = Modifier.heightIn(min = Tap)) {
                        Text(view.programsById[id]?.title?.let { "$it ($id)" } ?: id)
                    }
                }
            }
        }
        if (view.answers.isNotEmpty()) item {
            SectionCard(t(R.string.home_answersTitle)) {
                Muted(t(R.string.home_answersBody))
                Button(onClick = { nav.navigate(Routes.BRIEF) }) { Text(t(R.string.home_reviewAnswers)) }
            }
        }
        if (s.facts.isEmpty()) {
            if (view.isDemo) item { SectionCard(t(R.string.home_pickSample)) { Muted(t(R.string.home_pickSampleBody)); SamplePicker(app, nav) } }
            else {
                item {
                    SectionCard(t(R.string.home_startTitle)) {
                        Muted(t(R.string.home_startBody))
                        Button(onClick = { nav.navigate(Routes.RECORDS) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.home_startButton)) }
                    }
                }
                item { InterviewCard(nav) }
            }
        } else {
            item {
                SectionCard(t(R.string.home_factsCard)) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Chip(t(if (view.counts.confirmed == 1) R.string.home_factsConfirmedOne else R.string.home_factsConfirmedOther, "count" to view.counts.confirmed))
                        Chip(t(R.string.home_factsToReview, "count" to view.counts.toReview))
                        if (view.counts.conflicts > 0) Chip(t(R.string.home_factsConflicts, "count" to view.counts.conflicts))
                    }
                    Button(onClick = { nav.navigate(Routes.FACTS) }) { Text(t(R.string.home_reviewFacts)) }
                }
            }
            item {
                SectionCard(t(R.string.home_travelCard)) {
                    Muted(s.travel?.let { t(R.string.home_travelSet, "km" to it.radiusKm, "zip" to it.zip) } ?: t(R.string.home_travelUnset))
                }
            }
            item {
                SectionCard(t(R.string.home_resultsCard)) {
                    val trials = view.insights?.results?.trials.orEmpty()
                    val possible = trials.count { it.group == Group.POSSIBLE_MATCH }
                    val needs = trials.count { it.group == Group.NEEDS_CONVERSATION }
                    Muted(t(R.string.home_resultsBody, "possible" to t(if (possible == 1) R.string.home_resultsPossibleOne else R.string.home_resultsPossibleOther, "count" to possible), "needs" to t(if (needs == 1) R.string.home_resultsNeedsOne else R.string.home_resultsNeedsOther, "count" to needs)))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { nav.navigate(Routes.RESULTS) }) { Text(t(R.string.home_seeResults)) }
                        OutlinedButton(onClick = { app.patient.runScreening(); nav.navigate(Routes.RESULTS) }) { Text(t(R.string.home_checkTrials)) }
                    }
                }
            }
            view.insights?.impacts?.takeIf { it.isNotEmpty() }?.let { impacts ->
                item {
                    val ctx = LocalContext.current
                    SectionCard(t(R.string.home_nextSteps)) {
                        for (i in impacts.take(3)) Text("• ${ctx.factLabel(i.fact)}: ${t(if (i.settles == 1) R.string.impact_settlesOne else R.string.impact_settlesOther, "count" to i.settles)}")
                    }
                }
            }
        }
        if (view.programs.isNotEmpty()) item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { nav.navigate(Routes.BROWSE) }) { Text(t(R.string.browse_fromHome)) }
                TextButton(onClick = { nav.navigate(Routes.SAVED) }) { Text(t(R.string.compare_nav)) }
                TextButton(onClick = { nav.navigate(Routes.GLOSSARY) }) { Text(t(R.string.glossary_nav)) }
            }
        }
        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { nav.navigate(Routes.RECORDS) }) { Text(t(R.string.appNav_records)) }
                OutlinedButton(onClick = { nav.navigate(Routes.BRIEF) }) { Text(t(R.string.appNav_brief)) }
                OutlinedButton(onClick = { nav.navigate(Routes.CROSSROADS) }) { Text(t(R.string.crossroads_nav)) }
                OutlinedButton(onClick = { nav.navigate(Routes.VISITS) }) { Text(t(R.string.visitLoop_nav)) }
            }
        }
        if (!s.airplaneOffered && s.facts.isNotEmpty()) item {
            SectionCard(t(R.string.home_airplaneTitle)) {
                Muted(t(R.string.home_airplaneBody))
                TextButton(onClick = { app.patient.markAirplaneOffered() }) { Text(t(R.string.home_airplaneDone)) }
            }
        }
    }
}

@Composable
internal fun ImportResult(result: Either<ImportSummary, ImportError>?, nav: NavHostController) {
    when (result) {
        null -> Unit
        is Either.Ok -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Banner(t(if (result.value.facts == 1) R.string.records_importedOne else R.string.records_importedOther, "facts" to result.value.facts) + if (result.value.fromModel > 0) " " + t(if (result.value.fromModel == 1) R.string.records_importedModelOne else R.string.records_importedModelOther, "count" to result.value.fromModel) else "", Tone.SUCCESS)
            TextButton(onClick = { nav.navigate(Routes.FACTS) }) { Text(t(R.string.records_reviewNow)) }
        }
        is Either.Err -> Banner(key("records_errors_${result.error.name}"), Tone.ERROR)
    }
}

@Composable
fun RecordsScreen(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    var result by remember { mutableStateOf<Either<ImportSummary, ImportError>?>(null) }
    var report by remember { mutableStateOf("") }
    var reportTitle by remember { mutableStateOf("") }
    val pickFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        uri ?: return@rememberLauncherForActivityResult
        scope.launch {
            val (name, text) = withContext(Dispatchers.IO) {
                val name = ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null } ?: "file"
                name to (ctx.contentResolver.openInputStream(uri)?.use { String(it.readBytes()) } ?: "")
            }
            result = app.patient.importFhir(text, name)
        }
    }
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.records_eyebrow), t(R.string.records_title), t(R.string.records_lede)) }
        item { ImportResult(result, nav) }
        item { SectionCard(t(R.string.records_samplesTitle)) { SamplePicker(app, nav) } }
        item { HealthRecordsCard(app, view) { result = it } }
        // The test portal has synthetic patients only, so the demo offers it too (as on the web).
        item { PortalCard(app, nav) }
        if (view.isDemo) item { Banner(t(R.string.records_demoOnly)) } else {
            item {
                SectionCard(t(R.string.records_fileTitle)) {
                    Muted(t(R.string.records_fileBody))
                    Button(onClick = { pickFile.launch(arrayOf("application/json", "application/fhir+json", "application/x-ndjson", "text/plain", "*/*")) }) { Text(t(R.string.records_fileButton)) }
                }
            }
            item {
                SectionCard(t(R.string.records_reportTitle)) {
                    Muted(t(R.string.records_reportBody))
                    OutlinedTextField(reportTitle, { reportTitle = it }, label = { Text(t(R.string.records_reportTitleLabel)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(report, { report = it }, label = { Text(t(R.string.records_reportLabel)) }, minLines = 5, modifier = Modifier.fillMaxWidth())
                    Button(onClick = {
                        val title = reportTitle.ifBlank { ctx.getString(R.string.records_reportTitleDefault) }
                        scope.launch { result = app.patient.readReport(report, title); if (result is Either.Ok) report = "" }
                    }, enabled = report.isNotBlank()) { Text(t(R.string.records_reportButton)) }
                }
            }
            item { ReportSnapCard(app, nav, view) }
        }
        item { InterviewCard(nav) }
        item {
            SectionCard(t(R.string.records_timelineTitle)) {
                Muted(t(R.string.records_timelineBody))
                OutlinedButton(onClick = { nav.navigate(Routes.TIMELINE) }) { Text(t(R.string.records_timelineButton)) }
            }
        }
        if (view.state.sources.isNotEmpty()) item {
            SectionCard(t(R.string.records_sourcesTitle)) {
                for (src in view.state.sources) Text(t(if (src.facts == 1) R.string.records_sourceLineOne else R.string.records_sourceLineOther, "kind" to key("records_source_${src.kind.name}"), "label" to src.label, "count" to src.facts), fontWeight = FontWeight.Normal)
            }
        }
    }
}
