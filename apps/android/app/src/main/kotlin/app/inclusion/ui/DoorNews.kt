// Results Before the Call (mirror apps/web/src/ui/components/workspace/DoorNews.tsx): "Four
// trials' blood-count rules now pass. The Doors tab pulses." When added results moved trial doors,
// the Doors tab shows how many trials changed until the patient opens the Doors section. The
// number is text and TalkBack reads its meaning with the tab, so it never rests on colour; the
// pulse stops when the phone's animations are turned off.
package app.inclusion.ui

import android.content.Context
import android.provider.Settings
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import app.inclusion.R

/** "4 trials changed with your new results": what the Doors tab's badge means, for TalkBack. */
fun Context.doorNewsLabel(count: Int): String =
    if (count == 1) getString(R.string.inbox_doorNews_one)
    else fill(getString(R.string.inbox_doorNews_other), arrayOf("count" to formatNumber(count.toDouble())))

/** The phone's "Remove animations" setting (animator duration scale 0). */
fun Context.animationsOff(): Boolean =
    runCatching { Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }.getOrDefault(false)

/** A tab icon with the door news count on it, pulsing unless animations are off. */
@Composable
fun DoorNewsIcon(icon: ImageVector, count: Int) {
    if (count == 0) { Icon(icon, null); return }
    val ctx = LocalContext.current
    val still = remember { ctx.animationsOff() }
    val scale = if (still) 1f else rememberInfiniteTransition(label = "doorNews")
        .animateFloat(1f, 1.2f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "pulse").value
    BadgedBox(badge = {
        // The tab's own semantics read the meaning; the bare number is not read twice.
        Badge(Modifier.graphicsLayer { scaleX = scale; scaleY = scale }.clearAndSetSemantics { }) { Text(ctx.formatNumber(count.toDouble())) }
    }) { Icon(icon, null) }
}
