// Results in three honest groups with the evidence behind each line, One Fact Away, the coming-up
// calendar and near misses; and the trial page with the Evidence Trail, burden, sites, Contact Kit
// (selective disclosure, opens the patient's own email app), private notes and problem reports.
package app.inclusion.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Checklist
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.Help
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import app.inclusion.application.AnswerLabel
import app.inclusion.application.FamilyRow
import app.inclusion.application.RouteRung
import app.inclusion.application.ScreeningStats
import app.inclusion.application.answerLabel
import app.inclusion.application.routeRows
import app.inclusion.application.InferenceSource
import app.inclusion.application.collapseFamilies
import app.inclusion.application.PatientView
import app.inclusion.application.ReportCategory
import app.inclusion.application.ScreeningEvent
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.CriterionKind
import app.inclusion.domain.engine.CriterionSource
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.Outcome
import app.inclusion.domain.engine.SiteStatus
import app.inclusion.domain.engine.TrialResult
import app.inclusion.records.FactStatus
import kotlinx.coroutines.launch

@Composable
private fun TrialRow(nav: NavHostController, r: TrialResult, p: CriteriaProgram?, saved: Boolean) {
    val ctx = LocalContext.current
    SectionCard(modifier = Modifier.clickable { nav.navigate(Routes.trial(r.nctId)) }) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            GroupChip(r.group)
            p?.phase?.firstOrNull()?.let { Chip(ctx.key("phases_${it.name}")) }
            if (saved) Chip(t(R.string.results_saved))
            if (r.notYetChecked) Chip(t(R.string.results_notChecked))
        }
        Text(p?.title ?: r.nctId, style = MaterialTheme.typography.titleMedium)
        Muted(r.nctId + " · " + (r.distanceKm?.let { t(R.string.common_km, "km" to ctx.formatNumber(it)) } ?: t(R.string.common_noLocation)))
        val open = r.openKey.size + r.openOther.size
        if (r.group == Group.NEEDS_CONVERSATION && open > 0) Muted(t(if (open == 1) R.string.results_openOne else R.string.results_openOther, "count" to open))
        if (r.group == Group.NOT_A_MATCH) {
            val spans = r.criteria.filter { it.id in r.reasons }.map { it.span }
            if (spans.isNotEmpty()) Muted("${t(R.string.results_reasons)}: " + spans.take(2).joinToString(" · ") { "“${it.take(140)}”" })
        }
    }
}

/** Hybrid routing, made visible: how many answers each rung of the ladder gave in this screening. */
@Composable
private fun RouteSummary(nav: NavHostController, stats: ScreeningStats, isDemo: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(t(R.string.results_routeTitle), style = MaterialTheme.typography.titleMedium)
        for (row in routeRows(stats, isDemo)) {
            val (label, icon) = when (row.rung) {
                RouteRung.RULES -> t(R.string.results_routeRules) to Icons.Filled.Checklist
                RouteRung.PREPARED -> t(R.string.results_routePrepared) to Icons.Filled.AutoAwesome
                RouteRung.DEVICE -> t(R.string.results_routeDevice) to Icons.Filled.PhoneAndroid
                RouteRung.FAMILY -> t(R.string.results_routeFamily) to Icons.Filled.People
                RouteRung.CLOUD -> t(R.string.results_routeCloud) to Icons.Filled.Cloud
                RouteRung.OPEN -> t(R.string.results_routeOpen) to Icons.Filled.Help
            }
            val tint = if (row.count == 0) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
                Icon(icon, contentDescription = null, tint = tint)
                Text(label, Modifier.weight(1f), color = tint)
                Text("${row.count}", fontWeight = FontWeight.SemiBold, color = tint)
            }
        }
        if (stats.retriedInCloud > 0) {
            Muted(t(if (stats.retriedInCloud == 1) R.string.results_routeRetriedOne else R.string.results_routeRetriedOther, "count" to stats.retriedInCloud))
        }
        TextButton(onClick = { nav.navigate(Routes.PRIVACY) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.results_routeLedger)) }
    }
}

/** Where one AI-checked rule's answer came from (rules, prepared in advance, a device, the cloud). */
@Composable
private fun AnsweredBy(view: PatientView, qhash: String) {
    when (val label = answerLabel(qhash, view.state.verdicts, view.state.verdictBy, view.state.preparedBy)) {
        null -> Unit
        AnswerLabel.Generic -> Muted(t(R.string.trial_softLabel))
        is AnswerLabel.From -> Muted(key("trial_answeredBy_${label.source.name}", t(R.string.trial_softLabel)).let { fill(it, arrayOf("model" to label.model)) })
    }
}

