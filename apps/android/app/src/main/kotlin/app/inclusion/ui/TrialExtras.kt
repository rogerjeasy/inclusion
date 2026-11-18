// Trial-page and results additions: Amendment Watch's before/after view (TRI-06, C2), trial
// families (TRI-08, C3), the criterion explainer (TRI-05), Trial Q&A on the device (TRI-10) and
// the screening's pause messages (PLT-02).
package app.inclusion.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.History
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.Feature
import app.inclusion.application.ModelAvailability
import app.inclusion.application.PatientView
import app.inclusion.application.PauseReason
import app.inclusion.application.QA_MAX_QUESTION
import app.inclusion.application.QaResult
import app.inclusion.application.amendedTrials
import app.inclusion.application.explainCriterion
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.CriterionKind
import app.inclusion.domain.engine.CriterionResult
import app.inclusion.domain.engine.ProgramDiff
import app.inclusion.domain.engine.TrialFamily
import kotlinx.coroutines.launch

@Composable
fun pausedText(reason: PauseReason): String = t(
    when (reason) {
        PauseReason.BUSY -> R.string.android_screening_pausedBusy
        PauseReason.QUOTA -> R.string.android_screening_pausedQuota
        PauseReason.BATTERY -> R.string.android_screening_pausedBattery
        PauseReason.BACKGROUND -> R.string.android_screening_pausedBackground
    },
)

/** Saved or possible studies that changed their criteria in the latest list. */
fun amendedTrials(view: PatientView): List<String> =
    amendedTrials(view.state, view.programsById, view.insights?.results?.trials?.associate { it.nctId to it.group }.orEmpty())

/** TRI-06: "changed its criteria on {date}", each change before and after, and your result. */
@Composable
fun AmendmentCard(view: PatientView, p: CriteriaProgram, d: ProgramDiff) {
    val ctx = LocalContext.current
    val now = view.insights?.results?.trials?.firstOrNull { it.nctId == p.nctId }?.group
    val before = view.state.previousGroups?.get(p.nctId)
    SectionCard(t(R.string.android_watch_changesTitle)) {
        Chip(d.changedOn?.let { t(R.string.android_watch_changedOn, "date" to ctx.formatDate(it)) } ?: t(R.string.android_watch_changedRecently), Icons.Filled.History)
        when {
            now == null -> Unit
            view.state.previousGroups == null -> Unit
            before == null -> Muted(t(R.string.android_watch_groupNew))
            before != now -> Text(t(R.string.android_watch_groupChanged, "from" to ctx.key("groups_${before.name}"), "to" to ctx.key("groups_${now.name}")), fontWeight = FontWeight.SemiBold)
            else -> Muted(t(R.string.android_watch_groupSame, "group" to ctx.key("groups_${now.name}")))
        }
        for (c in d.changes.take(20)) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            HorizontalDivider()
            Text(ctx.key("android_watch_${c.kind.name}"), fontWeight = FontWeight.SemiBold)
            c.before?.let {
                Text(t(R.string.android_watch_before), style = MaterialTheme.typography.labelMedium)
                Text("“$it”", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodySmall)
            }
            c.after?.let {
                Text(t(R.string.android_watch_after), style = MaterialTheme.typography.labelMedium)
                Text("“$it”", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodySmall)
            }
        }
        d.sitesChanged?.takeIf { it > 0 }?.let { Muted(t(R.string.android_watch_sitesChanged, "count" to it)) }
        Banner(t(R.string.common_onlyTeam))
    }
}

/** TRI-08: near-duplicate studies read as one family with its options, expandable. */
@Composable
fun <T> FamilyCard(family: TrialFamily, members: List<T>, row: @Composable (T) -> Unit) {
    var open by rememberSaveable(family.id) { mutableStateOf(false) }
    SectionCard {
        Chip(t(R.string.android_family_row, "label" to (family.label ?: t(R.string.android_family_unlabeled)), "n" to members.size), Icons.Filled.Groups)
        TextButton(onClick = { open = !open }, modifier = Modifier.heightIn(min = Tap)) {
            Text(if (open) t(R.string.android_family_hide) else t(R.string.android_family_show, "n" to members.size))
        }
        if (open) Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { for (m in members) row(m) }
    }
}

/** TRI-05: what the rule does, and why your verdict is what it is, in plain words. */
@Composable
fun CriterionExplainer(c: CriterionResult) {
    val ctx = LocalContext.current
    val e = explainCriterion(c)
    Column(Modifier.padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(t(R.string.android_explain_title), fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodySmall)
        Text(t(if (e.kind == CriterionKind.INCLUSION) R.string.android_explain_inclusion else R.string.android_explain_exclusion), style = MaterialTheme.typography.bodyMedium)
        Text(ctx.key("android_explain_${e.outcome.name}"), style = MaterialTheme.typography.bodyMedium)
        if (e.facts.isNotEmpty()) Muted(t(R.string.android_explain_checks, "facts" to e.facts.joinToString(", ") { ctx.factLabel(it) }))
    }
}

/** TRI-10: one question about this study's public listing, answered on the device with cited sentences. */
@Composable
fun TrialQaCard(app: InclusionApplication, view: PatientView, nctId: String) {
    val scope = rememberCoroutineScope()
    var q by rememberSaveable(nctId) { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var answer by remember(nctId) { mutableStateOf<QaResult?>(null) }
    fun ask(text: String) {
        q = text
        busy = true
        scope.launch { answer = app.patient.askTrial(nctId, text); busy = false }
    }
    SectionCard(t(R.string.qa_title)) {
        Muted(t(R.string.qa_lede))
        when {
            !view.config.on(Feature.TRIAL_QA) -> { TurnedOff(); return@SectionCard }
            view.modelAvailability != ModelAvailability.AVAILABLE -> { Banner(t(R.string.android_qa_unavailable)); return@SectionCard }
        }
        OutlinedTextField(q, { q = it.take(QA_MAX_QUESTION) }, Modifier.fillMaxWidth(), label = { Text(t(R.string.qa_label)) }, placeholder = { Text(t(R.string.qa_hint)) })
        Muted(t(R.string.qa_examples))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (k in listOf(R.string.qa_exampleVisits, R.string.qa_examplePlacebo, R.string.qa_exampleBiopsy)) {
                val text = t(k)
                SuggestionChip(onClick = { ask(text) }, label = { Text(text) }, modifier = Modifier.heightIn(min = Tap))
            }
        }
        Button(onClick = { ask(q) }, enabled = !busy && q.trim().length >= 3, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.qa_ask)) }
        Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            when (val a = answer) {
                is QaResult.Answer -> {
                    Text(t(R.string.qa_answerLabel), style = MaterialTheme.typography.labelMedium)
                    Text(a.answer, style = MaterialTheme.typography.bodyLarge)
                    Text(t(R.string.qa_sources), fontWeight = FontWeight.SemiBold)
                    for (c in a.cites) Muted("${key("qa_kinds_${c.kind.name}")}: “${c.text}”")
                    Banner(t(R.string.qa_caution), Tone.WARNING)
                }
                QaResult.NotFound -> Banner(t(R.string.qa_notFound))
                QaResult.Unavailable -> Banner(t(R.string.android_qa_unavailable))
                QaResult.Empty, null -> Unit
            }
        }
    }
}
