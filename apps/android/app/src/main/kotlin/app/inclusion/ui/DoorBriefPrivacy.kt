// Door Check, the care-team brief (print, encrypted share link, answers approved one by one),
// Privacy (dial with consent, exact text that could leave, model setup, ledger, wipe, auto-wipe)
// and Settings (language, appearance, sign out / end demo).
package app.inclusion.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.print.PrintAttributes
import android.print.PrintManager
import android.text.Html
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.inclusion.BuildConfig
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.DataClass
import app.inclusion.application.DoorCheckQuery
import app.inclusion.application.DoorCheckSummary
import app.inclusion.application.ModelAvailability
import app.inclusion.application.PatientView
import app.inclusion.application.PrivacyMode
import app.inclusion.application.SessionUser
import app.inclusion.application.SharedBrief
import app.inclusion.application.TherapySeed
import app.inclusion.application.therapySeed
import app.inclusion.application.Feature
import app.inclusion.application.briefSymptomStory
import app.inclusion.application.careTeamQuestions
import app.inclusion.application.conflictValues
import app.inclusion.application.conflictedFacts
import app.inclusion.domain.engine.Group
import app.inclusion.records.FactStatus
import app.inclusion.domain.engine.factDef
import kotlinx.coroutines.launch
import java.time.Instant

private val DOOR_CLASSES = listOf("ADC_TOPO1", "ADC_OTHER", "PD1_PDL1_INHIBITOR", "CDK46_INHIBITOR", "PLATINUM", "TAXANE", "ANTI_HER2_ANTIBODY", "EGFR_TKI", "PARP_INHIBITOR", "INVESTIGATIONAL")

@Composable
fun DoorCheckScreen(app: InclusionApplication, view: PatientView, onCrossroads: (TherapySeed) -> Unit = {}) {
    val ctx = LocalContext.current
    var drug by remember { mutableStateOf("") }
    var newLine by remember { mutableStateOf(true) }
    var result by remember { mutableStateOf<DoorCheckSummary?>(null) }
    var unknown by remember { mutableStateOf(false) }
    var added by remember { mutableStateOf(false) }
    fun check(q: DoorCheckQuery) {
        added = false
        result = app.patient.doorCheck(q, newLine)
        unknown = result == null
    }
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.door_eyebrow), t(R.string.door_title), t(R.string.door_lede)) }
        if (view.insights == null) { item { Banner(t(R.string.door_needResults)) }; return@Screen }
        item {
            SectionCard {
                OutlinedTextField(drug, { drug = it }, label = { Text(t(R.string.door_drug)) }, supportingText = { Text(t(R.string.door_drugHint)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(verticalAlignment = Alignment.CenterVertically) { Switch(newLine, { newLine = it }); Text("  " + t(R.string.door_newLine)) }
                Button(onClick = { check(DoorCheckQuery.Drug(drug)) }, enabled = drug.isNotBlank(), modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.door_check)) }
                Text(t(R.string.door_orClass))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (c in DOOR_CLASSES) FilterChip(result?.therapyClass == c, { check(DoorCheckQuery.TherapyClass(c)) }, label = { Text(ctx.key("values_$c", c)) })
                }
                if (unknown) Banner(t(R.string.door_unknownDrug), Tone.WARNING)
            }
        }
        result?.let { r ->
            item {
                SectionCard(t(R.string.door_resultTitle, "drug" to ctx.key("values_${r.label}", r.label))) {
                    Text(if (r.closes.isEmpty()) t(R.string.door_closesNone) else t(R.string.door_closes, "count" to r.closes.size, "total" to r.before), fontWeight = FontWeight.SemiBold)
                    for (i in r.closes) Column {
                        Text("${i.title} (${i.nctId})")
                        i.spans.firstOrNull()?.let { Text("${t(R.string.door_because)} “${it.take(200)}”", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodySmall) }
                    }
                    Text(if (r.opens.isEmpty()) t(R.string.door_opensNone) else t(if (r.opens.size == 1) R.string.door_opensOne else R.string.door_opensOther, "count" to r.opens.size), fontWeight = FontWeight.SemiBold)
                    for (i in r.opens) Column {
                        Text("${i.title} (${i.nctId})")
                        i.spans.firstOrNull()?.let { Text("${t(R.string.door_because)} “${it.take(200)}”", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodySmall) }
                    }
                    if (r.shifts > 0) Muted(t(if (r.shifts == 1) R.string.door_shiftsOne else R.string.door_shiftsOther, "count" to r.shifts))
                    Banner(t(R.string.door_talk))
                    OutlinedButton(onClick = { app.patient.rememberDoorCheck(r); added = true }) { Text(t(R.string.door_addToBrief)) }
                    if (added) Banner(t(R.string.door_added), Tone.SUCCESS)
                    therapySeed(r.therapyClass, r.label)?.let { seed ->
                        OutlinedButton(onClick = { onCrossroads(seed) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.crossroads_fromDoor)) }
                        Muted(t(R.string.crossroads_fromDoorHint))
                    }
                }
            }
        }
        item { Muted(t(R.string.common_notAdvice)) }
    }
}