@Composable
fun ResultsScreen(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val ctx = LocalContext.current
    val ask = rememberNotificationAsk()
    var showNot by remember { mutableStateOf(false) }
    var whyOrder by remember { mutableStateOf(false) }
    val run = view.screening
    val insights = view.insights
    val results = insights?.results
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.results_eyebrow), t(R.string.results_title), t(R.string.results_lede)) }
        item { SectionLinks(Section.DOORS, view) { nav.navigate(it) } }
        item { Banner(t(R.string.common_onlyTeam)) }
        when {
            view.programs.isEmpty() -> item { Banner(if (view.trials.loading) t(R.string.trials_loading) else t(R.string.results_noTrials), Tone.WARNING) }
            view.counts.confirmed == 0 -> item { Banner(t(R.string.results_noFacts)) }
            else -> item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (run.running) {
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                        when (val e = run.event) {
                            is ScreeningEvent.Rules -> Muted(t(R.string.results_progressRules, "trials" to t(if (e.trials == 1) R.string.results_progressRulesTrialsOne else R.string.results_progressRulesTrialsOther, "count" to e.trials), "shortlisted" to t(if (e.shortlisted == 1) R.string.results_progressRulesShortlistedOne else R.string.results_progressRulesShortlistedOther, "count" to e.shortlisted)))
                            is ScreeningEvent.Preparing -> Muted(t(R.string.android_screening_preparing))
                            is ScreeningEvent.Retrying -> Muted(t(R.string.android_screening_retrying))
                            is ScreeningEvent.Judge -> Muted(t(if (e.source == InferenceSource.IN_CLOUD) R.string.results_progressJudgeCloud else R.string.results_progressJudge, "done" to e.done, "total" to e.total))
                            else -> Unit
                        }
                        OutlinedButton(onClick = { app.patient.cancelScreening() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.results_cancel)) }
                    } else if (run.paused != null) {
                        Banner(pausedText(run.paused!!), Tone.WARNING)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { app.patient.resumeScreening() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.android_screening_resume)) }
                            TextButton(onClick = { app.patient.cancelScreening() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.results_cancel)) }
                        }
                    } else {
                        Button(onClick = { ask.ask { app.patient.runScreening() } }, modifier = Modifier.heightIn(min = Tap)) {
                            Text(t(if (view.state.lastScreening == null) R.string.results_run else R.string.results_rerun))
                        }
                    }
                    run.stats?.let { s ->
                        val prepared = s.prepared ?: 0
                        Text(t(if (s.trials == 1) R.string.results_checkedTrialsOne else R.string.results_checkedTrialsOther, "count" to s.trials))
                        RouteSummary(nav, s, view.isDemo)
                        if (view.isDemo && prepared == 0) Banner(t(R.string.results_demoNoPack), Tone.WARNING)
                        if (s.rulesOnly) Banner(t(if (view.isDemo && prepared > 0) R.string.results_rulesOnlyPrepared else R.string.results_rulesOnly), Tone.WARNING)
                    }
                    view.state.lastScreening?.let { Muted(t(R.string.results_lastRun, "date" to ctx.formatDate(it.at))) }
                }
            }
        }
        if (results != null && insights != null) {
            if (results.excluded.isNotEmpty() && view.state.travel != null) item { Muted(t(if (results.excluded.size == 1) R.string.results_excludedOne else R.string.results_excludedOther, "count" to results.excluded.size)) }
            for (g in listOf(Group.POSSIBLE_MATCH, Group.NEEDS_CONVERSATION)) {
                val trials = results.trials.filter { it.group == g }
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("${key("groups_${g.name}")} (${trials.size})", style = MaterialTheme.typography.titleLarge)
                        Muted(key("groupHelp_${g.name}"))
                    }
                }
                if (g == Group.POSSIBLE_MATCH && trials.isEmpty()) item {
                    SectionCard(t(R.string.results_emptyTitle)) {
                        Muted(t(R.string.results_emptyBody))
                        for (k in listOf(R.string.results_emptyRadius, R.string.results_emptyFacts, R.string.results_emptyCalendar, R.string.results_emptyTeam)) Text("• ${t(k)}")
                    }
                }
                for (row in collapseFamilies(trials.take(60)) { view.programsById[it.nctId]?.family }) when (row) {
                    is FamilyRow.Single -> item(key = row.item.nctId) { TrialRow(nav, row.item, view.programsById[row.item.nctId], row.item.nctId in view.state.saved) }
                    is FamilyRow.Family -> item(key = "fam-" + g.name + row.family.id) {
                        FamilyCard(row.family, row.members) { r -> TrialRow(nav, r, view.programsById[r.nctId], r.nctId in view.state.saved) }
                    }
                }
            }
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { nav.navigate(Routes.SAVED) }) { Text(t(R.string.compare_open)) }
                    TextButton(onClick = { nav.navigate(Routes.BROWSE) }) { Text(t(R.string.browse_fromHome)) }
                }
            }
            item {
                TextButton(onClick = { whyOrder = !whyOrder }) { Text(t(R.string.results_whyOrder)) }
                if (whyOrder) Muted(t(R.string.results_whyOrderBody))
            }
            val impacts = insights.impacts
            item {
                SectionCard(t(R.string.impact_title)) {
                    Muted(t(R.string.impact_lede))
                    if (impacts.isEmpty()) Muted(t(R.string.impact_none))
                    for (i in impacts.take(5)) Text("• ${ctx.factLabel(i.fact)}: ${t(if (i.settles == 1) R.string.impact_settlesOne else R.string.impact_settlesOther, "count" to i.settles)}")
                }
            }
            item {
                SectionCard(t(R.string.calendar_title)) {
                    Muted(t(R.string.calendar_lede))
                    if (insights.calendar.isEmpty()) Muted(t(R.string.calendar_none))
                    for (c in insights.calendar.take(8)) Column {
                        TextButton(onClick = { nav.navigate(Routes.trial(c.nctId)) }, modifier = Modifier.heightIn(min = Tap)) {
                            Text("${c.nctId}: ${t(R.string.calendar_entry, "date" to ctx.formatDate(c.date))}")
                        }
                        val on = view.state.reminders.any { it.nctId == c.nctId && it.date == c.date }
                        if (c.date > view.today) Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.heightIn(min = Tap)) {
                            if (on) {
                                Chip(t(R.string.android_reminder_on, "date" to ctx.formatDate(c.date)), Icons.Filled.CheckCircle)
                                TextButton(onClick = { app.patient.toggleReminder(c.nctId, c.date) }) { Text(t(R.string.android_reminder_cancel)) }
                            } else OutlinedButton(onClick = { ask.ask { app.patient.toggleReminder(c.nctId, c.date) } }) { Text(t(R.string.android_reminder_set)) }
                        }
                    }
                }
            }
            if (insights.nearMisses.isNotEmpty()) item {
                SectionCard(t(R.string.results_nearMisses)) {
                    Muted(t(R.string.results_nearMissesBody))
                    for (m in insights.nearMisses.take(8)) TextButton(onClick = { nav.navigate(Routes.trial(m.nctId)) }) {
                        Text("${m.nctId}: " + t(if (m.reason.name == "RESCREENED") R.string.results_nearMissRescreened else R.string.results_nearMissTime))
                    }
                }
            }
            val not = results.trials.filter { it.group == Group.NOT_A_MATCH }
            if (not.isNotEmpty()) {
                item { TextButton(onClick = { showNot = !showNot }) { Text(if (showNot) t(R.string.results_hideNotMatch) else t(if (not.size == 1) R.string.results_showNotMatchOne else R.string.results_showNotMatchOther, "count" to not.size)) } }
                if (showNot) for (r in not.take(80)) item(key = "n" + r.nctId) { TrialRow(nav, r, view.programsById[r.nctId], r.nctId in view.state.saved) }
            }
        }
        item { Muted(t(R.string.common_notAdvice)) }
    }
}

