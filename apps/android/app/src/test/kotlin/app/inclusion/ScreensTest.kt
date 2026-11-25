package app.inclusion

import android.os.Looper
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ApplicationProvider
import app.inclusion.application.AppConfig
import app.inclusion.application.Feature
import app.inclusion.application.ModelAvailability
import app.inclusion.application.PortalError
import app.inclusion.application.PortalStatus
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.InclusionTheme
import app.inclusion.ui.LockScreen
import app.inclusion.ui.ThemeChoice
import app.inclusion.ui.UpdateRequiredScreen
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

/**
 * UX-04 on the JVM: the main screens render with the real shell and fakes, every tappable element
 * is at least 48 dp and has a label TalkBack can read, nothing calls a patient eligible, and the
 * screens still render at 200% font size.
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [35], qualifiers = "w360dp-h740dp-xxhdpi")
class ScreensTest {
    @get:Rule val compose = createComposeRule()

    private val app: TestApp get() = ApplicationProvider.getApplicationContext()

    private fun idle() { shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }

    @Before
    fun rosa() {
        idle()
        runBlocking { app.patient.loadSample("rosa") }
        app.patient.confirmAllFacts()
        idle()
    }

    private fun show(fontScale: Float = 1f) {
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) }
            }
        }
        idle()
    }

    private fun open(label: Int) {
        val text = app.getString(label)
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(text))
        compose.onAllNodesWithText(text)[0].performClick()
        idle()
    }

    /** A bottom tab (Today, Doors, Records, Circle), found by its tab role. */
    private fun tab(label: Int) {
        compose.onNode(hasText(app.getString(label)) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)).performClick()
        idle()
    }

    private fun all(): List<SemanticsNode> = compose.onRoot(useUnmergedTree = false).fetchSemanticsNode().let { root ->
        val out = ArrayList<SemanticsNode>()
        fun walk(n: SemanticsNode) { out += n; n.children.forEach(::walk) }
        walk(root)
        out
    }

    /** Every clickable node is ≥ 48 dp in both directions and has text or a description. */
    private fun assertTappable(screen: String) {
        val density = app.resources.displayMetrics.density
        val min = (48 * density).toInt() - 1
        // The touch target, including the 48 dp minimum Material adds around a smaller visual.
        // An element partly scrolled out of view is measured only where it shows: skip it.
        fun clipped(n: SemanticsNode) = n.boundsInRoot.height + 1 < n.size.height || n.boundsInRoot.width + 1 < n.size.width
        val problems = all().filter { it.config.getOrNull(SemanticsActions.OnClick) != null && it.layoutInfo.isPlaced && !it.boundsInRoot.isEmpty && !clipped(it) }
            .mapNotNull { n ->
                val label = (n.config.getOrNull(SemanticsProperties.Text)?.joinToString { it.text }.orEmpty() +
                    n.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString().orEmpty()).ifBlank {
                    // A merged button reads its children's text.
                    n.children.flatMap { c -> c.config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text } }.joinToString()
                }
                val touch = n.touchBoundsInRoot
                when {
                    touch.height < min || touch.width < min -> "$screen: '$label' is ${touch.width}x${touch.height}px"
                    label.isBlank() -> "$screen: a tappable element with no label"
                    else -> null
                }
            }
        assertEquals(emptyList(), problems)
    }

    private fun assertCalm() {
        val texts = all().flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty().map { t -> t.text } }
        assertTrue(texts.none { Regex("""\beligib(le|ility)\b""", RegexOption.IGNORE_CASE).containsMatchIn(it) }, "never 'eligible'")
    }

    @Test
    fun `home shows the capability badge and meets touch-target and label rules`() {
        show()
        compose.onNodeWithContentDescription(app.getString(R.string.android_capabilityLabel).replace("{state}", app.getString(R.string.capability_device))).assertExists()
        assertTappable("home")
        assertCalm()
    }

    @Test
    fun `results say only the study team can confirm, with no match percentages`() {
        show()
        tab(R.string.appNav_doors)
        compose.onAllNodesWithText(app.getString(R.string.common_onlyTeam))[0].assertExists()
        assertTappable("results")
        assertCalm()
        val texts = all().flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty().map { t -> t.text } }
        assertTrue(texts.none { Regex("""\d+\s*%""").containsMatchIn(it) && it.contains(app.getString(R.string.groups_POSSIBLE_MATCH)) })
    }

    @Test
    fun `after a screening, results show how each answer was reached`() {
        // Gemini Nano only runs in the foreground, and a test app never is: without a model here the
        // screening runs to the end instead of pausing for the app to come back.
        app.deviceModel = ModelAvailability.UNAVAILABLE
        runBlocking { app.patient.refreshModel() }
        app.patient.runScreening()
        idle()
        assertTrue(app.patient.view.value.screening.stats != null, "the screening finished")
        show()
        tab(R.string.appNav_doors)
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(app.getString(R.string.results_routeTitle)))
        for (label in listOf(R.string.results_routeRules, R.string.results_routeDevice, R.string.results_routeCloud, R.string.results_routeOpen)) {
            compose.onAllNodesWithText(app.getString(label))[0].assertExists()
        }
        assertTrue(compose.onAllNodesWithText(app.getString(R.string.results_routeFamily)).fetchSemanticsNodes().isEmpty(), "no family row without a family device")
        assertTappable("results routing")
        assertCalm()
    }

    @Test
    fun `privacy lists the lock, Amendment Watch, anonymous counts and the Model Report Card`() {
        show()
        tab(R.string.appNav_circle)
        open(R.string.appNav_privacy)
        val list = compose.onAllNodes(hasScrollAction())[0]
        for (k in listOf(R.string.android_lock_title, R.string.android_watch_title, R.string.android_counts_title, R.string.android_reportCard_title)) {
            list.performScrollToNode(hasText(app.getString(k)))
            compose.onNodeWithText(app.getString(k)).assertExists()
        }
        compose.onAllNodesWithText(app.getString(R.string.android_reportCard_notMeasured))[0].assertExists()
        assertTappable("privacy")
    }

    @Test
    fun `records offer the camera and the guided questions`() {
        show()
        open(R.string.appNav_records)
        val list = compose.onAllNodes(hasScrollAction())[0]
        list.performScrollToNode(hasText(app.getString(R.string.android_snap_camera), substring = true))
        compose.onNodeWithText(app.getString(R.string.android_snap_camera), substring = true).assertExists()
        list.performScrollToNode(hasText(app.getString(R.string.interview_start)))
        assertTappable("records")
    }

    @Test
    fun `records connect the test portal and show each state plainly`() {
        show()
        open(R.string.appNav_records)
        val list = compose.onAllNodes(hasScrollAction())[0]
        val button = app.getString(R.string.records_portalButton)
        list.performScrollToNode(hasText(button))
        compose.onNodeWithText(app.getString(R.string.records_portalNote)).assertExists()
        assertTappable("records portal")

        compose.onNodeWithText(button).performClick()
        idle()
        assertEquals(1, app.portalOpened)
        assertEquals(PortalStatus.InBrowser, app.patient.portal.value)
        compose.onNodeWithText(app.getString(R.string.android_portal_inBrowser)).assertExists()

        // Closed without signing in.
        app.patient.portalReturned(null)
        idle()
        compose.onNodeWithText(app.getString(R.string.android_portal_errors_CANCELLED)).assertExists()

        // Signed in: the records are read and the facts wait for review.
        compose.onNodeWithText(button).performClick()
        idle()
        app.patient.portalReturned("app.inclusion://portal/callback?code=c&state=s")
        idle()
        val done = app.patient.portal.value
        assertTrue(done is PortalStatus.Done && done.summary.facts > 1, "read: $done")
        list.performScrollToNode(hasText(app.getString(R.string.records_reviewNow)))
        compose.onAllNodesWithText(app.getString(R.string.records_importedOther).substringBefore('{'), substring = true)[0].assertExists()
        assertTappable("records portal done")
        assertCalm()

        // Every error has its own plain message.
        for (e in PortalError.entries) assertTrue(app.getString(app.resources.getIdentifier("android_portal_errors_${e.name}", "string", app.packageName)).isNotBlank())
    }

    @Test
    fun `a switched-off feature says so plainly`() {
        app.config = AppConfig(features = Feature.entries.associateWith { false })
        runBlocking { app.patient.refreshConfig() }
        show()
        open(R.string.appNav_records)
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(app.getString(R.string.android_off)))
        compose.onAllNodesWithText(app.getString(R.string.android_off))[0].assertExists()
    }

    @Test
    fun `screens still render at 200 percent text`() {
        show(fontScale = 2f)
        compose.onAllNodesWithText(app.getString(R.string.appNav_today))[0].assertExists()
        tab(R.string.appNav_doors)
        compose.onAllNodesWithText(app.getString(R.string.results_title))[0].assertExists()
    }

    @Test
    fun `the lock and update screens have one clear action`() {
        var asked = 0
        compose.setContent { InclusionTheme(ThemeChoice.DARK) { LockScreen { asked++ } } }
        idle()
        compose.onNodeWithText(app.getString(R.string.android_lock_unlock)).performClick()
        assertTrue(asked >= 2, "asked on open and on tap")
        assertTappable("lock")
    }

    @Test
    fun `the update screen blocks with one action`() {
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { UpdateRequiredScreen() } }
        idle()
        compose.onNodeWithText(app.getString(R.string.android_update_button)).assertExists()
        assertTappable("update")
    }
}
