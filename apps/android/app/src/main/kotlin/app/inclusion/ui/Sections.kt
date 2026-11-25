// The four top-level sections, as on the web (workspaceNav.ts): Today (the daily companion), Doors
// (the trials), Records and Circle. One source for the bottom tabs, the tab that stays selected
// on each screen, and the links from each tab's landing screen to the rest of its section.
package app.inclusion.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.DoorFront
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.DoorFront
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import app.inclusion.R
import app.inclusion.application.Feature
import app.inclusion.application.PatientView

/** A screen of a section, reached from the section's landing screen. */
data class SectionLink(val route: String, val label: Int, val feature: Feature? = null)

/** A bottom tab: its landing screen, the other screens it owns, and their order. */
enum class Section(val label: Int, val landing: String, val links: List<SectionLink>, private val also: List<String> = emptyList()) {
    // Home shows these as its own cards (Daily Pulse, New results, next visit), not as a link row.
    TODAY(R.string.appNav_today, Routes.HOME, listOf(
        SectionLink(Routes.PULSE, R.string.pulse_nav),
        SectionLink(Routes.NEW_RESULTS, R.string.inbox_nav),
        SectionLink(Routes.VISITS, R.string.visitLoop_nav),
    )),
    DOORS(R.string.appNav_doors, Routes.RESULTS, listOf(
        SectionLink(Routes.BROWSE, R.string.browse_nav),
        SectionLink(Routes.SAVED, R.string.compare_nav),
        SectionLink(Routes.DOOR, R.string.appNav_doorCheck),
        SectionLink(Routes.CROSSROADS, R.string.crossroads_nav),
        SectionLink(Routes.GLOSSARY, R.string.glossary_nav),
        SectionLink(Routes.PRESSURE, R.string.pressure_nav, Feature.PRESSURE_MAP),
    ), also = listOf(Routes.TRIAL)),
    RECORDS(R.string.appNav_recordsTab, Routes.FACTS, listOf(
        SectionLink(Routes.RECORDS, R.string.appNav_records),
        SectionLink(Routes.INTERVIEW, R.string.shell_interview),
        SectionLink(Routes.TIMELINE, R.string.shell_timeline),
    )),
    CIRCLE(R.string.appNav_circle, Routes.CIRCLE, listOf(
        SectionLink(Routes.BRIEF, R.string.appNav_brief),
        SectionLink(Routes.PROFILES, R.string.shell_people),
        SectionLink(Routes.PRIVACY, R.string.appNav_privacy),
    ));

    /** Every route this tab stays selected for. */
    val routes: List<String> get() = listOf(landing) + links.map { it.route } + also

    companion object {
        /** The tab a route belongs to, or null (Settings belongs to none). */
        fun of(route: String?): Section? = entries.firstOrNull { route in it.routes }

        /** True on a tab's landing screen, where the top bar shows no back arrow. */
        fun isLanding(route: String?): Boolean = entries.any { it.landing == route }
    }
}

/** Filled when selected, outlined otherwise: the selection never rests on colour alone. */
fun Section.icon(selected: Boolean): ImageVector = when (this) {
    Section.TODAY -> if (selected) Icons.Filled.WbSunny else Icons.Outlined.WbSunny
    Section.DOORS -> if (selected) Icons.Filled.DoorFront else Icons.Outlined.DoorFront
    Section.RECORDS -> if (selected) Icons.Filled.Description else Icons.Outlined.Description
    Section.CIRCLE -> if (selected) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder
}

/** The rest of a section's screens, from its landing screen (a switched-off feature is left out). */
@Composable
fun SectionLinks(section: Section, view: PatientView, onOpen: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (l in section.links) if (l.feature == null || view.config.on(l.feature)) {
            OutlinedButton(onClick = { onOpen(l.route) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(l.label)) }
        }
    }
}
