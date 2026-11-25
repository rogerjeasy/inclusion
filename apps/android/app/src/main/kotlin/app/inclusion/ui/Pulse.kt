// Daily Pulse (mirror apps/web/src/ui/pages/PulsePage.tsx): today's tap scale, temperature and own
// words (read on this device), the deterministic triage with the clinic's number first on RED,
// fact drift, two weeks of trends, the visit agenda, the weekly Symptom Story and the reminder.
package app.inclusion.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Error
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.CheckInDraft
import app.inclusion.application.DEFAULT_REMINDER_TIME
import app.inclusion.application.ModelAvailability
import app.inclusion.application.validTime
import app.inclusion.application.MAX_PULSE_TEXT
import app.inclusion.application.PulseView
import app.inclusion.application.ROSA_DEMO_TEXT
import app.inclusion.application.TextReading
import app.inclusion.domain.pulse.AgendaContribution
import app.inclusion.domain.pulse.CheckIn
import app.inclusion.domain.pulse.FEVER_C
import app.inclusion.domain.pulse.PulseItem
import app.inclusion.domain.pulse.SYMPTOMS
import app.inclusion.domain.pulse.SYMPTOM_ATTRIBUTES
import app.inclusion.domain.pulse.TriageLevel
import app.inclusion.domain.pulse.TriageResult
import app.inclusion.domain.pulse.celsiusToFahrenheit
import app.inclusion.domain.pulse.cleanTemperature
import app.inclusion.domain.pulse.cleanWeight
import app.inclusion.domain.pulse.fahrenheitToCelsius
import app.inclusion.domain.pulse.kgToPounds
import app.inclusion.domain.pulse.poundsToKg
import app.inclusion.domain.pulse.weightChange
import app.inclusion.domain.pulse.lastDays
import app.inclusion.domain.pulse.symptomSeries
import app.inclusion.domain.pulse.temperatureSeries
import kotlinx.coroutines.launch

private const val TREND_DAYS = 14

@Composable
private fun levelLabel(attribute: String, v: Int) = key("pulse_scale_$attribute$v", v.toString())

@Composable
fun PulseScreen(app: InclusionApplication) {
    val v by app.pulse.view.collectAsState()
    LaunchedEffect(v.ready, v.isDemo) { app.pulse.seedDemoIfNeeded(); app.pulse.refreshProgram() }
    var editing by remember { mutableStateOf(false) }
    var clinicOpen by remember { mutableStateOf(false) }
    Screen {
        if (v.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.pulse_eyebrow), t(R.string.pulse_title), t(R.string.pulse_lede)) }
        val result = v.result
        // The triage card carries this line itself once it shows.
        if (result == null || editing) item { Muted(t(R.string.pulse_notInstead)) }
        if (result != null && !editing) {
            item { TriageCard(v, result) }
            item { TextButton(onClick = { editing = true }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.pulse_form_edit)) } }
        }
        if (v.state.clinic == null || clinicOpen) item { ClinicCard(app, v) { clinicOpen = false } }
        if (editing || v.todayCheckIn == null) item {
            CheckInCard(app, v.todayCheckIn, v.isDemo) { editing = false }
        }
        for (p in v.drift) item {
            SectionCard(t(R.string.pulse_drift_title)) {
                Text(t(R.string.pulse_drift_body, "days" to p.days, "window" to p.window))
                Text(t(R.string.pulse_drift_question, "value" to p.value), fontWeight = FontWeight.SemiBold)
                Muted(t(if (p.value >= 3) R.string.pulse_drift_ecog3 else R.string.pulse_drift_ecog2))
                Muted(t(R.string.pulse_drift_careTeam))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { app.pulse.confirmDrift(p) }) { Text(t(R.string.pulse_drift_confirm)) }
                    TextButton(onClick = { app.pulse.dismissDrift(p) }) { Text(t(R.string.pulse_drift_dismiss)) }
                }
            }
        }
        if (v.agenda.isNotEmpty()) item {
            SectionCard(t(R.string.pulse_agenda_title)) {
                Muted(t(R.string.pulse_agenda_lede))
                for (a in v.agenda) Text("• " + agendaText(a))
            }
        }
        item { Trends(v) }
        item { StoryCard(v) }
        v.state.clinic?.takeIf { !clinicOpen }?.let { c ->
            item {
                SectionCard(t(R.string.pulse_clinic_title)) {
                    Text(t(R.string.pulse_clinic_current, "name" to (c.name ?: t(R.string.pulse_result_clinicFallback)), "phone" to c.afterHours))
                    TextButton(onClick = { clinicOpen = true }) { Text(t(R.string.pulse_clinic_edit)) }
                }
            }
        }
        item { ReminderCard(app, v) }
    }
}

