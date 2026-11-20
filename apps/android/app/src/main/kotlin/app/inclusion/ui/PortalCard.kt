// Patient-portal connect on the Records screen (REC-03), as on the web: the public SMART Health IT
// test server with synthetic patients, so the demo may use it too. The sign-in opens in the
// browser; records come straight to this device and every fact waits for confirmation.
package app.inclusion.ui

import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.Either
import app.inclusion.application.PortalError
import app.inclusion.application.PortalStatus
import app.inclusion.system.PortalBrowser
import kotlinx.coroutines.launch

@Composable
fun PortalCard(app: InclusionApplication, nav: NavHostController) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val status by app.patient.portal.collectAsState()

    SectionCard(t(R.string.records_portalTitle)) {
        Muted(t(R.string.records_portalBody))
        Muted(t(R.string.records_portalNote))
        when (val s = status) {
            PortalStatus.Idle -> Unit
            PortalStatus.Opening -> Banner(t(R.string.android_portal_opening))
            PortalStatus.InBrowser -> Banner(t(R.string.android_portal_inBrowser))
            PortalStatus.Reading -> Banner(t(R.string.records_portalReturning))
            is PortalStatus.Done -> ImportResult(Either.Ok(s.summary), nav)
            is PortalStatus.Failed -> Banner(
                key("android_portal_errors_${s.error.name}"),
                if (s.error == PortalError.CANCELLED) Tone.WARNING else Tone.ERROR,
            )
        }
        Button(
            onClick = {
                scope.launch {
                    val url = app.patient.connectPortal() ?: return@launch
                    if (!PortalBrowser.open(ctx, url)) app.patient.portalNotOpened()
                }
            },
            // Still tappable while the sign-in is open: a new tap starts a fresh sign-in.
            enabled = status != PortalStatus.Opening && status != PortalStatus.Reading,
            modifier = Modifier.heightIn(min = Tap),
        ) { Text(t(R.string.records_portalButton)) }
    }
}
