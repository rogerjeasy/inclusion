package app.inclusion

import android.os.Looper
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ApplicationProvider
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.InclusionTheme
import app.inclusion.ui.Routes
import app.inclusion.ui.Section
import app.inclusion.ui.ThemeChoice
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The four top-level sections (Today, Doors, Records, Circle), as on the web: four bottom tabs, a
 * tab stays selected on every screen of its section, and every screen stays reachable from its
 * tab's landing screen.
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [35], qualifiers = "w360dp-h740dp-xxhdpi")
class TabsTest {
    @get:Rule val compose = createComposeRule()

    private val app: TestApp get() = ApplicationProvider.getApplicationContext()

    private fun idle() { shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }

    private val isTab = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)

    /** The page title each screen shows, to tell that it opened. */
    private val titles = mapOf(
        Routes.PULSE to R.string.pulse_title,
        Routes.NEW_RESULTS to R.string.inbox_title,
        Routes.VISITS to R.string.visitLoop_title,
        Routes.RESULTS to R.string.results_title,
        Routes.BROWSE to R.string.browse_title,
        Routes.SAVED to R.string.compare_title,
        Routes.DOOR to R.string.door_title,
        Routes.CROSSROADS to R.string.crossroads_title,
        Routes.GLOSSARY to R.string.glossary_title,
        Routes.PRESSURE to R.string.pressure_title,
        Routes.FACTS to R.string.facts_title,
        Routes.RECORDS to R.string.records_title,
        Routes.INTERVIEW to R.string.interview_title,
        Routes.TIMELINE to R.string.timeline_title,
        Routes.CIRCLE to R.string.hearth_title,
        Routes.BRIEF to R.string.brief_title,
        Routes.PROFILES to R.string.profiles_title,
        Routes.PRIVACY to R.string.privacy_title,
    )

    @Before
    fun rosa() {
        idle()
        runBlocking { app.patient.loadSample("rosa") }
        app.patient.confirmAllFacts()
        idle()
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) } }
        idle()
    }

    private fun tabNode(s: Section) = compose.onNode(hasText(app.getString(s.label)) and isTab)

    private fun tab(s: Section) { tabNode(s).performClick(); idle() }

    /** Scrolls the landing screen to a link and taps it (Home's Daily Pulse button adds a verb). */
    private fun follow(label: Int, substring: Boolean) {
        val link = hasText(app.getString(label), substring = substring) and hasClickAction() and !isTab
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(link)
        compose.onAllNodes(link)[0].performClick()
        idle()
    }

    private fun assertShows(route: String) {
        val title = titles[route] ?: error("no title for $route")
        compose.onAllNodesWithText(app.getString(title))[0].assertExists()
    }

    private fun assertOnly(selected: Section) {
        for (s in Section.entries) if (s == selected) tabNode(s).assertIsSelected() else tabNode(s).assertIsNotSelected()
    }

    @Test
    fun `there are four tabs, Today first and selected, and the old five are gone`() {
        assertEquals(listOf(R.string.appNav_today, R.string.appNav_doors, R.string.appNav_recordsTab, R.string.appNav_circle), Section.entries.map { it.label })
        assertEquals(4, compose.onAllNodes(isTab).fetchSemanticsNodes().size)
        assertOnly(Section.TODAY)
        compose.onNodeWithContentDescription(app.getString(R.string.appNav_tabsLabel)).assertExists()
        for (old in listOf(R.string.appNav_home, R.string.appNav_facts, R.string.appNav_results, R.string.appNav_doorCheck, R.string.appNav_privacy)) {
            assertTrue(compose.onAllNodes(hasText(app.getString(old)) and isTab).fetchSemanticsNodes().isEmpty(), "no '${app.getString(old)}' tab")
        }
    }

    @Test
    fun `each tab opens its landing screen and every screen of its section, staying selected`() {
        for (s in Section.entries) {
            tab(s)
            assertOnly(s)
            if (s != Section.TODAY) assertShows(s.landing)
            for (link in s.links) {
                tab(s)
                follow(link.label, substring = s == Section.TODAY)
                assertShows(link.route)
                assertOnly(s)
                // Off the landing screen, the top bar offers the way back.
                compose.onNodeWithContentDescription(app.getString(R.string.common_back)).assertExists()
            }
        }
    }

    @Test
    fun `every former tab's screen is still reachable`() {
        // Home, Facts and Results are now the Today, Records and Doors landing screens.
        tab(Section.DOORS); tab(Section.TODAY)
        compose.onAllNodesWithText(app.getString(R.string.home_eyebrow).uppercase())[0].assertExists()
        tab(Section.RECORDS); assertShows(Routes.FACTS)
        tab(Section.DOORS); assertShows(Routes.RESULTS)
        // Door Check moved under Doors, Privacy under Circle.
        follow(R.string.appNav_doorCheck, substring = false); assertShows(Routes.DOOR); assertOnly(Section.DOORS)
        tab(Section.CIRCLE)
        follow(R.string.appNav_privacy, substring = false); assertShows(Routes.PRIVACY); assertOnly(Section.CIRCLE)
    }

    @Test
    fun `every workspace route belongs to one section, Settings to none`() {
        val workspace = listOf(
            Routes.HOME, Routes.RECORDS, Routes.FACTS, Routes.TIMELINE, Routes.RESULTS, Routes.TRIAL, Routes.DOOR,
            Routes.CROSSROADS, Routes.BRIEF, Routes.PRIVACY, Routes.SAVED, Routes.BROWSE, Routes.GLOSSARY,
            Routes.INTERVIEW, Routes.PROFILES, Routes.PRESSURE, Routes.VISITS, Routes.NEW_RESULTS, Routes.PULSE, Routes.CIRCLE,
        )
        for (r in workspace) assertEquals(1, Section.entries.count { r in it.routes }, r)
        assertEquals(Section.DOORS, Section.of(Routes.TRIAL))
        assertEquals(Section.CIRCLE, Section.of(Routes.PRIVACY))
        assertEquals(Section.RECORDS, Section.of(Routes.TIMELINE))
        assertNull(Section.of(Routes.SETTINGS))
        assertEquals(listOf(Routes.HOME, Routes.RESULTS, Routes.FACTS, Routes.CIRCLE), Section.entries.map { it.landing })
        assertTrue(Section.isLanding(Routes.FACTS) && !Section.isLanding(Routes.DOOR))
    }
}
