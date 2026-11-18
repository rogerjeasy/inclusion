// Planning tools over the public trial list, as on the web: saved trials and Compare (UX-07,
// MAT-12), Browse without records (TRI-09) and the plain-language glossary (UX-03). Everything here
// is computed on the device from the bundle everyone downloads; nothing is sent.
package app.inclusion.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.BROWSE_CANCERS
import app.inclusion.application.BROWSE_PHASES
import app.inclusion.application.BrowseFilters
import app.inclusion.application.BrowseSort
import app.inclusion.application.CompareColumn
import app.inclusion.application.FamilyRow
import app.inclusion.application.collapseFamilies
import app.inclusion.application.GeoPoint
import app.inclusion.application.MAX_COMPARE
import app.inclusion.application.PatientView
import app.inclusion.application.browseTrials
import app.inclusion.application.compareCandidates
import app.inclusion.application.compareColumns
import app.inclusion.application.toggleCompare
import app.inclusion.records.Glossary
import java.time.LocalDate

// ---------- Glossary (UX-03) ----------

/** Text whose glossary terms open a short explanation. The first mention of each term only. */
@Composable
fun GlossaryText(glossary: Glossary, text: String, style: androidx.compose.ui.text.TextStyle = MaterialTheme.typography.bodyLarge) {
    var open by remember { mutableStateOf<String?>(null) }
    val linkStyle = TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline, color = MaterialTheme.colorScheme.primary))
    val annotated = remember(text) {
        buildAnnotatedString {
            for (s in glossary.segments(text)) {
                val term = s.term
                if (term == null) append(s.text)
                else withLink(LinkAnnotation.Clickable(term, linkStyle) { open = term }) { append(s.text) }
            }
        }
    }
    Text(annotated, style = style)
    open?.let { TermDialog(it) { open = null } }
}

@Composable
private fun TermDialog(term: String, onClose: () -> Unit) {
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(key("glossary_terms_${term}_name", term)) },
        text = { Text(key("glossary_terms_${term}_body", "")) },
        confirmButton = { TextButton(onClick = onClose) { Text(t(R.string.common_close)) } },
    )
}

@Composable
fun GlossaryScreen(app: InclusionApplication) {
    val ctx = LocalContext.current
    var query by rememberSaveable { mutableStateOf("") }
    val entries = remember { app.glossary.ids.map { id -> Triple(id, ctx.key("glossary_terms_${id}_name", id), ctx.key("glossary_terms_${id}_body", "")) }.sortedBy { it.second.lowercase() } }
    val q = query.trim().lowercase()
    val shown = if (q.isEmpty()) entries else entries.filter { (id, name, body) -> "$id $name $body".lowercase().contains(q) }
    Screen {
        item { PageHeader(t(R.string.glossary_eyebrow), t(R.string.glossary_title), t(R.string.glossary_lede)) }
        item {
            OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth(), label = { Text(t(R.string.glossary_search)) }, placeholder = { Text(t(R.string.glossary_searchHint)) }, singleLine = true)
        }
        item { Muted(if (shown.isEmpty()) t(R.string.glossary_none, "query" to query.trim()) else t(R.string.glossary_count, "count" to ctx.formatNumber(shown.size.toDouble()))) }
        for ((id, name, body) in shown) item(key = id) {
            SectionCard(name) { Text(body) }
        }
        item { Muted(t(R.string.glossary_note)) }
    }
}

// ---------- Saved and Compare (UX-07, MAT-12) ----------