private fun linkOf(s: SharedBrief) = "${BuildConfig.PUBLIC_APP_URL}/b/${s.id}#${s.key}"

internal fun print(ctx: Context, html: String, job: String = "Inclusion brief") {
    val web = WebView(ctx)
    // The brief is built on the device and printed locally: the print view never loads anything.
    web.settings.blockNetworkLoads = true
    web.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String?) {
            ctx.getSystemService(PrintManager::class.java).print(job, view.createPrintDocumentAdapter(job), PrintAttributes.Builder().build())
        }
    }
    web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
}

@Composable
fun BriefScreen(app: InclusionApplication, view: PatientView) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var message by remember { mutableStateOf<Pair<String, Tone>?>(null) }
    var busy by remember { mutableStateOf(false) }
    var checked by remember { mutableStateOf(false) }
    var pdfFailed by remember { mutableStateOf(false) }
    val insights = view.insights
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.brief_eyebrow), t(R.string.brief_title), t(R.string.brief_lede)) }
        if (insights == null) { item { Banner(t(R.string.brief_noBrief)) }; return@Screen }
        val confirmed = view.state.facts.values.filter { it.status == FactStatus.CONFIRMED }.map { it.id }.toSet()
        val disputed = conflictedFacts(view.state.facts)
        val questions = careTeamQuestions(insights.results, insights.impacts, confirmed, conflicts = disputed)
        item {
            SectionCard(t(R.string.brief_questions)) {
                Muted(t(R.string.brief_questionsLede))
                if (questions.isEmpty()) Muted(t(R.string.brief_noQuestions))
                for (q in questions) Column {
                    Text(if (q.fact in disputed) t(R.string.android_brief_conflictQuestion, "fact" to ctx.factLabel(q.fact), "values" to view.state.facts[q.fact]?.let { f -> conflictValues(f).joinToString(" / ") { ctx.valueLabel(q.fact, it.value) } }.orEmpty()) else t(R.string.brief_question, "fact" to ctx.factLabel(q.fact)))
                    Muted(if (q.settles > 0) t(if (q.settles == 1) R.string.brief_questionSettlesOne else R.string.brief_questionSettlesOther, "count" to q.settles) else t(if ((q.openIn ?: 0) == 1) R.string.brief_questionOpenInOne else R.string.brief_questionOpenInOther, "count" to (q.openIn ?: 0)))
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // CARE-01: a real PDF made on this device, shared through the share sheet.
                    Button(onClick = {
                        pdfFailed = false
                        scope.launch {
                            val ok = runCatching { sharePdf(ctx, view) }.getOrDefault(false)
                            if (ok) app.patient.briefShared() else pdfFailed = true
                        }
                    }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.android_brief_pdf)) }
                    OutlinedButton(onClick = { briefDocument(ctx, view)?.let { print(ctx, it.toHtml()) } }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.brief_printBrief)) }
                }
                if (pdfFailed) Banner(t(R.string.android_brief_pdfFailed), Tone.ERROR)
            }
        }
        briefSymptomStory(view.state.pulse, view.today)?.let { story -> item { SectionCard(t(R.string.pulse_story_briefTitle)) { StoryLines(story) } } }
        item {
            SectionCard(t(R.string.brief_share)) {
                Muted(t(R.string.brief_shareLede))
                if (!view.config.on(Feature.SHARE_LINK)) { TurnedOff(); return@SectionCard }
                Button(enabled = !busy, modifier = Modifier.heightIn(min = Tap), onClick = {
                    busy = true
                    scope.launch {
                        message = runCatching { app.patient.shareBrief() }.fold(
                            { s -> ctx.t(R.string.brief_shareCreated, "date" to ctx.formatDate(s.expiresAt)) to Tone.SUCCESS },
                            { ctx.getString(R.string.brief_shareFailed) to Tone.ERROR },
                        )
                        busy = false
                    }
                }) { Text(t(R.string.brief_shareButton)) }
                message?.let { (m, tone) -> Banner(m, tone) }
            }
        }
        if (view.state.shares.isNotEmpty()) item {
            SectionCard(t(R.string.brief_shares)) {
                val now = Instant.now()
                for (s in view.state.shares) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    val expired = runCatching { Instant.parse(s.expiresAt) < now }.getOrDefault(true)
                    Muted(if (expired) t(R.string.brief_expired) else t(R.string.brief_shareLine, "date" to ctx.formatDate(s.createdAt), "expires" to ctx.formatDate(s.expiresAt)))
                    if (!expired) {
                        Text(linkOf(s), fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TextButton(onClick = { ctx.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(ctx.getString(R.string.brief_linkLabel), linkOf(s))) }) { Text(t(R.string.common_copy)) }
                            TextButton(onClick = { ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, linkOf(s)), null)) }) { Text(t(R.string.brief_linkLabel)) }
                        }
                    }
                }
                OutlinedButton(onClick = { scope.launch { app.patient.checkAnswers(); checked = true } }) { Text(t(R.string.brief_checkAnswers)) }
                if (checked && view.answers.isEmpty()) Muted(t(R.string.brief_answersNone))
            }
        }
        if (view.answers.isNotEmpty()) item {
            SectionCard(t(R.string.brief_answersTitle)) {
                Muted(t(R.string.brief_answersLede))
                for (set in view.answers) {
                    set.reply.note?.let { Text("${t(R.string.brief_clinicianNote)}: $it", fontStyle = FontStyle.Italic) }
                    for (a in set.reply.answers) Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(t(R.string.brief_answerLine, "fact" to ctx.factLabel(a.fact), "value" to ctx.valueLabel(a.fact, a.value)), Modifier.weight(1f))
                        val done = view.state.facts[a.fact]?.let { it.method.name == "CARE_TEAM" && it.value == a.value } == true
                        if (done) Chip(t(R.string.brief_approved)) else TextButton(onClick = { app.patient.applyAnswer(set.share, a) }) { Text(t(R.string.brief_approve)) }
                    }
                    TextButton(onClick = { app.patient.markReviewed(set.share); app.patient.runScreening() }) { Text(t(R.string.brief_rescreen)) }
                }
            }
        }
    }
}

