// Your facts (Fact Forge): value, source, quote and date for every fact; records that disagree side
// by side; only confirmed facts are used. A manual editor for every fact, travel distance, and the
// treatment timeline.
package app.inclusion.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Help
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.PatientView
import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.factDef
import app.inclusion.domain.generated.FactKind
import app.inclusion.records.FactStatus
import app.inclusion.records.ForgedFact
import app.inclusion.records.Setting
import app.inclusion.records.factAreas
import app.inclusion.records.members
import app.inclusion.records.mergeWithNext
import app.inclusion.records.setSetting
import app.inclusion.records.splitCourse

@Composable
private fun FactCard(app: InclusionApplication, f: ForgedFact, onEdit: () -> Unit) {
    val ctx = LocalContext.current
    SectionCard(ctx.factLabel(f.id)) {
        Text(ctx.valueLabel(f.id, f.value), style = MaterialTheme.typography.titleMedium)
        when {
            f.conflicts.isNotEmpty() -> Chip(t(R.string.facts_statusConflict), Icons.Filled.Warning, MaterialTheme.colorScheme.secondaryContainer, MaterialTheme.colorScheme.onSecondaryContainer)
            f.status == FactStatus.CONFIRMED -> Chip(t(R.string.facts_statusConfirmed), Icons.Filled.CheckCircle, MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer)
            else -> Chip(t(R.string.facts_statusToReview), Icons.Filled.Help)
        }
        val source = ctx.key("documents_${f.source.document.name}") + (f.source.title?.let { " · $it" } ?: "")
        Muted("${t(R.string.facts_source)}: " + (f.source.date?.let { t(R.string.facts_sourceDated, "source" to source, "date" to ctx.formatDate(it)) } ?: source) + " · " + ctx.key("methods_${f.method.name}"))
        f.source.quote?.takeIf { it.isNotBlank() }?.let { Text("${t(R.string.facts_quote)}: “$it”", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodyMedium) }
        f.candidate.qualifier?.let { Muted("${t(R.string.facts_qualifier)}: $it") }
        f.candidate.observedAt?.let { Muted(t(R.string.facts_observed, "date" to ctx.formatDate(it))) }
        if (f.conflicts.isNotEmpty()) {
            Text(t(R.string.facts_conflictTitle), fontWeight = FontWeight.SemiBold)
            Muted(t(R.string.facts_conflictBody))
            for (c in listOf(f.candidate) + f.conflicts) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(ctx.valueLabel(f.id, c.value))
                        Muted(ctx.key("documents_${c.source.document.name}") + (c.source.date?.let { ", " + ctx.formatDate(it) } ?: ""))
                    }
                    TextButton(onClick = { app.patient.resolve(f.id, c) }) { Text(t(R.string.facts_useThis)) }
                }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (f.status != FactStatus.CONFIRMED && f.conflicts.isEmpty()) Button(onClick = { app.patient.confirm(f.id) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.common_confirm)) }
            OutlinedButton(onClick = onEdit, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.common_edit)) }
            TextButton(onClick = { app.patient.remove(f.id) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.common_remove)) }
        }
    }
}