@Composable
fun agendaText(a: AgendaContribution): String {
    val ctx = LocalContext.current
    val template = ctx.key(a.messageKey.replace('.', '_'), a.messageKey)
    return fill(template, a.params.map { (k, x) ->
        k to when {
            k == "date" && x is String -> ctx.formatDate(x)
            x is Number -> ctx.formatNumber(x.toDouble())
            else -> x
        }
    }.toTypedArray())
}

@Composable
private fun TriageCard(v: PulseView, result: TriageResult) {
    val ctx = LocalContext.current
    val clinic = v.state.clinic
    val name = clinic?.name ?: t(R.string.pulse_result_clinicFallback)
    val phone = if (result.level == TriageLevel.RED) clinic?.afterHours else clinic?.daytime ?: clinic?.afterHours
    val sources = v.program.sources.associateBy { it.id }
    SectionCard {
        if (result.level != TriageLevel.GREEN) {
            if (phone != null) {
                Button(
                    onClick = { ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + phone.filter { it.isDigit() || it == '+' }))) },
                    modifier = Modifier.fillMaxWidth().heightIn(min = Tap),
                    colors = if (result.level == TriageLevel.RED) ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = MaterialTheme.colorScheme.onError) else ButtonDefaults.buttonColors(),
                ) {
                    Icon(Icons.Filled.Call, null)
                    Text(modifier = Modifier.padding(start = 8.dp), text = t(if (result.level == TriageLevel.RED) R.string.pulse_result_callAfterHours else R.string.pulse_result_callDaytime, "name" to name, "phone" to phone))
                }
            } else Muted(t(R.string.pulse_result_noClinic))
        }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Assertive }) {
            Icon(if (result.level == TriageLevel.GREEN) Icons.Filled.CheckCircle else Icons.Filled.Error, null, tint = if (result.level == TriageLevel.RED) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            Text(
                t(when (result.level) { TriageLevel.RED -> R.string.pulse_result_redTitle; TriageLevel.AMBER -> R.string.pulse_result_amberTitle; TriageLevel.GREEN -> R.string.pulse_result_greenTitle }),
                style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 8.dp).semantics { heading() },
            )
        }
        if (result.level == TriageLevel.GREEN) Text(t(R.string.pulse_result_greenBody))
        for (f in result.fired) {
            Text(key("pulse_rule_${f.message}", f.message))
            for (c in f.cites) Muted(t(R.string.pulse_result_source, "publisher" to (sources[c.source]?.publisher ?: ""), "span" to c.span))
        }
        if (result.level == TriageLevel.RED) Muted(t(R.string.pulse_result_emergency))
        if (result.tips.isNotEmpty()) {
            Text(t(R.string.pulse_result_tipsTitle), fontWeight = FontWeight.SemiBold, modifier = Modifier.semantics { heading() })
            for (tip in result.tips) {
                Text(key("pulse_tip_${tip.message}", tip.message))
                for (c in tip.cites) Muted(t(R.string.pulse_result_source, "publisher" to (sources[c.source]?.publisher ?: ""), "span" to c.span))
            }
        }
        v.activityDays?.let { Muted(t(R.string.pulse_result_activity, "days" to it)) }
        Muted(t(R.string.pulse_notInstead))
        Muted(t(R.string.pulse_result_rulesVersion, "revision" to result.revision))
    }
}

