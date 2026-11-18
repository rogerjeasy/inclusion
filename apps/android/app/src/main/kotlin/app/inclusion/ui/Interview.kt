// Guided Fact Interview (REC-12): one question at a time, for people without electronic records.
// The person picks an answer (the same form as Your facts) or types it in their own words, which
// the on-device model reads; nothing is saved until they confirm. Skipped questions stay unknown,
// so they show up in One Fact Away and the questions for the care team.
package app.inclusion.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.Feature
import app.inclusion.application.InterviewOutcome
import app.inclusion.application.ModelAvailability
import app.inclusion.application.PatientView
import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.factDef
import app.inclusion.records.FactStatus
import app.inclusion.records.MAX_ANSWER_CHARS
import app.inclusion.records.acceptsFreeText
import app.inclusion.records.interviewPlan
import kotlinx.coroutines.launch

@Composable
fun InterviewScreen(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val facts = view.state.facts
    val plan = remember(facts) { interviewPlan(facts) }
    // Questions already answered when the interview opened are skipped; going back reaches them.
    val startKnown = remember(view.activeProfile?.id) { plan.filter { it.known }.map { it.id }.toSet() }
    val visited = remember(view.activeProfile?.id) { mutableStateListOf<String>() }
    var answered by remember(view.activeProfile?.id) { mutableIntStateOf(0) }
    val asked = plan.filter { it.id !in startKnown }
    val current = asked.firstOrNull { it.id !in visited }
    fun next(id: String) { visited.remove(id); visited.add(id) }
    fun save(id: String, input: FactInput, quote: String? = null) {
        app.patient.answerInterview(id, input, quote)
        answered++
        next(id)
    }
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.interview_eyebrow), t(R.string.interview_title), t(R.string.interview_lede)) }
        if (current == null) {
            item {
                SectionCard(t(R.string.interview_doneTitle)) {
                    Chip(t(R.string.interview_answered, "count" to answered), Icons.Filled.CheckCircle)
                    Text(t(R.string.interview_doneBody))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { nav.navigate(Routes.FACTS) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_toFacts)) }
                        OutlinedButton(onClick = { nav.navigate(Routes.RESULTS) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_toResults)) }
                        if (visited.isNotEmpty()) TextButton(onClick = { visited.clear() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_restart)) }
                    }
                }
            }
            return@Screen
        }
        val id = current.id
        val existing = facts[id]
        val position = asked.indexOfFirst { it.id == id } + 1
        item(key = "q-$id") {
            val ctx = LocalContext.current
            SectionCard {
                Text(t(R.string.interview_progress, "n" to position, "total" to asked.size), style = MaterialTheme.typography.labelMedium, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                LinearProgressIndicator(progress = { (position - 1).toFloat() / asked.size.coerceAtLeast(1) }, modifier = Modifier.fillMaxWidth())
                Text(ctx.key("interview_q_$id", ctx.factLabel(id)), style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
                ctx.key("interview_help_$id", "").takeIf { it.isNotEmpty() }?.let { Muted(it) }
                if (existing?.status == FactStatus.CONFIRMED) Row(verticalAlignment = Alignment.CenterVertically) {
                    Chip(t(R.string.interview_known, "value" to ctx.valueLabel(id, existing.value)), Icons.Filled.CheckCircle)
                    TextButton(onClick = { next(id) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_keep)) }
                }
                if (id == "ecog") EcogChoices((existing?.value as? RawValue.Num)?.value?.toInt(), onSave = { save(id, FactInput(RawValue.Num(it.toDouble()), view.today)) }, onSkip = { next(id) })
                else FactForm(id, existing, t(R.string.interview_save), t(R.string.interview_skip), onSave = { save(id, it) }, onCancel = { next(id) })
                if (acceptsFreeText(id)) OwnWords(app, view, id) { reading ->
                    save(id, FactInput(reading.value, if (factDef(id)?.maxAgeMonths != null) view.today else null), reading.quote)
                }
                if (visited.isNotEmpty()) TextButton(onClick = { visited.removeAt(visited.lastIndex) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_back)) }
            }
        }
    }
}

@Composable
private fun EcogChoices(initial: Int?, onSave: (Int) -> Unit, onSkip: () -> Unit) {
    var value by remember { mutableStateOf(initial) }
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for (n in 0..4) Row(
            Modifier.fillMaxWidth().heightIn(min = Tap).selectable(selected = value == n, role = Role.RadioButton) { value = n },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            RadioButton(value == n, null)
            Text(key("interview_ecog$n"))
        }
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(onClick = { value?.let(onSave) }, enabled = value != null, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_save)) }
        TextButton(onClick = onSkip, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_skip)) }
    }
}

/** The person's own words, read by the device-only model; they confirm before anything is saved. */
@Composable
private fun OwnWords(app: InclusionApplication, view: PatientView, id: String, onConfirm: (app.inclusion.records.InterviewReading) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by remember(id) { mutableStateOf("") }
    var busy by remember(id) { mutableStateOf(false) }
    var outcome by remember(id) { mutableStateOf<InterviewOutcome?>(null) }
    when {
        !view.config.on(Feature.INTERVIEW_MODEL) -> { Muted(t(R.string.android_off)); return }
        view.modelAvailability != ModelAvailability.AVAILABLE -> { Muted(t(R.string.interview_noModel)); return }
    }
    OutlinedTextField(text, { text = it.take(MAX_ANSWER_CHARS) }, Modifier.fillMaxWidth(), label = { Text(t(R.string.interview_ownWords)) }, minLines = 2)
    Muted(t(R.string.interview_ownWordsHint) + if (view.isDemo) " " + t(R.string.interview_demoHint) else "")
    OutlinedButton(onClick = {
        busy = true
        outcome = null
        scope.launch { outcome = app.patient.readInterviewAnswer(id, text); busy = false }
    }, enabled = !busy && text.isNotBlank(), modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_read)) }
    Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        when (val o = outcome) {
            is InterviewOutcome.Understood -> {
                Text(t(R.string.interview_understood, "value" to ctx.valueLabel(id, o.reading.value)), style = MaterialTheme.typography.titleSmall)
                Muted(t(R.string.interview_basedOn, "quote" to o.reading.quote))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { onConfirm(o.reading) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_confirm)) }
                    TextButton(onClick = { outcome = null }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.interview_notRight)) }
                }
            }
            InterviewOutcome.NotUnderstood -> Banner(t(R.string.interview_notUnderstood))
            InterviewOutcome.Unavailable -> Banner(t(R.string.interview_noModel))
            InterviewOutcome.TurnedOff -> TurnedOff()
            null -> Unit
        }
    }
}
