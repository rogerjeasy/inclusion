// Patient-portal connect (REC-03): the portal's sign-in runs in a Custom Tab (the patient's own
// browser, so Inclusion never sees their portal password). The portal sends the patient back to
// app.inclusion://portal/callback, which lands here. This activity only hands the redirect to the
// controller (which checks its state before anything is read) and returns to the app, closing the
// tab. The redirect carries a one-time code, never logged.
package app.inclusion.system

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.browser.customtabs.CustomTabsIntent
import app.inclusion.InclusionApplication
import app.inclusion.MainActivity
import kotlinx.coroutines.launch

class PortalRedirectActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Only the first delivery counts: a recreated activity doesn't hand the code over twice.
        if (savedInstanceState == null) {
            intent?.data?.toString()?.let { redirect ->
                val app = application as InclusionApplication
                // The results inbox has its own sign-in (offline_access); its redirect goes there.
                if (app.results.ownsRedirect(redirect)) app.scope.launch { app.results.completePortal(redirect) }
                else app.patient.portalReturned(redirect)
            }
        }
        // Back to the app's own task: clears the Custom Tab above it, keeps the open screen.
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        finish()
    }
}

object PortalBrowser {
    /** Opens the portal's sign-in in a Custom Tab. False when this phone has no browser. */
    fun open(context: Context, url: String): Boolean = try {
        CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, Uri.parse(url))
        true
    } catch (_: ActivityNotFoundException) {
        false
    }
}