@Composable
fun SavedCompareScreen(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val ctx = LocalContext.current
    val results = view.insights?.results
    val groups = results?.trials?.associate { it.nctId to it.group } ?: emptyMap()
    // The first two candidates until the person picks for themselves.
    var picked by remember { mutableStateOf<List<String>?>(null) }
    var showAll by rememberSaveable { mutableStateOf(false) }
    val saved = view.state.saved.filter { it in view.programsById }
    val candidates = compareCandidates(view.state.saved, results, view.programsById).take(20)
    val chosen = picked ?: candidates.take(2)
    val visible = if (showAll || candidates.size <= 6) candidates else (chosen + candidates.filterNot { it in chosen }).take(maxOf(6, chosen.size))
    val travel = view.state.travel
    val columns = compareColumns(chosen, view.programsById, results, travel?.let { GeoPoint(it.lat, it.lon) }, runCatching { LocalDate.parse(view.today) }.getOrDefault(LocalDate.now()))
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.compare_eyebrow), t(R.string.compare_title), t(R.string.compare_lede)) }
        item {
            SectionCard(t(R.string.compare_savedTitle)) {
                if (saved.isEmpty()) Muted(t(R.string.compare_savedEmpty))
                for (id in saved) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f).clickable { nav.navigate(Routes.trial(id)) }.heightIn(min = Tap)) {
                            groups[id]?.let { GroupChip(it) }
                            Text(view.programsById[id]?.title ?: id, style = MaterialTheme.typography.titleSmall)
                            Muted(id)
                        }
                        TextButton(onClick = { app.patient.toggleSaved(id) }) { Text(t(R.string.results_unsave)) }
                    }
                }
            }
        }
        item {
            SectionCard(t(R.string.compare_pickTitle)) {
                if (candidates.isEmpty()) Muted(t(R.string.compare_pickEmpty))
                else {
                    Muted(t(R.string.compare_pickHelp, "max" to MAX_COMPARE))
                    for (id in visible) {
                        val on = id in chosen
                        val full = !on && chosen.size >= MAX_COMPARE
                        Row(
                            Modifier.fillMaxWidth().clickable(enabled = !full) { picked = toggleCompare(chosen, id) }.heightIn(min = Tap),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(checked = on, onCheckedChange = { picked = toggleCompare(chosen, id) }, enabled = !full)
                            Column(Modifier.weight(1f)) {
                                Text(view.programsById[id]?.title ?: id, style = MaterialTheme.typography.bodyMedium)
                                Muted(id + (groups[id]?.let { " · " + ctx.key("groups_${it.name}") } ?: ""))
                            }
                        }
                    }
                    if (candidates.size > 6) TextButton(onClick = { showAll = !showAll }) {
                        Text(if (showAll) t(R.string.compare_showLess) else t(R.string.compare_showMore, "count" to (candidates.size - visible.size)))
                    }
                    if (chosen.size >= MAX_COMPARE) Muted(t(R.string.compare_pickFull, "max" to MAX_COMPARE))
                }
            }
        }
        item { Text(t(R.string.compare_tableTitle), style = MaterialTheme.typography.titleLarge) }
        item { Banner(t(R.string.common_onlyTeam)) }
        if (columns.size < 2) item { Banner(t(R.string.compare_needTwo)) }
        else for (c in columns) item(key = "col-" + c.nctId) { CompareCard(nav, c) }
    }
}

/** One trial's column, as a card: phones are too narrow for a side-by-side table. */
@Composable
private fun CompareCard(nav: NavHostController, c: CompareColumn) {
    val ctx = LocalContext.current
    SectionCard {
        Text(c.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.clickable { nav.navigate(Routes.trial(c.nctId)) })
        Muted(c.nctId)
        HorizontalDivider()
        @Composable fun row(label: String, value: String) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(label, Modifier.weight(1f), fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                Text(value, Modifier.weight(1.3f), style = MaterialTheme.typography.bodyMedium)
            }
        }
        row(t(R.string.compare_rowStatus), c.group?.let { ctx.key("groups_${it.name}") } ?: t(R.string.compare_notScreened))
        row(t(R.string.compare_rowPhase), c.phase.joinToString(" / ") { ctx.key("phases_${it.name}") })
        row(t(R.string.compare_rowDistance), c.nearestKm?.let { t(R.string.common_km, "km" to ctx.formatNumber(it.toDouble())) } ?: t(R.string.common_noLocation))
        row(t(R.string.compare_rowSites), ctx.formatNumber(c.recruitingSites.toDouble()))
        row(t(R.string.compare_rowRules), if (c.group == null) t(R.string.compare_notScreened) else t(R.string.compare_rules, "pass" to c.pass, "open" to c.open, "fail" to c.fail))
        row(t(R.string.compare_rowOpen), if (c.openFacts.isEmpty()) t(R.string.compare_openNone) else c.openFacts.take(5).joinToString(", ") { ctx.factLabel(it) })
        for (item in BURDEN_ROWS) row(ctx.key("burden_$item"), c.burden[item]?.let { burdenValue(ctx, it.value) } ?: t(R.string.burden_notStated))
        row(t(R.string.compare_rowUpdated), c.lastUpdated?.let { ctx.formatDate(it) + if (c.stale) " · " + t(R.string.compare_stale) else "" } ?: t(R.string.compare_notStated))
    }
}

private val BURDEN_ROWS = listOf("VISIT_FREQUENCY", "NEW_BIOPSY", "PLACEBO", "RANDOMIZED", "DURATION", "TRAVEL_SUPPORT", "OVERNIGHT_STAY", "INFUSIONS")

// ---------- Browse without records (TRI-09) ----------

@Composable
private fun BrowseRow(nav: NavHostController, it: app.inclusion.application.BrowseItem, groups: Map<String, app.inclusion.domain.engine.Group>) {
    val ctx = LocalContext.current
    val p = it.program
    SectionCard(modifier = Modifier.clickable { nav.navigate(Routes.trial(p.nctId)) }) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            groups[p.nctId]?.let { g -> GroupChip(g) }
            for (s in p.scope) Chip(ctx.key("values_$s", s))
            p.phase.firstOrNull()?.let { ph -> Chip(ctx.key("phases_${ph.name}")) }
        }
        Text(p.title, style = MaterialTheme.typography.titleMedium)
        Muted(p.plainSummary)
        Muted(p.nctId + " · " + t(R.string.browse_sites, "count" to it.recruitingSites) + (it.nearestKm?.let { km -> " · " + t(R.string.common_km, "km" to ctx.formatNumber(km.toDouble())) } ?: ""))
    }
}

