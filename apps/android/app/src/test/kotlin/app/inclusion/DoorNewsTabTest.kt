package app.inclusion

import android.os.Looper
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import app.inclusion.application.Delivery
import app.inclusion.application.DeliverySource
import app.inclusion.application.DeliveryStatus
import app.inclusion.application.ResultsJson
import app.inclusion.application.ResultsVault
import app.inclusion.domain.results.ResultDoorChanges
import app.inclusion.domain.results.RuleFlips
import app.inclusion.domain.results.TestCategory
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.InclusionTheme
import app.inclusion.ui.Section
import app.inclusion.ui.ThemeChoice
import app.inclusion.ui.doorNewsLabel
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * Results Before the Call: "Four trials' blood-count rules now pass. The Doors tab pulses." The
 * Doors tab carries the number of trials that changed, and TalkBack reads what it means, until the
 * Doors section is opened.
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [35], qualifiers = "w360dp-h740dp-xxhdpi")
class DoorNewsTabTest {
    @get:Rule val compose = createComposeRule()

    private val app: TestApp get() = ApplicationProvider.getApplicationContext()

    private fun idle() { shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }

    private val isTab = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)
    private val doorsTab get() = compose.onNode(hasText(app.getString(Section.DOORS.label)) and isTab)

    private val added = Delivery(
        "d1", "2026-11-21T22:00:00Z", DeliverySource.DEMO, "Synthetic portal", emptyList(), emptyList(), 0, emptyList(),
        DeliveryStatus.ADDED, addedAt = "2026-11-21T22:05:00Z",
        doors = ResultDoorChanges(emptyList(), emptyList(), emptyList(), listOf(RuleFlips(TestCategory.BLOOD_COUNT, listOf("NCT1", "NCT2", "NCT3", "NCT4"), emptyList()))),
    )

    @Before
    fun rosa() {
        idle()
        runBlocking { app.patient.loadSample("rosa") }
        idle()
        assertTrue(app.patient.updateIf(app.patient.workspaceToken()) { it.copy(results = ResultsJson.encode(ResultsVault(deliveries = listOf(added)))) })
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) } }
        idle()
    }

    private fun stateOf() = doorsTab.fetchSemanticsNode().config.getOrElseNullable(SemanticsProperties.StateDescription) { null }

    @Test
    fun `the Doors tab says how many trials changed, then clears once Doors is opened`() {
        assertEquals(app.doorNewsLabel(4), stateOf())
        assertEquals("4 trials changed with your new results", app.doorNewsLabel(4))
        doorsTab.performClick(); idle()
        doorsTab.assertIsSelected()
        assertEquals(null, stateOf())
        assertNotNull(app.results.resultsOf(app.patient.view.value.state).doorsSeenAt)
        assertEquals(emptyList(), app.results.inbox(app.patient.view.value.state).doorNews)
    }
}
