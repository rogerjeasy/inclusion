// Caregiver profiles (REC-14) and the Criteria Pressure Map (ECO-02).
package app.inclusion.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.Feature
import app.inclusion.application.MAX_LABEL
import app.inclusion.application.MAX_PROFILES
import app.inclusion.application.PRESSURE_CATEGORIES
import app.inclusion.application.PRESSURE_MIN_REPORTS
import app.inclusion.application.PatientView
import app.inclusion.application.PressureMap
import app.inclusion.application.Profile
import app.inclusion.application.truthProbability
import kotlinx.coroutines.launch
import java.text.NumberFormat
import kotlin.math.roundToInt

@Composable
fun ProfilesScreen(app: InclusionApplication, view: PatientView) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var renaming by remember { mutableStateOf<Profile?>(null) }
    var removing by remember { mutableStateOf<Profile?>(null) }
    val idx = view.profiles
    renaming?.let { p ->
        var label by remember(p.id) { mutableStateOf(p.label) }
        AlertDialog(
            onDismissRequest = { renaming = null },
            title = { Text(t(R.string.profiles_rename)) },
            text = { OutlinedTextField(label, { label = it.take(MAX_LABEL) }, label = { Text(t(R.string.profiles_renameLabel, "name" to p.label)) }, singleLine = true) },
            confirmButton = { Button(onClick = { scope.launch { app.patient.renameProfile(p.id, label) }; renaming = null }) { Text(t(R.string.profiles_save)) } },
            dismissButton = { TextButton(onClick = { renaming = null }) { Text(t(R.string.profiles_cancel)) } },
        )
    }
    removing?.let { p ->
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text(t(R.string.profiles_remove)) },
            text = { Text(t(R.string.profiles_removeConfirm, "name" to p.label)) },
            confirmButton = { Button(onClick = { scope.launch { app.patient.removeProfile(p.id) }; removing = null }) { Text(t(R.string.profiles_removeYes)) } },
            dismissButton = { TextButton(onClick = { removing = null }) { Text(t(R.string.profiles_cancel)) } },
        )
    }
    Screen {
        item { PageHeader(t(R.string.profiles_eyebrow), t(R.string.profiles_title), t(R.string.profiles_lede)) }
        item {
            SectionCard(t(R.string.profiles_label)) {
                PersonRow(t(R.string.profiles_selfName), idx.active == null, onOpen = { scope.launch { app.patient.switchProfile(null) } })
                for (p in idx.list) Column {
                    PersonRow(p.label, idx.active == p.id, onOpen = { scope.launch { app.patient.switchProfile(p.id) } })
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = { renaming = p }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.profiles_rename)) }
                        TextButton(onClick = { removing = p }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.profiles_remove)) }
                    }
                }
            }
        }
        item {
            SectionCard(t(R.string.profiles_addTitle)) {
                if (idx.list.size >= MAX_PROFILES) { Muted(t(R.string.profiles_full, "max" to MAX_PROFILES)); return@SectionCard }
                OutlinedTextField(name, { name = it.take(MAX_LABEL) }, Modifier.fillMaxWidth(), label = { Text(t(R.string.profiles_addLabel)) }, supportingText = { Text(t(R.string.profiles_addHint)) }, singleLine = true)
                Button(onClick = { scope.launch { if (app.patient.addProfile(name)) name = "" } }, enabled = name.isNotBlank(), modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.profiles_add)) }
            }
        }
        item { Muted(t(R.string.profiles_wipeNote)) }
    }
}

@Composable
private fun PersonRow(label: String, current: Boolean, onOpen: () -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = MaterialTheme.typography.titleMedium)
        if (current) Chip(t(R.string.profiles_current), Icons.Filled.CheckCircle)
        else OutlinedButton(onClick = onOpen, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.profiles_open)) }
    }
}

/** ECO-02: the public map, debiased and suppressed on the device; the same totals for everyone. */
@Composable
fun PressureScreen(app: InclusionApplication, view: PatientView) {
    val ctx = LocalContext.current
    var map by remember { mutableStateOf<PressureMap?>(null) }
    var failed by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) {
        if (view.config.on(Feature.PRESSURE_MAP)) {
            map = runCatching { app.patient.pressureMap() }.getOrNull()
            failed = map == null
        }
        loading = false
    }
    val pct = remember { NumberFormat.getIntegerInstance(ctx.resources.configuration.locales[0]) }
    Screen {
        item { PageHeader(t(R.string.pressure_eyebrow), t(R.string.pressure_title), t(R.string.pressure_lede)) }
        if (!view.config.on(Feature.PRESSURE_MAP)) { item { TurnedOff() }; return@Screen }
        item {
            SectionCard(t(R.string.pressure_howTitle)) {
                for (k in listOf(R.string.pressure_how1, R.string.pressure_how2, R.string.pressure_how3, R.string.pressure_how4, R.string.pressure_how5)) {
                    Text("• " + t(k, "p" to (truthProbability() * 100).roundToInt()))
                }
            }
        }
        item {
            SectionCard(t(R.string.pressure_chartTitle)) {
                val m = map
                when {
                    loading -> LinearProgressIndicator(Modifier.fillMaxWidth())
                    failed || m == null -> Banner(t(R.string.pressure_unavailable), Tone.WARNING)
                    !m.enough -> {
                        Muted(t(R.string.pressure_reports, "count" to ctx.formatNumber(m.reports.toDouble())))
                        Banner(t(R.string.pressure_notEnough, "min" to PRESSURE_MIN_REPORTS))
                    }
                    else -> {
                        Muted(t(R.string.pressure_reports, "count" to ctx.formatNumber(m.reports.toDouble())))
                        for (c in m.categories) Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            val label = ctx.key("pressure_categories_${c.category}", c.category)
                            val share = t(R.string.pressure_share, "share" to pct.format((c.share * 100).roundToInt()))
                            Text(label)
                            LinearProgressIndicator(progress = { c.share.toFloat() }, modifier = Modifier.fillMaxWidth().semantics { contentDescription = "$label: $share" })
                            Muted(share)
                        }
                        if (m.suppressed > 0) Muted(t(if (m.suppressed == 1) R.string.pressure_suppressedOne else R.string.pressure_suppressedOther, "count" to m.suppressed))
                    }
                }
                Muted(t(R.string.pressure_method, "k" to PRESSURE_CATEGORIES.size))
            }
        }
    }
}
