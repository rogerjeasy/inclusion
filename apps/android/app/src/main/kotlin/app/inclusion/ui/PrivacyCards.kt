// Privacy page additions: the app lock (PRV-09), Amendment Watch on or off (TRI-06), the anonymous
// counts (PRV-13, ECO-04), the Criteria Pressure Map opt-in (ECO-02), the Model Report Card
// (OPS-03) and the PDF brief's share sheet (CARE-01).
package app.inclusion.ui

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.Feature
import app.inclusion.application.PatientView
import app.inclusion.application.ReportCard
import app.inclusion.application.parseReportCard
import app.inclusion.system.AppLock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.text.NumberFormat

/** A switch with its label as one 48 dp tap target, read as one control by TalkBack. */
@Composable
fun SwitchRow(label: String, checked: Boolean, enabled: Boolean = true, hint: String? = null, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = Tap).toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onChange),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, fontWeight = FontWeight.Medium)
            hint?.let { Muted(it) }
        }
        Switch(checked = checked, onCheckedChange = null, enabled = enabled)
    }
}

@Composable
fun AppLockCard(app: InclusionApplication) {
    val ctx = LocalContext.current
    val on by app.lock.on.collectAsState()
    val available = remember { AppLock.available(ctx) }
    SectionCard(t(R.string.android_lock_title)) {
        Muted(t(R.string.android_lock_body))
        SwitchRow(t(R.string.android_lock_label), on, enabled = available || on) { app.lock.setEnabled(it) }
        if (!available && !on) Muted(t(R.string.android_lock_unavailable))
    }
}

@Composable
fun WatchCard(app: InclusionApplication, view: PatientView) {
    val scope = rememberCoroutineScope()
    val ask = rememberNotificationAsk()
    SectionCard(t(R.string.android_watch_title)) {
        Muted(t(R.string.android_watch_body))
        SwitchRow(t(R.string.android_watch_label), view.switches.watch) { on ->
            if (on) ask.ask { scope.launch { app.patient.setWatch(true) } } else scope.launch { app.patient.setWatch(false) }
        }
    }
}

@Composable
fun CountsCard(app: InclusionApplication, view: PatientView) {
    SectionCard(t(R.string.android_counts_title)) {
        Muted(t(R.string.android_counts_body))
        SwitchRow(t(R.string.android_counts_telemetry), view.switches.telemetry, hint = t(R.string.android_counts_telemetryHint)) { app.patient.setTelemetry(it) }
        HorizontalDivider()
        if (!view.config.on(Feature.IMPACT_COUNTERS)) TurnedOff()
        else if (view.isDemo) Muted(t(R.string.android_counts_demo))
        else SwitchRow(t(R.string.android_counts_impact), view.switches.impact, hint = t(R.string.android_counts_impactHint)) { app.patient.setImpact(it) }
    }
}

@Composable
fun PressureOptInCard(app: InclusionApplication, view: PatientView, onOpen: (String) -> Unit) {
    val ctx = LocalContext.current
    SectionCard(t(R.string.pressure_optTitle)) {
        Muted(t(R.string.pressure_optBody))
        when {
            !view.config.on(Feature.PRESSURE_MAP) -> TurnedOff()
            view.isDemo -> Muted(t(R.string.pressure_optDemo))
            else -> {
                SwitchRow(t(R.string.pressure_optLabel), view.state.pressureOptIn) { app.patient.setPressureOptIn(it) }
                if (view.state.pressureOptIn) view.state.pressureSentAt?.let { Muted(t(R.string.pressure_lastSent, "date" to ctx.formatDate(it))) }
            }
        }
        TextButton(onClick = { onOpen(Routes.PRESSURE) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.pressure_seeMap)) }
    }
}

/** OPS-03: only measured rows show numbers; the rest say "Not measured yet". */
@Composable
fun ReportCardSection() {
    val ctx = LocalContext.current
    val card: ReportCard? = remember { runCatching { parseReportCard(ctx.assets.open("report-card.json").use { String(it.readBytes()) }) }.getOrNull() }
    val pct = remember { NumberFormat.getPercentInstance(ctx.resources.configuration.locales[0]).apply { maximumFractionDigits = 1 } }
    SectionCard(t(R.string.android_reportCard_title)) {
        if (card == null) { Muted(t(R.string.android_reportCard_notMeasured)); return@SectionCard }
        Muted(t(R.string.android_reportCard_lede, "benchmark" to card.benchmark, "size" to ctx.formatNumber(card.benchmarkSize.toDouble())))
        for (row in card.rows) Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            HorizontalDivider()
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(ctx.key("android_reportCard_backends_" + row.backend.replace('-', '_'), row.backend), fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                if (row.backend == "gemini-nano-android") Chip(t(R.string.android_reportCard_thisDevice))
            }
            Muted(row.model)
            val m = row.measured
            if (m == null) Text(t(R.string.android_reportCard_notMeasured), style = MaterialTheme.typography.bodyMedium)
            else {
                Text(t(R.string.android_reportCard_agreement, "value" to pct.format(m.agreement)))
                Text(t(R.string.android_reportCard_unsafe, "value" to pct.format(m.unsafeErrorRate)))
                Text(t(R.string.android_reportCard_unknown, "value" to pct.format(m.unknownRate)))
                Muted(t(R.string.android_reportCard_measured, "date" to ctx.formatDate(m.measuredAt), "n" to m.n))
            }
        }
    }
}

/** Writes the brief as a PDF in the private cache and opens the share sheet with a one-time grant. */
suspend fun sharePdf(ctx: Context, view: PatientView): Boolean {
    val doc = briefDocument(ctx, view) ?: return false
    val dir = File(ctx.cacheDir, "brief")
    val file = withContext(Dispatchers.IO) {
        // One brief at a time: older copies are deleted first.
        dir.listFiles()?.forEach { it.delete() }
        File(dir, "inclusion-brief.pdf").also { doc.writePdf(ctx, it) }
    }
    val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.files", file)
    val send = Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    ctx.startActivity(Intent.createChooser(send, ctx.getString(R.string.android_brief_pdf)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    return true
}
