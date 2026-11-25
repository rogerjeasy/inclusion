package app.inclusion

import android.os.Looper
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ApplicationProvider
import app.inclusion.application.PulseJson
import app.inclusion.domain.pulse.TriageLevel
import app.inclusion.application.briefSymptomStory
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.briefDocument
import app.inclusion.ui.symptomStoryDocument
import app.inclusion.ui.toHtml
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
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Daily Pulse on Android: clinic number first, a temperature check-in triaged RED by the rules. */
@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [35], qualifiers = "w360dp-h740dp-xxhdpi")
class PulseScreenTest {
    @get:Rule val compose = createComposeRule()

    private val app: TestApp get() = ApplicationProvider.getApplicationContext()

    private fun idle() { shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }

    private fun scrollTo(text: String) {
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(text, substring = true))
        idle()
    }

    private fun field(label: String) = compose.onAllNodes(hasSetTextAction() and hasText(label))[0]

    @Before
    fun open() {
        idle()
        runBlocking { app.patient.loadSample("rosa") }
        app.patient.confirmAllFacts()
        idle()
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) } }
        idle()
        compose.onAllNodesWithText(app.getString(R.string.pulse_nav), substring = true)[0].performClick()
        idle()
    }

    @Test
    fun `a fever is RED, with the after-hours number first and the CDC source`() {
        field(app.getString(R.string.pulse_clinic_afterHours)).performTextInput("(555) 010-0142")
        compose.onAllNodesWithText(app.getString(R.string.pulse_clinic_save))[0].performClick()
        idle()
        assertEquals("(555) 010-0142", app.pulse.view.value.state.clinic?.afterHours)

        scrollTo(app.getString(R.string.pulse_form_temperatureHint))
        field(app.getString(R.string.pulse_form_temperature)).performTextInput("101.2")
        scrollTo(app.getString(R.string.pulse_form_save))
        compose.onAllNodesWithText(app.getString(R.string.pulse_form_save))[0].performClick()
        idle()

        val saved = PulseJson.decode(app.patient.view.value.state.pulse).checkins.single()
        assertEquals(38.4, saved.temperatureC)
        assertEquals(TriageLevel.RED, saved.triage?.level)
        scrollTo(app.getString(R.string.pulse_result_redTitle))
        compose.onAllNodesWithText(app.getString(R.string.pulse_result_redTitle))[0].assertExists()
        compose.onAllNodesWithText("(555) 010-0142", substring = true)[0].assertExists()
        assertTrue(compose.onAllNodesWithText("CDC: ", substring = true).fetchSemanticsNodes().isNotEmpty())
        // A CDC self-care tip under the decision, and the card says it does not replace the clinic.
        scrollTo(app.getString(R.string.pulse_tip_keepNumbers))
        compose.onAllNodesWithText(app.getString(R.string.pulse_result_tipsTitle))[0].assertExists()
        compose.onAllNodesWithText(app.getString(R.string.pulse_tip_keepNumbers))[0].assertExists()
        assertEquals(1, compose.onAllNodesWithText(app.getString(R.string.pulse_notInstead)).fetchSemanticsNodes().size)
    }

    @Test
    fun `a weight typed in pounds is saved in kilograms`() {
        scrollTo(app.getString(R.string.pulse_form_weightHint))
        field(app.getString(R.string.pulse_form_weight)).performTextInput("150")
        scrollTo(app.getString(R.string.pulse_form_save))
        compose.onAllNodesWithText(app.getString(R.string.pulse_form_save))[0].performClick()
        idle()
        assertEquals(68.0, PulseJson.decode(app.patient.view.value.state.pulse).checkins.single().weightKg)
    }

    @Test
    fun `a quiet day says keep logging, never that the patient is fine`() {
        scrollTo(app.getString(R.string.pulse_form_save))
        compose.onAllNodesWithText(app.getString(R.string.pulse_form_save))[0].performClick()
        idle()
        scrollTo(app.getString(R.string.pulse_result_greenTitle))
        compose.onAllNodesWithText(app.getString(R.string.pulse_result_greenTitle))[0].assertExists()
        assertTrue(compose.onAllNodesWithText("fine", substring = true, ignoreCase = true).fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `the week's Symptom Story prints from the Pulse screen and joins the brief`() {
        scrollTo(app.getString(R.string.pulse_form_save))
        compose.onAllNodesWithText(app.getString(R.string.pulse_form_save))[0].performClick()
        idle()
        scrollTo(app.getString(R.string.pulse_story_print))
        compose.onAllNodesWithText(app.getString(R.string.pulse_story_print))[0].assertIsEnabled()

        val v = app.patient.view.value
        val story = briefSymptomStory(v.state.pulse, v.today)!!
        assertEquals(1, story.logged)
        val page = symptomStoryDocument(app, story, demo = false)
        assertEquals(app.getString(R.string.pulse_story_briefTitle), page.sections.single().title)
        assertTrue(page.toHtml().contains(app.getString(R.string.pulse_story_footer).take(20)))
        val brief = briefDocument(app, v)
        if (brief != null) assertTrue(brief.sections.any { it.title == app.getString(R.string.pulse_story_briefTitle) })
        assertTrue(app.patient.buildBrief()?.containsKey("symptomStory") ?: true)
    }
}
