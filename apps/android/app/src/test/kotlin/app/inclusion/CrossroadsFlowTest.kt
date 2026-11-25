package app.inclusion

import android.os.Looper
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ApplicationProvider
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.InclusionTheme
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

/**
 * The progression moment: a drug checked in Door Check opens Crossroads with that drug as path A,
 * under the "For a conversation with your oncologist" header, as on the web and iOS.
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [35], qualifiers = "w360dp-h740dp-xxhdpi")
class CrossroadsFlowTest {
    @get:Rule val compose = createComposeRule()

    private val app: TestApp get() = ApplicationProvider.getApplicationContext()

    private fun idle() { shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }

    private val isTab = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)

    @Before
    fun rosa() {
        idle()
        runBlocking { app.patient.loadSample("rosa") }
        app.patient.confirmAllFacts()
        idle()
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) } }
        idle()
    }

    private fun tap(text: String, substring: Boolean = false) {
        val node = hasText(text, substring = substring) and hasClickAction() and !isTab
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(node)
        compose.onAllNodes(node)[0].performClick()
        idle()
    }

    private fun scrollTo(text: String) {
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(text, substring = true))
        compose.onAllNodesWithText(text, substring = true)[0].assertExists()
    }

    @Test
    fun `door check opens crossroads with the checked drug as path A`() {
        compose.onNode(hasText(app.getString(Section.DOORS.label)) and isTab).performClick()
        idle()
        tap(app.getString(R.string.appNav_doorCheck))
        tap(app.getString(R.string.values_PARP_INHIBITOR))
        tap(app.getString(R.string.crossroads_fromDoor))
        compose.onAllNodesWithText(app.getString(R.string.crossroads_title))[0].assertExists()
        compose.onAllNodesWithText(app.getString(R.string.crossroads_conversation))[0].assertExists()
        // Rosa's story names two therapies; a new class leads and the story's comparator gives way.
        scrollTo("${app.getString(R.string.crossroads_pathLabel).replace("{letter}", "A")}: ${app.getString(R.string.values_PARP_INHIBITOR)}")
    }
}
