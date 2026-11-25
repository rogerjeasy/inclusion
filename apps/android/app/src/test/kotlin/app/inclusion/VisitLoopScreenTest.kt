// Visit Loop's hybrid split on the JVM (Robolectric): the proactive Door Check alert names the
// nearest trial's distance, "What is capecitabine?" shows which model answered the public
// question, and the agenda offers on-device polishing (and says when nothing could be improved).
package app.inclusion

import android.os.Looper
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ApplicationProvider
import app.inclusion.application.DoorAlert
import app.inclusion.application.DoorAlertTrial
import app.inclusion.application.Explanation
import app.inclusion.application.InferenceSource
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.InclusionTheme
import app.inclusion.ui.ThemeChoice
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [35], qualifiers = "w360dp-h740dp-xxhdpi")
class VisitLoopScreenTest {
    @get:Rule val compose = createComposeRule()

    private val app: TestApp get() = ApplicationProvider.getApplicationContext()

    private fun idle() { shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }

    private val alert = DoorAlert(
        "ANTIMETABOLITE", "capecitabine",
        listOf(DoorAlertTrial("NCT99000001", "Study A", 64.4), DoorAlertTrial("NCT99000002", "Study B", null), DoorAlertTrial("NCT99000003", "Study C", 210.0)),
        3, "2026-11-15T09:00:00Z", "2099-01-01",
    )

    @Before
    fun rosa() {
        idle()
        runBlocking { app.patient.loadSample("rosa") }
        app.patient.confirmAllFacts()
        app.patient.updateVisitLoop { it.copy(alerts = listOf(alert)) }
        idle()
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) } }
        idle()
    }

    private fun scrollTo(text: String) = compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(text, substring = true))

    private fun tap(text: String) {
        val node = hasText(text) and hasClickAction()
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(node)
        compose.onAllNodes(node)[0].performClick()
        idle()
    }

    @Test
    fun `the alert names the nearest trial's distance and explains the drug with its mode`() {
        app.explanation = Explanation("Capecitabine is a chemotherapy pill.", InferenceSource.IN_CLOUD)
        scrollTo("including one 64 km away")
        tap(app.getString(R.string.visitLoop_drugAsk).replace("{drug}", "capecitabine"))
        scrollTo("Capecitabine is a chemotherapy pill.")
        compose.onAllNodesWithText(app.getString(R.string.inbox_explain_cloud))[0].assertExists()
    }

    @Test
    fun `without a model the glossary explains the drug's class`() {
        app.explanation = null
        tap(app.getString(R.string.visitLoop_drugAsk).replace("{drug}", "capecitabine"))
        scrollTo(app.getString(R.string.visitLoop_drugGlossary_ANTIMETABOLITE))
        compose.onAllNodesWithText(app.getString(R.string.inbox_explain_glossary))[0].assertExists()
    }

    @Test
    fun `the agenda can be polished on the device, and says when nothing changed`() {
        tap(app.getString(R.string.visitLoop_openVisits))
        tap(app.getString(R.string.visitLoop_polish))
        scrollTo(app.getString(R.string.visitLoop_polishNothing))
    }
}