@Composable
private fun ScaleRow(symptom: String, attribute: String, value: Int, onChange: (Int) -> Unit) {
    val name = key("pulse_symptoms_$symptom", symptom)
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Muted(key("pulse_attributes_$attribute", attribute))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (n in 0..4) {
                val label = levelLabel(attribute, n)
                FilterChip(
                    selected = value == n,
                    onClick = { onChange(n) },
                    label = { Text(label) },
                    modifier = Modifier.heightIn(min = Tap).semantics { contentDescription = "$name: $label" },
                )
            }
        }
    }
}

@Composable
private fun CheckInCard(app: InclusionApplication, initial: CheckIn?, isDemo: Boolean, onSaved: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val english = ctx.resources.configuration.locales[0].language == "en"
    val ratings = remember { mutableStateMapOf<String, Int>().apply { initial?.ratings?.forEach { (s, r) -> r.forEach { (a, n) -> put("$s:$a", n) } } } }
    var fahrenheit by remember { mutableStateOf(english) }
    var temp by remember { mutableStateOf(initial?.temperatureC?.let { if (english) celsiusToFahrenheit(it) else it }?.toString() ?: "") }
    var note by remember { mutableStateOf(initial?.note ?: "") }
    var items by remember { mutableStateOf(initial?.items ?: emptyList()) }
    var reading by remember { mutableStateOf<TextReading?>(null) }
    var nothing by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var tempError by remember { mutableStateOf(false) }
    var pounds by remember { mutableStateOf(english) }
    var weight by remember { mutableStateOf(initial?.weightKg?.let { if (english) kgToPounds(it) else it }?.toString() ?: "") }
    var weightError by remember { mutableStateOf(false) }
    val modelReady = app.patient.view.collectAsState().value.modelAvailability == ModelAvailability.AVAILABLE

    SectionCard(t(R.string.pulse_form_title)) {
        Muted(t(R.string.pulse_form_lede))
        for (s in SYMPTOMS) {
            val attrs = SYMPTOM_ATTRIBUTES.getValue(s)
            val open = attrs.any { (ratings["$s:$it"] ?: 0) > 0 }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(key("pulse_symptoms_$s", s), fontWeight = FontWeight.SemiBold)
                for ((i, a) in attrs.withIndex()) if (i == 0 || open) ScaleRow(s, a, ratings["$s:$a"] ?: 0) { ratings["$s:$a"] = it }
            }
        }
        Text(t(R.string.pulse_form_temperature), fontWeight = FontWeight.SemiBold)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.Center) {
            OutlinedTextField(temp, { temp = it }, label = { Text(t(R.string.pulse_form_temperature)) }, singleLine = true, isError = tempError, modifier = Modifier.heightIn(min = Tap))
            FilterChip(selected = !fahrenheit, onClick = { fahrenheit = false }, label = { Text(t(R.string.pulse_form_unitC)) }, modifier = Modifier.heightIn(min = Tap))
            FilterChip(selected = fahrenheit, onClick = { fahrenheit = true }, label = { Text(t(R.string.pulse_form_unitF)) }, modifier = Modifier.heightIn(min = Tap))
        }
        Muted(t(R.string.pulse_form_temperatureHint))
        if (tempError) Banner(t(R.string.pulse_form_temperatureInvalid), Tone.ERROR)
        Text(t(R.string.pulse_form_weight), fontWeight = FontWeight.SemiBold)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.Center) {
            OutlinedTextField(weight, { weight = it }, label = { Text(t(R.string.pulse_form_weight)) }, singleLine = true, isError = weightError, modifier = Modifier.heightIn(min = Tap))
            FilterChip(selected = !pounds, onClick = { pounds = false }, label = { Text(t(R.string.pulse_form_unitKg)) }, modifier = Modifier.heightIn(min = Tap))
            FilterChip(selected = pounds, onClick = { pounds = true }, label = { Text(t(R.string.pulse_form_unitLb)) }, modifier = Modifier.heightIn(min = Tap))
        }
        Muted(t(R.string.pulse_form_weightHint))
        if (weightError) Banner(t(R.string.pulse_form_weightInvalid), Tone.ERROR)
        OutlinedTextField(note, { note = it.take(MAX_PULSE_TEXT) }, label = { Text(t(R.string.pulse_form_ownWords)) }, minLines = 2, modifier = Modifier.fillMaxWidth())
        Muted(t(R.string.pulse_form_ownWordsHint))
        if (!modelReady) Muted(t(R.string.pulse_form_noModel))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(enabled = note.isNotBlank() && !busy, onClick = {
                busy = true; nothing = false
                scope.launch { reading = app.pulse.readText(note); nothing = reading == null; busy = false }
            }) { Text(t(R.string.pulse_form_read)) }
            if (isDemo) TextButton(onClick = { note = ROSA_DEMO_TEXT }) { Text(t(R.string.pulse_form_demoWords)) }
        }
        if (nothing) Banner(t(R.string.pulse_reading_nothing))
        reading?.let { r ->
            ReadingBox(r, onUse = { kept, c ->
                items = items.filter { x -> kept.none { it.symptom == x.symptom && it.attribute == x.attribute } } + kept
                for (i in kept) ratings["${i.symptom}:${i.attribute}"] = maxOf(ratings["${i.symptom}:${i.attribute}"] ?: 0, i.value)
                if (c != null) { fahrenheit = false; temp = c.toString() }
                reading = null
            }, onDiscard = { reading = null })
        }
        Button(onClick = {
            val raw = temp.trim().replace(',', '.')
            val c = if (raw.isEmpty()) null else raw.toDoubleOrNull()?.let { cleanTemperature(if (fahrenheit) fahrenheitToCelsius(it) else it) }
            val rawWeight = weight.trim().replace(',', '.')
            val kg = if (rawWeight.isEmpty()) null else rawWeight.toDoubleOrNull()?.let { cleanWeight(if (pounds) poundsToKg(it) else it) }
            tempError = raw.isNotEmpty() && c == null
            weightError = rawWeight.isNotEmpty() && kg == null
            if (tempError || weightError) return@Button
            val map = HashMap<String, MutableMap<String, Int>>()
            for ((k, n) in ratings) if (n > 0) { val (s, a) = k.split(":"); map.getOrPut(s) { HashMap() }[a] = n }
            app.pulse.save(CheckInDraft(map, c, note, items, kg))
            onSaved()
        }, modifier = Modifier.fillMaxWidth().heightIn(min = Tap)) { Text(t(R.string.pulse_form_save)) }
    }
}