/** The manual editor for one fact, by kind (enum, number, date, yes/no, list). */
@Composable
fun FactEditor(app: InclusionApplication, id: String, current: ForgedFact?, onClose: () -> Unit) {
    val ctx = LocalContext.current
    val def = factDef(id) ?: return
    var text by remember { mutableStateOf((current?.value as? RawValue.Num)?.value?.let { ctx.formatNumber(it) } ?: (current?.value as? RawValue.Text)?.value ?: "") }
    var choice by remember { mutableStateOf((current?.value as? RawValue.Text)?.value ?: (current?.value as? RawValue.Bool)?.value?.toString()) }
    val picked = remember { mutableStateListOf<String>().also { it.addAll(current?.value?.members().orEmpty()) } }
    var complete by remember { mutableStateOf(current?.candidate?.complete == true) }
    var measured by remember { mutableStateOf(current?.candidate?.observedAt ?: "") }
    var error by remember { mutableStateOf<String?>(null) }
    val iso = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(t(R.string.facts_editTitle, "fact" to ctx.factLabel(id))) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ctx.key("factHelp_$id", "").takeIf { it.isNotEmpty() }?.let { Muted(it) }
                when (def.kind) {
                    FactKind.ENUM -> for (v in def.domain) Row(verticalAlignment = Alignment.CenterVertically) {
                        RadioButton(choice == v, { choice = v }); Text(ctx.key("values_$v", v))
                    }
                    FactKind.BOOLEAN -> for (v in listOf("true", "false")) Row(verticalAlignment = Alignment.CenterVertically) {
                        RadioButton(choice == v, { choice = v }); Text(t(if (v == "true") R.string.facts_yes else R.string.facts_no))
                    }
                    FactKind.SET -> {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            for (v in def.domain) FilterChip(v in picked, { if (v in picked) picked.remove(v) else picked.add(v) }, label = { Text(ctx.key("values_$v", v)) })
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(complete, { complete = it }); Text(t(R.string.facts_listComplete)) }
                        Muted(t(R.string.facts_listCompleteHint))
                    }
                    FactKind.INTEGER, FactKind.NUMBER -> OutlinedTextField(text, { text = it }, label = { Text(t(R.string.facts_value) + (def.unit?.let { " ($it)" } ?: "")) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                    FactKind.DATE -> OutlinedTextField(text, { text = it }, label = { Text(t(R.string.facts_date)) }, placeholder = { Text("YYYY-MM-DD") }, singleLine = true)
                }
                if (def.maxAgeMonths != null) OutlinedTextField(measured, { measured = it }, label = { Text(t(R.string.facts_measuredOn)) }, placeholder = { Text("YYYY-MM-DD") }, singleLine = true)
                error?.let { Banner(it, Tone.ERROR) }
            }
        },
        confirmButton = {
            Button(onClick = {
                val value: RawValue? = when (def.kind) {
                    FactKind.ENUM -> choice?.let(RawValue::Text)
                    FactKind.BOOLEAN -> choice?.let { RawValue.Bool(it == "true") }
                    FactKind.SET -> RawValue.Items(def.domain.filter { it in picked }.map(RawValue::Text))
                    FactKind.DATE -> text.trim().takeIf { iso.matches(it) }?.let(RawValue::Text)
                    FactKind.INTEGER, FactKind.NUMBER -> text.replace(',', '.').trim().toDoubleOrNull()
                        ?.takeIf { (def.minimum == null || it >= def.minimum!!) && (def.maximum == null || it <= def.maximum!!) && (def.kind == FactKind.NUMBER || it % 1.0 == 0.0) }
                        ?.let(RawValue::Num)
                }
                if (value == null) {
                    error = if (def.kind == FactKind.DATE) ctx.getString(R.string.facts_invalidDate)
                    else ctx.t(R.string.facts_invalidNumber, "min" to ctx.formatNumber(def.minimum ?: 0.0), "max" to ctx.formatNumber(def.maximum ?: 0.0))
                    return@Button
                }
                app.patient.setFactValue(id, FactInput(value, measured.trim().takeIf { iso.matches(it) }, complete && def.kind == FactKind.SET))
                onClose()
            }) { Text(t(R.string.common_save)) }
        },
        dismissButton = { TextButton(onClick = onClose) { Text(t(R.string.common_cancel)) } },
    )
}

@Composable
private fun TravelCard(app: InclusionApplication, view: PatientView) {
    var zip by remember { mutableStateOf(view.state.travel?.zip ?: "") }
    var radius by remember { mutableStateOf(view.state.travel?.radiusKm ?: 200) }
    var message by remember { mutableStateOf<Pair<String, Tone>?>(null) }
    val ctx = LocalContext.current
    SectionCard(t(R.string.travel_title)) {
        Muted(t(R.string.travel_body))
        OutlinedTextField(zip, { zip = it }, label = { Text(t(R.string.travel_zip)) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.fillMaxWidth())
        Text(t(R.string.travel_radius))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (km in listOf(50, 100, 200, 400, 800)) FilterChip(radius == km, { radius = km }, label = { Text(t(R.string.travel_radiusOption, "km" to km)) })
            FilterChip(radius == 5000, { radius = 5000 }, label = { Text(t(R.string.travel_anywhere)) })
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = {
                message = app.patient.setTravel(zip, radius)?.let { ctx.key("travel_errors_${it.name}") to Tone.ERROR } ?: (ctx.getString(R.string.travel_saved) to Tone.SUCCESS)
            }) { Text(t(R.string.travel_save)) }
            TextButton(onClick = { app.patient.clearTravel(); zip = "" }) { Text(t(R.string.travel_clear)) }
        }
        message?.let { (m, tone) -> Banner(m, tone) }
    }
}

