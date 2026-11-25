package app.inclusion

import android.os.Looper
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ApplicationProvider
import app.inclusion.application.DeviceModelPort
import app.inclusion.application.HearthController
import app.inclusion.application.ModelAvailability
import app.inclusion.application.Phi
import app.inclusion.domain.hearth.DocKind
import app.inclusion.domain.hearth.Envelope
import app.inclusion.infra.HearthCrypto
import app.inclusion.infra.MemoryMailbox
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
import kotlin.test.assertEquals

/** The Family circle on Android: the patient's two sharing switches, off and back on. */
@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [35], qualifiers = "w360dp-h740dp-xxhdpi")
class HearthSharingScreenTest {
    @get:Rule val compose = createComposeRule()

    private val app: TestApp get() = ApplicationProvider.getApplicationContext()

    private fun idle() { shadowOf(Looper.getMainLooper()).idle(); compose.waitForIdle() }

    private fun scrollTo(text: String) {
        compose.onAllNodes(hasScrollAction())[0].performScrollToNode(hasText(text, substring = true))
        idle()
    }

    /** The share card comes first, so its two switches are the first on the screen (records, then Pulse). */
    private fun switch(label: String) = compose.onAllNodes(isToggleable())[if (label == app.getString(R.string.hearth_shareRecords)) 0 else 1]

    private fun until(check: () -> Boolean) = compose.waitUntil(10_000) { shadowOf(Looper.getMainLooper()).idle(); check() }

    @Before
    fun open() {
        idle()
        runBlocking { app.patient.loadSample("rosa") }
        idle()
        // The test app wires no circle: a real one over a memory mailbox, on this device only.
        val noModel = object : DeviceModelPort {
            override suspend fun availability() = ModelAvailability.UNAVAILABLE
            override suspend fun download(onProgress: (Long) -> Unit) = ModelAvailability.UNAVAILABLE
            override suspend fun readText(prompt: Phi<String>): String = error("no model")
            override suspend fun readImage(prompt: String, image: Phi<Any>): String = error("no model")
        }
        app.hearth = HearthController(
            HearthCrypto(), MemoryMailbox(), noModel,
            kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default + kotlinx.coroutines.SupervisorJob()),
        )
        runBlocking { app.hearth!!.create("Rosa", "Rosa's phone") }
        compose.setContent { InclusionTheme(ThemeChoice.LIGHT) { InclusionApp(app) } }
        idle()
        compose.onAllNodesWithText(app.getString(R.string.appNav_circle))[0].performClick()
        idle()
    }

    @Test
    fun `the patient turns off facts and results, then Daily Pulse, and back on, and alerts are not a switch`() {
        val records = app.getString(R.string.hearth_shareRecords)
        val pulse = app.getString(R.string.hearth_sharePulse)
        scrollTo(app.getString(R.string.hearth_shareAlertsNote))
        switch(records).assertIsOn()
        switch(pulse).assertIsOn()

        switch(records).performClick()
        until { app.hearth!!.ui.value.membership?.share == false }
        switch(records).assertIsOff()
        val m = app.hearth!!.ui.value.membership!!
        assertEquals(false, Envelope.bool(m.own[DocKind.circle]?.get("shareRecords")?.v))
        assertEquals(true, m.sharePulse)

        switch(pulse).performClick()
        until { app.hearth!!.ui.value.membership?.sharePulse == false }
        assertEquals(false, Envelope.bool(app.hearth!!.ui.value.membership!!.own[DocKind.circle]?.get("sharePulse")?.v))

        switch(records).performClick()
        switch(pulse).performClick()
        until { app.hearth!!.ui.value.membership?.let { it.share && it.sharePulse } == true }
        val back = app.hearth!!.ui.value.membership!!.own[DocKind.circle].orEmpty()
        assertEquals(true to true, Envelope.bool(back["shareRecords"]?.v) to Envelope.bool(back["sharePulse"]?.v))
    }
}