@Composable
private fun ReadingBox(r: TextReading, onUse: (List<PulseItem>, Double?) -> Unit, onDiscard: () -> Unit) {
    val ctx = LocalContext.current
    val keep = remember(r) { mutableStateMapOf<Int, Boolean>().apply { r.items.indices.forEach { put(it, true) } } }
    var keepTemp by remember(r) { mutableStateOf(r.temperature != null) }
    Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(t(R.string.pulse_reading_title), fontWeight = FontWeight.SemiBold)
        Muted(t(R.string.pulse_reading_lede))
        for ((i, item) in r.items.withIndex()) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.selectable(keep[i] == true, role = Role.Checkbox) { keep[i] = keep[i] != true }.heightIn(min = Tap)) {
                Checkbox(keep[i] == true, null)
                Column {
                    Text(t(R.string.pulse_reading_item, "symptom" to key("pulse_symptoms_${item.symptom}", item.symptom), "level" to levelLabel(item.attribute, item.value)))
                    Muted(t(R.string.pulse_reading_from, "quote" to item.quote))
                }
            }
        }
        r.temperature?.let { temp ->
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.selectable(keepTemp, role = Role.Checkbox) { keepTemp = !keepTemp }.heightIn(min = Tap)) {
                Checkbox(keepTemp, null)
                Column {
                    Text(t(R.string.pulse_reading_temperature, "value" to "${ctx.formatNumber(temp.celsius)} °C"))
                    Muted(t(R.string.pulse_reading_from, "quote" to temp.quote))
                }
            }
        }
        if (r.rejected > 0) Muted(t(R.string.pulse_reading_dropped, "count" to r.rejected))
        Muted(t(if (r.model) R.string.pulse_reading_onDevice else R.string.pulse_reading_ruleOnly))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { onUse(r.items.filterIndexed { i, _ -> keep[i] == true }, if (keepTemp) r.temperature?.celsius else null) }) { Text(t(R.string.pulse_reading_use)) }
            TextButton(onClick = onDiscard) { Text(t(R.string.pulse_reading_discard)) }
        }
    }
}

