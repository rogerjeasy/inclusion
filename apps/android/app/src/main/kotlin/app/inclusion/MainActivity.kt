package app.inclusion

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.fragment.app.FragmentActivity
import app.inclusion.application.PortalStatus
import app.inclusion.system.AppLock
import app.inclusion.system.HearthPushNotice
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.InclusionTheme
import app.inclusion.ui.LockScreen

/** A FragmentActivity, so BiometricPrompt can show (PRV-09). */
class MainActivity : FragmentActivity() {
    /** Android 13+ hides the recents preview directly; before that, FLAG_SECURE does it. */
    private fun hideFromRecents(hide: Boolean) {
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(!hide)
        else if (hide) window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    /** Left for the patient portal's sign-in (REC-03): coming back without its redirect is a cancel. */
    private var awayAtPortal = false

    override fun onStop() {
        super.onStop()
        awayAtPortal = (application as InclusionApplication).patient.portal.value == PortalStatus.InBrowser
    }

    override fun onResume() {
        super.onResume()
        // The redirect (PortalRedirectActivity) is handled before this, so a sign-in still open here was closed.
        if (awayAtPortal) {
            awayAtPortal = false
            (application as InclusionApplication).patient.portalReturned(null)
        }
    }

    /** A notice's tap (a circle alert opens the Family circle): the workspace navigates there. */
    private fun handleOpen(intent: Intent?) {
        val open = intent?.getStringExtra(HearthPushNotice.EXTRA_OPEN) ?: return
        intent.removeExtra(HearthPushNotice.EXTRA_OPEN)
        (application as InclusionApplication).openRequest.value = open
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleOpen(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) handleOpen(intent)
        val app = application as InclusionApplication
        setContent {
            val theme by app.preferences.theme.collectAsState()
            val locked by app.lock.locked.collectAsState()
            val lockOn by app.lock.on.collectAsState()
            // With the lock on, the recent-apps preview never shows Inclusion's screen.
            LaunchedEffect(lockOn) { hideFromRecents(lockOn) }
            InclusionTheme(theme) {
                if (locked) LockScreen { AppLock.prompt(this@MainActivity) { app.lock.unlocked() } }
                else InclusionApp(app)
            }
        }
    }
}