@Composable
fun FactsScreen(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val ctx = LocalContext.current
    var editing by remember { mutableStateOf<String?>(null) }
    var showMissing by remember { mutableStateOf(false) }
    val facts = view.state.facts
    editing?.let { id -> FactEditor(app, id, facts[id]) { editing = null } }
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.facts_eyebrow), t(R.string.facts_title), t(R.string.facts_lede)) }
        if (facts.isEmpty()) {
            item { Banner(t(R.string.facts_empty)) }
            item { Button(onClick = { nav.navigate(Routes.RECORDS) }) { Text(t(R.string.facts_addRecords)) } }
        } else {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Button(onClick = { app.patient.confirmAllFacts() }, enabled = view.counts.toReview > 0, modifier = Modifier.fillMaxWidth().heightIn(min = Tap)) { Text(t(R.string.facts_confirmAll)) }
                    Muted(t(R.string.facts_confirmAllHint))
                }
            }
            for ((area, ids) in factAreas()) {
                val present = ids.mapNotNull { facts[it] }
                if (present.isEmpty()) continue
                item { Text(ctx.key("areas_$area"), style = MaterialTheme.typography.titleLarge) }
                for (f in present) item(key = f.id) { FactCard(app, f) { editing = f.id } }
            }
            item { TextButton(onClick = { nav.navigate(Routes.TIMELINE) }) { Text(t(R.string.facts_timelineLink)) } }
        }
        item { TravelCard(app, view) }
        val missing = factAreas().flatMap { it.second }.filter { it !in facts }
        item {
            SectionCard(t(R.string.facts_missingTitle)) {
                Muted(t(R.string.facts_missingBody))
                TextButton(onClick = { showMissing = !showMissing }) { Text(if (showMissing) t(R.string.facts_hideMissing) else t(R.string.facts_showMissing, "count" to missing.size)) }
                if (showMissing) for (id in missing) Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(ctx.factLabel(id), Modifier.weight(1f))
                    TextButton(onClick = { editing = id }) { Text(t(R.string.facts_add)) }
                }
            }
        }
    }
}

@Composable
fun TimelineScreen(app: InclusionApplication, view: PatientView) {
    val ctx = LocalContext.current
    var timeline by remember(view.timeline) { mutableStateOf(view.timeline) }
    var saved by remember { mutableStateOf(false) }
    Screen {
        item { PageHeader(t(R.string.timeline_eyebrow), t(R.string.timeline_title), t(R.string.timeline_lede)) }
        val tl = timeline
        if (tl == null || tl.regimens.isEmpty()) { item { Banner(t(R.string.timeline_empty)) }; return@Screen }
        var line = 0
        tl.regimens.forEachIndexed { i, r ->
            if (r.setting == Setting.METASTATIC) line++
            val lineNo = line
            item {
                val title = when (r.setting) {
                    Setting.METASTATIC -> t(R.string.timeline_line, "n" to lineNo)
                    Setting.EARLY -> t(R.string.timeline_early)
                    Setting.UNCERTAIN -> t(R.string.timeline_uncertain)
                }
                SectionCard(title) {
                    Muted(t(R.string.timeline_range, "start" to ctx.formatDate(r.start), "end" to (r.end?.let(ctx::formatDate) ?: t(R.string.timeline_ongoing))))
                    r.courses.forEachIndexed { ci, c ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("• ${c.label}", Modifier.weight(1f))
                            if (r.courses.size > 1) TextButton(onClick = { timeline = splitCourse(tl, i, ci) }) { Text(t(R.string.timeline_split)) }
                        }
                    }
                    if (r.uncertain) Banner(t(R.string.timeline_overlap), Tone.WARNING)
                    Text(t(R.string.timeline_setting))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for ((s, label) in listOf(Setting.METASTATIC to R.string.timeline_settingMetastatic, Setting.EARLY to R.string.timeline_settingEarly, Setting.UNCERTAIN to R.string.timeline_settingUncertain)) {
                            FilterChip(r.setting == s, { timeline = setSetting(tl, i, s) }, label = { Text(t(label)) })
                        }
                    }
                    if (i < tl.regimens.size - 1) TextButton(onClick = { timeline = mergeWithNext(tl, i) }) { Text(t(R.string.timeline_merge)) }
                }
            }
        }
        item {
            Text(tl.metastaticLines?.let { t(R.string.timeline_count, "count" to it) } ?: t(R.string.timeline_countUnknown), style = MaterialTheme.typography.titleMedium)
        }
        item {
            Button(onClick = { app.patient.applyTimeline(tl); saved = true }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.timeline_confirm)) }
            if (saved) Banner(t(R.string.timeline_confirmed), Tone.SUCCESS)
        }
    }
}