@Composable
private fun ClinicCard(app: InclusionApplication, v: PulseView, onDone: () -> Unit) {
    var name by remember { mutableStateOf(v.state.clinic?.name ?: "") }
    var after by remember { mutableStateOf(v.state.clinic?.afterHours ?: "") }
    var day by remember { mutableStateOf(v.state.clinic?.daytime ?: "") }
    var invalid by remember { mutableStateOf(false) }
    SectionCard(t(R.string.pulse_clinic_title)) {
        Muted(t(R.string.pulse_clinic_lede))
        OutlinedTextField(name, { name = it.take(80) }, label = { Text(t(R.string.pulse_clinic_name)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(after, { after = it.take(32) }, label = { Text(t(R.string.pulse_clinic_afterHours)) }, singleLine = true, isError = invalid, supportingText = { Text(t(if (invalid) R.string.pulse_clinic_invalid else R.string.pulse_clinic_afterHoursHint)) }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(day, { day = it.take(32) }, label = { Text(t(R.string.pulse_clinic_daytime)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
        Button(onClick = { invalid = !app.pulse.setClinic(name, after, day); if (!invalid) onDone() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.pulse_clinic_save)) }
    }
}

/** One bar per day; a gap is a day without a check-in. The text summary carries the values. */
@Composable
private fun Bars(label: String, values: List<Double?>, max: Double, high: (Double) -> Boolean, describe: (Double) -> String, days: List<String>) {
    val ctx = LocalContext.current
    val summary = values.withIndex().joinToString("; ") { (i, x) ->
        if (x == null) ctx.t(R.string.pulse_trends_noEntry, "date" to ctx.formatDate(days[i])) else ctx.t(R.string.pulse_trends_dayValue, "date" to ctx.formatDate(days[i]), "value" to describe(x))
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.semantics(mergeDescendants = true) { contentDescription = "$label. $summary" }) {
        Text(label, fontWeight = FontWeight.SemiBold)
        Row(Modifier.fillMaxWidth().height(64.dp), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.Bottom) {
            for (x in values) {
                val fraction = if (x == null) 0.03f else (x / max).coerceIn(0.03, 1.0).toFloat()
                Box(
                    Modifier.weight(1f).fillMaxHeight(fraction).background(
                        when {
                            x == null -> MaterialTheme.colorScheme.surfaceVariant
                            high(x) -> MaterialTheme.colorScheme.error
                            else -> MaterialTheme.colorScheme.primary
                        },
                    ),
                )
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { Muted(ctx.formatDate(days.first())); Muted(ctx.formatDate(days.last())) }
    }
}

@Composable
private fun Trends(v: PulseView) {
    val ctx = LocalContext.current
    val days = lastDays(v.today, TREND_DAYS)
    SectionCard(t(R.string.pulse_trends_title)) {
        if (v.state.checkins.isEmpty()) { Muted(t(R.string.pulse_trends_none)); return@SectionCard }
        Muted(t(R.string.pulse_trends_lede))
        weightChange(v.state.checkins, v.today)?.let { w ->
            // Shown in the unit the check-in offers first (pounds in English, else kilograms).
            val english = ctx.resources.configuration.locales[0].language == "en"
            val mass = { kg: Double -> if (english) "${ctx.formatNumber(kgToPounds(kg))} lb" else "${ctx.formatNumber(kg)} kg" }
            Text(t(R.string.pulse_trends_weight, "from" to mass(w.fromKg), "fromDate" to ctx.formatDate(w.fromDate), "to" to mass(w.toKg), "toDate" to ctx.formatDate(w.toDate)))
        }
        val temps = temperatureSeries(v.state.checkins, v.today, TREND_DAYS)
        if (temps.any { it != null }) {
            Bars(t(R.string.pulse_trends_temperature), temps.map { it?.let { c -> (c - 35.0).coerceAtLeast(0.0) } }, 5.0, { it + 35.0 >= FEVER_C }, { "${ctx.formatNumber(it + 35.0)} °C" }, days)
            Muted(t(R.string.pulse_trends_feverLine))
        }
        for (s in SYMPTOMS) {
            val series = symptomSeries(v.state.checkins, s, v.today, TREND_DAYS)
            if (series.none { (it ?: 0) > 0 }) continue
            Bars(key("pulse_symptoms_$s", s), series.map { it?.toDouble() }, 4.0, { it >= 3 }, { ctx.key("pulse_scale_severity${it.toInt()}", it.toInt().toString()) }, days)
        }
    }
}

@Composable
private fun StoryCard(v: PulseView) {
    val ctx = LocalContext.current
    val story = v.story ?: return
    SectionCard(t(R.string.pulse_story_briefTitle)) {
        Muted(t(R.string.pulse_story_period, "from" to ctx.formatDate(story.from), "to" to ctx.formatDate(story.to)))
        if (story.logged == 0) { Text(t(R.string.pulse_story_empty)); return@SectionCard }
        Text(t(R.string.pulse_story_logged, "count" to story.logged))
        Text(t(R.string.pulse_story_redDays, "count" to story.red))
        Text(t(R.string.pulse_story_amberDays, "count" to story.amber))
        Text(story.temperature.max?.let { t(R.string.pulse_story_temperatureMax, "value" to "${ctx.formatNumber(it)} °C") } ?: t(R.string.pulse_story_temperatureNone))
        Text(t(R.string.pulse_story_feverDays, "count" to story.temperature.feverDays))
        if (story.symptoms.isEmpty()) Text(t(R.string.pulse_story_noSymptoms))
        for (s in story.symptoms) Text("${key("pulse_symptoms_${s.symptom}", s.symptom)}: ${s.values.joinToString(" ") { it?.toString() ?: "·" }}  (${t(R.string.pulse_story_worst)} ${s.worst})")
        Muted(t(R.string.pulse_story_footer))
        PrintStoryButton(story, v.isDemo)
    }
}

@Composable
private fun ReminderCard(app: InclusionApplication, v: PulseView) {
    val r = v.state.reminder
    var time by remember { mutableStateOf(r?.time ?: DEFAULT_REMINDER_TIME) }
    SectionCard(t(R.string.pulse_reminder_title)) {
        Muted(t(R.string.pulse_reminder_lede))
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.selectable(r?.enabled == true, role = Role.Switch) { app.pulse.setReminder(r?.enabled != true, time) }.heightIn(min = Tap)) {
            Switch(r?.enabled == true, null)
            Text(t(R.string.pulse_reminder_enable), modifier = Modifier.padding(start = 8.dp))
        }
        OutlinedTextField(time, { time = it.take(5); if (validTime(time)) app.pulse.setReminder(r?.enabled == true, time) }, label = { Text(t(R.string.pulse_reminder_time)) }, singleLine = true)
    }
}