@Composable
fun TrialScreen(app: InclusionApplication, nav: NavHostController, view: PatientView, id: String) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val p = view.programsById[id]
    val r = view.insights?.results?.trials?.firstOrNull { it.nctId == id }
    var openCriterion by remember { mutableStateOf<String?>(null) }
    var note by remember { mutableStateOf(view.state.trialNotes[id] ?: "") }
    val share = remember { mutableStateListOf<String>() }
    var reportCategory by remember { mutableStateOf(ReportCategory.RULE) }
    var reportText by remember { mutableStateOf("") }
    var reportMsg by remember { mutableStateOf<Pair<String, Tone>?>(null) }
    Screen {
        if (p == null) { item { Banner(t(R.string.trial_notFound), Tone.WARNING) }; return@Screen }
        if (view.isDemo) item { SyntheticBanner() }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { r?.let { GroupChip(it.group) }; p.phase.forEach { Chip(ctx.key("phases_${it.name}")) } }
                Text(p.title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
                Muted(p.nctId)
                Banner(t(R.string.common_onlyTeam))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { app.patient.toggleSaved(id) }) { Text(t(if (id in view.state.saved) R.string.results_unsave else R.string.results_save)) }
                    TextButton(onClick = { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://clinicaltrials.gov/study/$id"))) }) { Text(t(R.string.common_nctLink, "id" to id)) }
                    TextButton(onClick = { nav.navigate(Routes.GLOSSARY) }) { Text(t(R.string.glossary_nav)) }
                }
            }
        }
        p.diff?.let { d -> item { AmendmentCard(view, p, d) } }
        item {
            SectionCard(t(R.string.trial_summary)) {
                GlossaryText(app.glossary, p.plainSummary)
                p.phase.firstOrNull()?.let { Muted(ctx.key("phaseHelp_${it.name}")) }
            }
        }
        if (r != null) item {
            SectionCard(t(R.string.trial_checklist)) {
                Muted(t(R.string.trial_checklistLede))
                for (kind in listOf(CriterionKind.INCLUSION, CriterionKind.EXCLUSION)) {
                    Text(t(if (kind == CriterionKind.INCLUSION) R.string.trial_inclusion else R.string.trial_exclusion), fontWeight = FontWeight.SemiBold)
                    for (c in r.criteria.filter { it.kind == kind }) {
                        val (icon, label) = when (c.outcome) {
                            Outcome.PASS -> Icons.Filled.CheckCircle to t(R.string.trial_pass)
                            Outcome.FAIL -> Icons.Filled.Cancel to t(R.string.trial_fail)
                            Outcome.OPEN -> Icons.Filled.Help to t(R.string.trial_open)
                        }
                        Column(Modifier.fillMaxWidth().clickable { openCriterion = if (openCriterion == c.id) null else c.id }.heightIn(min = Tap)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Chip(label, icon)
                                Text(p.soft.firstOrNull { it.id == c.id }?.plainQuestion ?: c.span.take(160), Modifier.weight(1f))
                            }
                            if (openCriterion == c.id) {
                                CriterionExplainer(c)
                                Text(t(R.string.trial_rule), fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodySmall)
                                GlossaryText(app.glossary, "“${c.span}”", MaterialTheme.typography.bodySmall.copy(fontStyle = FontStyle.Italic))
                                if (c.source == CriterionSource.SOFT) p.soft.firstOrNull { it.id == c.id }?.let { AnsweredBy(view, it.qhash) }
                                Text(t(R.string.trial_factsUsed), fontWeight = FontWeight.SemiBold)
                                for (f in c.facts) {
                                    val fact = view.state.facts[f]?.takeIf { it.status == FactStatus.CONFIRMED }
                                    Muted("${ctx.factLabel(f)}: " + (fact?.let { ctx.valueLabel(f, it.value) + " · " + ctx.key("documents_${it.source.document.name}") + (it.source.quote?.let { q -> " “$q”" } ?: "") } ?: t(R.string.trial_noFact)))
                                }
                                for (u in c.unknownReasons) Muted(ctx.key("trial_unknownReasons_${u.name}"))
                            }
                        }
                    }
                }
            }
        }
        item { TrialQaCard(app, view, p.nctId) }
        item {
            SectionCard(t(R.string.trial_burden)) {
                if (p.burden.isEmpty()) Muted(t(R.string.trial_burdenNone)) else {
                    Muted(t(R.string.trial_burdenNote))
                    for (b in p.burden) Text("• ${ctx.key("burden_${b.item}")}: ${burdenValue(ctx, b.value)}")
                }
            }
        }
        item {
            SectionCard(t(R.string.trial_sitesNearest)) {
                val nearest = r?.nearestSite?.let { p.sites.getOrNull(it) }
                val sites = (listOfNotNull(nearest) + p.sites.filter { it.status == SiteStatus.RECRUITING && it != nearest }).take(5)
                for (s in sites) Column {
                    Text(s.facility, fontWeight = FontWeight.SemiBold)
                    Muted(listOfNotNull(s.city, s.state).joinToString(", ") + " · " + ctx.key("trial_siteStatus_${s.status.name}"))
                    s.contact?.phone?.let { phone -> TextButton(onClick = { app.patient.contactTap(); ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.trial_contactPhone, "phone" to phone)) } }
                }
                p.lastUpdated?.let { Muted(t(R.string.trial_stale, "date" to ctx.formatDate(it))) }
            }
        }
        item {
            // Contact Kit: the patient picks exactly which facts to share; only a strict plain address is used.
            val email = p.sites.firstNotNullOfOrNull { it.contact?.email }?.takeIf { Regex("^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$").matches(it) }
            SectionCard(t(R.string.trial_contact)) {
                Muted(t(R.string.trial_contactLede))
                val confirmed = view.state.facts.values.filter { it.status == FactStatus.CONFIRMED }
                for (f in confirmed.take(12)) Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth().heightIn(min = Tap).toggleable(value = f.id in share, role = Role.Checkbox) { if (f.id in share) share.remove(f.id) else share.add(f.id) },
                ) {
                    Checkbox(f.id in share, null)
                    Text("${ctx.factLabel(f.id)}: ${ctx.valueLabel(f.id, f.value)}")
                }
                val body = buildString {
                    appendLine(ctx.t(R.string.trial_contactIntro, "id" to p.nctId, "title" to p.title))
                    if (share.isNotEmpty()) { appendLine(); appendLine(ctx.getString(R.string.trial_contactFacts)) }
                    for (fid in share) view.state.facts[fid]?.let { appendLine("- ${ctx.factLabel(fid)}: ${ctx.valueLabel(fid, it.value)}") }
                    appendLine(); append(ctx.getString(R.string.trial_contactOutro))
                }
                if (email != null) {
                    Muted(email)
                    Button(onClick = {
                        app.patient.contactTap()
                        ctx.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")).putExtra(Intent.EXTRA_EMAIL, arrayOf(email))
                            .putExtra(Intent.EXTRA_SUBJECT, ctx.t(R.string.trial_contactSubject, "id" to p.nctId)).putExtra(Intent.EXTRA_TEXT, body))
                    }) { Text(t(R.string.trial_contactEmail)) }
                }
                Text(t(R.string.trial_contactScript), fontWeight = FontWeight.SemiBold)
                Muted(body)
            }
        }
        item {
            SectionCard(t(R.string.trial_notes)) {
                OutlinedTextField(note, { note = it; app.patient.setTrialNote(id, it) }, minLines = 3, modifier = Modifier.fillMaxWidth())
                Muted(t(R.string.trial_notesHint))
            }
        }
        item {
            SectionCard(t(R.string.trial_report)) {
                Muted(t(R.string.trial_reportBody))
                Text(t(R.string.trial_reportCategory))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for ((c, label) in listOf(ReportCategory.RULE to R.string.trial_reportRule, ReportCategory.SITE to R.string.trial_reportSite, ReportCategory.OTHER to R.string.trial_reportOther)) {
                        FilterChip(reportCategory == c, { reportCategory = c }, label = { Text(t(label)) })
                    }
                }
                OutlinedTextField(reportText, { reportText = it.take(500) }, label = { Text(t(R.string.trial_reportComment)) }, modifier = Modifier.fillMaxWidth())
                Button(onClick = {
                    scope.launch {
                        reportMsg = runCatching { app.patient.sendReport(id, reportCategory, reportText) }
                            .fold({ reportText = ""; ctx.getString(R.string.trial_reportSent) to Tone.SUCCESS }, { ctx.getString(R.string.trial_reportFailed) to Tone.ERROR })
                    }
                }) { Text(t(R.string.trial_reportSend)) }
                reportMsg?.let { (m, tone) -> Banner(m, tone) }
            }
        }
        item { TextButton(onClick = { nav.popBackStack() }) { Text(t(R.string.trial_back)) } }
    }
}

/** A burden value (EVERY_3_WEEKS, RATIO_2_1, 12_MONTHS…) in plain words. */
fun burdenValue(ctx: android.content.Context, v: String): String {
    Regex("^EVERY_(\\d+)_WEEKS$").find(v)?.let { return ctx.t(if (it.groupValues[1] == "1") R.string.burden_everyWeeksOne else R.string.burden_everyWeeksOther, "n" to it.groupValues[1]) }
    Regex("^RATIO_(\\d+)_(\\d+)$").find(v)?.let { return ctx.t(R.string.burden_ratio, "a" to it.groupValues[1], "b" to it.groupValues[2]) }
    Regex("^(\\d+)_MONTHS$").find(v)?.let { return ctx.t(if (it.groupValues[1] == "1") R.string.burden_monthsOne else R.string.burden_monthsOther, "n" to it.groupValues[1]) }
    return ctx.key("burden_$v", v)
}