private const val PAGE = 20
private val DISTANCES = listOf(50, 100, 250, 500, 1000)

@Composable
fun BrowseScreen(nav: NavHostController, view: PatientView) {
    val ctx = LocalContext.current
    var f by remember { mutableStateOf(BrowseFilters()) }
    var shown by remember { mutableIntStateOf(PAGE) }
    val near = view.state.travel?.let { GeoPoint(it.lat, it.lon) }
    val items = remember(view.programs, f, near) { browseTrials(view.programs, if (near == null) f.copy(withinKm = null) else f, near) }
    val groups = view.insights?.results?.trials?.associate { it.nctId to it.group } ?: emptyMap()
    fun set(next: BrowseFilters) { f = next; shown = PAGE }
    Screen {
        if (view.isDemo) item { SyntheticBanner() }
        item { PageHeader(t(R.string.browse_eyebrow), t(R.string.browse_title), t(R.string.browse_lede)) }
        if (view.programs.isEmpty()) { item { Banner(t(R.string.browse_noTrials), Tone.WARNING) }; return@Screen }
        item {
            SectionCard {
                OutlinedTextField(f.query, { set(f.copy(query = it.take(100))) }, Modifier.fillMaxWidth(), label = { Text(t(R.string.browse_search)) }, placeholder = { Text(t(R.string.browse_searchHint)) }, singleLine = true)
                Text(t(R.string.browse_cancer), fontWeight = FontWeight.SemiBold)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(f.cancer == null, { set(f.copy(cancer = null)) }, { Text(t(R.string.browse_anyCancer)) })
                    for (c in BROWSE_CANCERS) FilterChip(f.cancer == c, { set(f.copy(cancer = c)) }, { Text(ctx.key("values_$c", c)) })
                }
                Text(t(R.string.browse_phase), fontWeight = FontWeight.SemiBold)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(f.phase == null, { set(f.copy(phase = null)) }, { Text(t(R.string.browse_anyPhase)) })
                    for (p in BROWSE_PHASES) FilterChip(f.phase == p, { set(f.copy(phase = p)) }, { Text(ctx.key("phases_${p.name}")) })
                }
                Text(t(R.string.browse_distance), fontWeight = FontWeight.SemiBold)
                if (near == null) Muted(t(R.string.browse_noLocation))
                else FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(f.withinKm == null, { set(f.copy(withinKm = null)) }, { Text(t(R.string.browse_anywhere)) })
                    for (km in DISTANCES) FilterChip(f.withinKm == km, { set(f.copy(withinKm = km)) }, { Text(t(R.string.browse_withinKm, "km" to ctx.formatNumber(km.toDouble()))) })
                }
                Text(t(R.string.browse_burden), fontWeight = FontWeight.SemiBold)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(f.noPlacebo, { set(f.copy(noPlacebo = !f.noPlacebo)) }, { Text(t(R.string.browse_noPlacebo)) })
                    FilterChip(f.noNewBiopsy, { set(f.copy(noNewBiopsy = !f.noNewBiopsy)) }, { Text(t(R.string.browse_noBiopsy)) })
                }
                Text(t(R.string.browse_sort), fontWeight = FontWeight.SemiBold)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(f.sort == BrowseSort.UPDATED, { set(f.copy(sort = BrowseSort.UPDATED)) }, { Text(t(R.string.browse_sortUpdated)) })
                    if (near != null) FilterChip(f.sort == BrowseSort.DISTANCE, { set(f.copy(sort = BrowseSort.DISTANCE)) }, { Text(t(R.string.browse_sortDistance)) })
                    FilterChip(f.sort == BrowseSort.PHASE, { set(f.copy(sort = BrowseSort.PHASE)) }, { Text(t(R.string.browse_sortPhase)) })
                }
                if (f != BrowseFilters()) TextButton(onClick = { set(BrowseFilters()) }) { Text(t(R.string.browse_reset)) }
            }
        }
        item {
            Column {
                Text(t(R.string.browse_count, "count" to ctx.formatNumber(items.size.toDouble())), fontWeight = FontWeight.SemiBold)
                Muted(t(R.string.browse_of, "total" to ctx.formatNumber(view.programs.size.toDouble())))
            }
        }
        if (items.isEmpty()) item { Banner(t(R.string.browse_none)) }
        // TRI-08: near-duplicate studies read as one family with its options.
        for (row in collapseFamilies(items.take(shown)) { it.program.family }) when (row) {
            is FamilyRow.Single -> item(key = "b-" + row.item.program.nctId) { BrowseRow(nav, row.item, groups) }
            is FamilyRow.Family -> item(key = "bf-" + row.family.id) { FamilyCard(row.family, row.members) { BrowseRow(nav, it, groups) } }
        }
        if (items.size > shown) item {
            OutlinedButton(onClick = { shown += PAGE }) { Text(t(R.string.browse_more, "count" to minOf(PAGE, items.size - shown))) }
        }
        item { Banner(t(R.string.common_onlyTeam)) }
    }
}