@Composable
fun PrivacyScreen(app: InclusionApplication, view: PatientView, onOpen: (String) -> Unit = {}) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var confirmCloud by remember { mutableStateOf(false) }
    var showLeaves by remember { mutableStateOf(false) }
    var confirmWipe by remember { mutableStateOf(false) }
    var wiped by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { app.patient.refreshModel() }
    if (confirmCloud) AlertDialog(
        onDismissRequest = { confirmCloud = false },
        title = { Text(t(R.string.privacy_dialConfirmTitle)) },
        text = { Text(t(R.string.privacy_dialConfirmBody)) },
        confirmButton = { Button(onClick = { app.patient.setPrivacy(PrivacyMode.CLOUD_BACKUP); confirmCloud = false }) { Text(t(R.string.privacy_dialConfirm)) } },
        dismissButton = { TextButton(onClick = { confirmCloud = false }) { Text(t(R.string.common_cancel)) } },
    )
    if (confirmWipe) AlertDialog(
        onDismissRequest = { confirmWipe = false },
        title = { Text(t(R.string.privacy_wipeTitle)) },
        text = { Text(t(R.string.privacy_wipeConfirm)) },
        confirmButton = { Button(onClick = { confirmWipe = false; scope.launch { app.patient.wipe(); wiped = true } }) { Text(t(R.string.privacy_wipeButton)) } },
        dismissButton = { TextButton(onClick = { confirmWipe = false }) { Text(t(R.string.common_cancel)) } },
    )
    Screen {
        item { PageHeader(t(R.string.privacy_eyebrow), t(R.string.privacy_title), t(R.string.privacy_lede)) }
        item {
            SectionCard(t(R.string.privacy_dialTitle)) {
                if (view.isDemo) Muted(t(R.string.privacy_demoNote))
                for ((mode, title, body) in listOf(
                    Triple(PrivacyMode.DEVICE_ONLY, R.string.privacy_dialDevice, R.string.privacy_dialDeviceBody),
                    Triple(PrivacyMode.CLOUD_BACKUP, R.string.privacy_dialCloud, R.string.privacy_dialCloudBody),
                )) Row(verticalAlignment = Alignment.Top, modifier = Modifier.heightIn(min = Tap)) {
                    RadioButton(view.state.privacy == mode, onClick = { if (mode == PrivacyMode.CLOUD_BACKUP) { if (view.state.privacy != mode) confirmCloud = true } else app.patient.setPrivacy(mode) })
                    Column { Text(t(title), fontWeight = FontWeight.SemiBold); Muted(t(body)) }
                }
                TextButton(onClick = { showLeaves = !showLeaves }) { Text(t(R.string.privacy_whatLeaves)) }
                if (showLeaves) {
                    Muted(t(R.string.privacy_whatLeavesLede))
                    Text(view.summary?.text ?: "", fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        item {
            SectionCard(t(R.string.privacy_modelTitle)) {
                val a = view.modelAvailability
                Text(when (a) {
                    ModelAvailability.AVAILABLE -> t(R.string.privacy_modelAvailable)
                    ModelAvailability.DOWNLOADABLE -> t(R.string.privacy_modelDownloadable)
                    ModelAvailability.DOWNLOADING -> t(R.string.privacy_modelDownloading)
                    ModelAvailability.UNSUPPORTED -> t(R.string.privacy_modelUnsupported)
                    else -> t(R.string.privacy_modelUnavailable)
                })
                view.modelProgress?.let { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()); Muted(t(R.string.privacy_modelProgress, "percent" to "${it / 1_000_000} MB")) }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (a == ModelAvailability.DOWNLOADABLE) Button(onClick = { scope.launch { app.patient.downloadModel() } }) { Text(t(R.string.privacy_modelDownload)) }
                    TextButton(onClick = { scope.launch { app.patient.refreshModel() } }) { Text(t(R.string.privacy_modelCheck)) }
                }
            }
        }
        item {
            SectionCard(t(R.string.privacy_ledgerTitle)) {
                Muted(t(R.string.privacy_ledgerLede))
                val l = view.ledger
                val onDevice = l.count { it.purpose.name == "MODEL_ON_DEVICE" }
                val encrypted = l.count { it.dataClass == DataClass.ENCRYPTED }
                val toCloud = l.count { it.dataClass == DataClass.DEIDENTIFIED }
                val downloads = l.count { it.dataClass.name == "PUBLIC" }
                Text(t(R.string.privacy_ledgerSummary, "onDevice" to t(if (onDevice == 1) R.string.privacy_ledgerOnDeviceOne else R.string.privacy_ledgerOnDeviceOther, "count" to onDevice), "encrypted" to t(if (encrypted == 1) R.string.privacy_ledgerEncryptedOne else R.string.privacy_ledgerEncryptedOther, "count" to encrypted), "cloud" to t(if (toCloud == 1) R.string.privacy_ledgerCloudOne else R.string.privacy_ledgerCloudOther, "count" to toCloud), "public" to t(if (downloads == 1) R.string.privacy_ledgerPublicOne else R.string.privacy_ledgerPublicOther, "count" to downloads)), fontWeight = FontWeight.SemiBold)
                if (l.isEmpty()) Muted(t(R.string.privacy_ledgerEmpty))
                for (e in l.take(40)) Column {
                    Text(ctx.key("privacy_purposes_${e.purpose.name}", ctx.key("android_purposes_${e.purpose.name}", e.purpose.name)), fontWeight = FontWeight.Medium)
                    Muted("${ctx.formatDate(e.at)} · ${e.host} · ${ctx.key("privacy_classes_${e.dataClass.name}")} · ${e.bytesOut} / ${e.bytesIn} B")
                }
            }
        }
        item { SectionCard(t(R.string.privacy_airplaneTitle)) { Muted(t(R.string.privacy_airplaneBody)) } }
        item { AppLockCard(app) }
        item { WatchCard(app, view) }
        item { CountsCard(app, view) }
        item { PressureOptInCard(app, view, onOpen) }
        item { ReportCardSection() }
        item {
            SectionCard(t(R.string.privacy_wipeTitle)) {
                Muted(t(R.string.privacy_wipeBody))
                Button(onClick = { confirmWipe = true }) { Text(t(R.string.privacy_wipeButton)) }
                if (wiped) Banner(t(R.string.privacy_wiped), Tone.SUCCESS)
                Text(t(R.string.privacy_autoWipe))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(view.state.autoWipeDays == null, { app.patient.setAutoWipe(null) }, label = { Text(t(R.string.privacy_autoWipeNever)) })
                    for (d in listOf(7, 30, 90)) FilterChip(view.state.autoWipeDays == d, { app.patient.setAutoWipe(d) }, label = { Text(t(R.string.privacy_autoWipeDays, "days" to d)) })
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(app: InclusionApplication, user: SessionUser, onOpen: (String) -> Unit = {}) {
    val scope = rememberCoroutineScope()
    val prefs = app.preferences
    var lang by remember { mutableStateOf(prefs.language) }
    val theme by prefs.theme.collectAsState()
    Screen {
        item { PageHeader(t(R.string.preferences_label), t(R.string.preferences_label)) }
        if (prefs.canChooseLanguage) item {
            SectionCard(t(R.string.preferences_language)) {
                for ((code, name) in listOf(null to t(R.string.preferences_deviceLanguage, "language" to java.util.Locale.getDefault().displayLanguage), "en" to "English", "fr" to "Français", "es" to "Español", "de" to "Deutsch", "it" to "Italiano")) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.heightIn(min = Tap)) {
                        RadioButton(lang == code, { lang = code; prefs.language = code; app.auth.setLanguage(code ?: java.util.Locale.getDefault().language) }); Text(name)
                    }
                }
            }
        }
        item {
            SectionCard(t(R.string.preferences_appearance)) {
                for ((c, label) in listOf(ThemeChoice.SYSTEM to R.string.preferences_themeSystem, ThemeChoice.LIGHT to R.string.preferences_themeLight, ThemeChoice.DARK to R.string.preferences_themeDark)) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.heightIn(min = Tap)) { RadioButton(theme == c, { prefs.setTheme(c) }); Text(t(label)) }
                }
            }
        }
        if (!user.anonymous) item {
            SectionCard(t(R.string.profiles_eyebrow)) {
                Muted(t(R.string.profiles_cta))
                OutlinedButton(onClick = { onOpen(Routes.PROFILES) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.profiles_manage)) }
                OutlinedButton(onClick = { onOpen(Routes.CIRCLE) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_nav)) }
            }
        }
        item {
            SectionCard(t(R.string.nav_menuTitle)) {
                if (user.anonymous) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { scope.launch { app.auth.startDemo() } }) { Text(t(R.string.demo_restart)) }
                        Button(onClick = { scope.launch { app.auth.endDemo() } }) { Text(t(R.string.demo_end)) }
                    }
                } else {
                    user.email?.let { Muted(it) }
                    Button(onClick = { scope.launch { app.auth.signOut() } }) { Text(t(R.string.auth_signOut)) }
                }
            }
        }
        item { Muted(t(R.string.footer_license)) }
        item { Muted(t(R.string.footer_disclaimer)) }
    }
}
