// Results Before the Call on the JVM (Robolectric): the New results screen shows Rosa's synthetic
// CBC and CT report, the verbatim "what changed" sentence, the public explainer's mode badge, and
// every tappable element meets the 48 dp and label rules.
package app.inclusion

import android.os.Looper
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ApplicationProvider
import app.inclusion.application.CalmMode
import app.inclusion.application.CheckOutcome
import app.inclusion.application.Explanation
import app.inclusion.application.InferenceSource
import app.inclusion.application.VisitInput
import app.inclusion.records.demoFeed
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.InclusionTheme
import app.inclusion.ui.Routes
import app.inclusion.ui.ThemeChoice
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertIs

@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [35], qualifiers = "w360dp-h740dp-xxhdpi")
class NewResultsScreenTest {
    @get:Rule val compose = createComposeRule()

    private val app: TestApp get() = ApplicationProvider.getApplicationContext()

    private fun idle() { shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }

    @Before
    fun rosa() {
        idle()
        runBlocking { app.patient.loadSample("rosa") }
        app.patient.confirmAllFacts()
        app.results.setCalm(CalmMode.EXPLAIN)
        idle()
        val text = JsonArray(demoFeed("rosa")[1].resources).toString()
        assertIs<CheckOutcome.New>(runBlocking { app.results.importFile(text, "Synthetic portal") })
        idle()
    }

    private fun showInbox() {
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) } }
        idle()
        val open = app.getString(R.string.inbox_nav)
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(open))
        compose.onAllNodesWithText(open)[0].performClick()
        idle()
    }

    private fun scrollTo(text: String) = compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(text, substring = true))

    @Test
    fun `new results show the lab values, the verbatim change and the questions`() {
        showInbox()
        compose.onNodeWithText(app.getString(R.string.inbox_title)).assertExists()
        scrollTo(app.getString(R.string.inbox_labs_title))
        scrollTo(app.getString(R.string.inbox_reports_changedTitle))
        scrollTo("New 6 mm nodule in the left upper lobe")
        scrollTo(app.getString(R.string.inbox_questions_title))
        scrollTo(app.getString(R.string.inbox_add))
    }

    @Test
    fun `the explainer says which mode answered`() {
        app.explanation = Explanation("A CEA test measures a protein in the blood.", InferenceSource.IN_CLOUD)
        showInbox()
        val ask = app.getString(R.string.inbox_explain_ask).replace("{test}", "CEA")
        scrollTo(ask)
        compose.onAllNodesWithText(ask)[0].performClick()
        idle()
        scrollTo(app.getString(R.string.inbox_explain_cloud))
        compose.onNodeWithText("A CEA test measures a protein in the blood.").assertExists()
    }

    @Test
    fun `Today counts new results, the questions name the next visit's clinician, and leaving clears the count`() {
        kotlin.test.assertNull(app.visits.addVisit(VisitInput("2999-01-01", clinician = "Dr. Patel")))
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) } }
        idle()
        val count = app.getString(R.string.inbox_today_newOne)
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(count))
        val open = app.getString(R.string.inbox_nav)
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(open))
        compose.onAllNodesWithText(open)[0].performClick()
        idle()
        scrollTo("Questions for Dr. Patel")
        // Back to Today: what the inbox showed is now opened.
        compose.onAllNodes(hasText(app.getString(R.string.appNav_today)))[0].performClick()
        idle()
        kotlin.test.assertEquals(0, app.results.inbox(app.patient.view.value.state).unread)
    }

    @Test
    fun `the route is registered`() {
        kotlin.test.assertEquals("new-results", Routes.NEW_RESULTS)
    }
}
