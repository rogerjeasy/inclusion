// System-level UI: the always-visible capability badge (PRV-08), the app lock (PRV-09), the
// blocking update screen (OPS-05, min_app_version_android), the "turned off for now" state for a
// remote kill switch, and the quiet-notification permission flow (PRV-11).
package app.inclusion.ui

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Checklist
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.filled.SystemUpdate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.inclusion.R
import app.inclusion.application.ModelAvailability
import app.inclusion.application.PatientView
import app.inclusion.application.PrivacyMode
import app.inclusion.system.Notifications

enum class Capability { DEVICE, FAMILY, CLOUD, RULES }

/**
 * Where trial questions are answered right now (the same rule as the web's badge). [familyHost]:
 * the family device this one would borrow (Hearth), when the circle allows it.
 */
fun capabilityOf(v: PatientView, familyHost: String? = null): Capability = when {
    v.modelAvailability == ModelAvailability.AVAILABLE -> Capability.DEVICE
    familyHost != null -> Capability.FAMILY
    v.state.privacy == PrivacyMode.CLOUD_BACKUP && v.config.cloudBackupEnabled -> Capability.CLOUD
    else -> Capability.RULES
}

/** PRV-08: always visible in the top app bar. Tapping it explains the state in one sentence. */
@Composable
fun CapabilityBadge(view: PatientView, hearth: app.inclusion.application.HearthController? = null) {
    val circle = hearth?.ui?.collectAsState()?.value
    val host = circle?.host?.name?.takeIf { circle.membership?.familyRelay != false }
    val kind = capabilityOf(view, host)
    var open by remember { mutableStateOf(false) }
    val (label, hint, icon) = when (kind) {
        Capability.DEVICE -> Triple(t(R.string.capability_device), t(R.string.capability_deviceHint), Icons.Filled.PhoneAndroid)
        // Hearth: "AI on Ana's laptop: end-to-end encrypted, never the cloud" (short on the bar).
        Capability.FAMILY -> Triple(t(R.string.hearth_badgeShort, "name" to host), t(R.string.hearth_badgeHint, "name" to host), Icons.Filled.Favorite)
        Capability.CLOUD -> Triple(t(R.string.capability_cloud), t(R.string.capability_cloudHint), Icons.Filled.Cloud)
        Capability.RULES -> Triple(t(R.string.capability_rules), t(R.string.android_capabilityRulesHint), Icons.Filled.Checklist)
    }
    val full = if (kind == Capability.FAMILY) t(R.string.hearth_badge, "name" to host) else label
    val description = t(R.string.android_capabilityLabel, "state" to full)
    Surface(
        onClick = { open = true },
        color = if (kind == Capability.DEVICE || kind == Capability.FAMILY) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.secondaryContainer,
        contentColor = if (kind == Capability.DEVICE || kind == Capability.FAMILY) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSecondaryContainer,
        shape = MaterialTheme.shapes.small,
        modifier = Modifier.heightIn(min = Tap).widthIn(max = 220.dp).semantics { contentDescription = description; role = Role.Button },
    ) {
        Row(Modifier.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
            Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
    if (open) AlertDialog(
        onDismissRequest = { open = false },
        title = { Text(full) },
        text = { Text(hint) },
        confirmButton = { TextButton(onClick = { open = false }) { Text(t(R.string.common_close)) } },
    )
}

/** A remote kill switch is off (C4): a plain state, never an error. */
@Composable
fun TurnedOff() = Banner(t(R.string.android_off))

@Composable
private fun CenteredCard(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, body: String, action: String, onAction: () -> Unit) {
    Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Icon(icon, null, Modifier.size(48.dp), tint = MaterialTheme.colorScheme.primary)
            Text(title, style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center, modifier = Modifier.semantics { heading() })
            Text(body, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(onClick = onAction, modifier = Modifier.heightIn(min = Tap)) { Text(action) }
        }
    }
}

/** PRV-09: shown instead of every screen while Inclusion is locked. */
@Composable
fun LockScreen(onUnlock: () -> Unit) {
    // Ask right away; the button asks again after a cancel.
    LaunchedEffect(Unit) { onUnlock() }
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        CenteredCard(Icons.Filled.Lock, t(R.string.android_lock_lockedTitle), t(R.string.android_lock_lockedBody), t(R.string.android_lock_unlock), onUnlock)
    }
}

/** OPS-05: this build is below min_app_version_android. Nothing else is shown. */
@Composable
fun UpdateRequiredScreen() {
    val ctx = LocalContext.current
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        CenteredCard(Icons.Filled.SystemUpdate, t(R.string.android_update_title), t(R.string.android_update_body), t(R.string.android_update_button)) {
            val market = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=${ctx.packageName}"))
            runCatching { ctx.startActivity(market) }.onFailure {
                runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=${ctx.packageName}"))) }
            }
        }
    }
}

/**
 * PRV-11: before the first quiet notification, explain what the lock screen will (and won't)
 * show, then ask for POST_NOTIFICATIONS on Android 13+. [ask] runs [then] either way: features work
 * without notifications, they just stay silent.
 */
class NotificationAsk(val ask: (then: () -> Unit) -> Unit)

@Composable
fun rememberNotificationAsk(): NotificationAsk {
    val ctx = LocalContext.current
    var pending by remember { mutableStateOf<(() -> Unit)?>(null) }
    var explain by remember { mutableStateOf(false) }
    var denied by remember { mutableStateOf(false) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        denied = !granted
        pending?.invoke()
        pending = null
    }
    if (explain) AlertDialog(
        onDismissRequest = { explain = false; pending?.invoke(); pending = null },
        title = { Text(t(R.string.android_notify_askTitle)) },
        text = { Text(t(R.string.android_notify_askBody)) },
        confirmButton = {
            Button(onClick = {
                explain = false
                if (Build.VERSION.SDK_INT >= 33) launcher.launch(Manifest.permission.POST_NOTIFICATIONS) else { pending?.invoke(); pending = null }
            }) { Text(t(R.string.android_notify_allow)) }
        },
        dismissButton = { TextButton(onClick = { explain = false; pending?.invoke(); pending = null }) { Text(t(R.string.android_notify_later)) } },
    )
    if (denied) AlertDialog(
        onDismissRequest = { denied = false },
        text = { Text(t(R.string.android_notify_denied)) },
        confirmButton = { TextButton(onClick = { denied = false }) { Text(t(R.string.common_close)) } },
    )
    return remember {
        NotificationAsk { then ->
            Notifications.setUp(ctx)
            if (Notifications.canPost(ctx)) then() else { pending = then; explain = true }
        }
    }
}
