// Hearth push on Android: the notice a family member gets while the app is closed. Its own channel
// ("Family circle alerts"), and the same generic words everywhere, even unlocked: "Inclusion has an
// update." Nothing from the push is shown (it carries nothing). A tap opens the Family circle,
// which reads and decrypts the change from the circle's mailbox. Posted only with POST_NOTIFICATIONS.
// While the app runs, a new alert from another member gets the quiet notice "Inclusion: Rosa may
// need a call." on the same channel; a tap opens the circle's alerts and the Call the clinic button.
package app.inclusion.system

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import app.inclusion.MainActivity
import app.inclusion.R
import app.inclusion.ui.t

object HearthPushNotice {
    const val CHANNEL = "hearth_alerts"
    const val ID = 1005
    const val ALERT_ID = 1006
    /** The screen a notice opens (MainActivity reads it). */
    const val EXTRA_OPEN = "app.inclusion.open"
    const val OPEN_CIRCLE = "circle"

    private fun openCircle(ctx: Context, requestCode: Int): PendingIntent = PendingIntent.getActivity(
        ctx, requestCode,
        Intent(ctx, MainActivity::class.java).putExtra(EXTRA_OPEN, OPEN_CIRCLE).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    fun setUp(ctx: Context) {
        ctx.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, ctx.getString(R.string.hearthPush_channel), NotificationManager.IMPORTANCE_HIGH).apply {
                description = ctx.getString(R.string.hearthPush_channelBody)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            },
        )
    }

    /** The generic notice; the text is the same on the lock screen and unlocked. */
    fun build(ctx: Context): NotificationCompat.Builder {
        val open = openCircle(ctx, ID)
        return NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher_monochrome)
            .setContentTitle(ctx.getString(R.string.hearthPush_title))
            .setContentText(ctx.getString(R.string.hearthPush_body))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setContentIntent(open)
            .setAutoCancel(true)
            .setLocalOnly(true)
    }

    fun show(ctx: Context) = post(ctx, ID, build(ctx))

    /** The quiet notice for a new circle alert: the message key's text, never a symptom or a value. */
    fun buildAlert(ctx: Context, circleName: String): NotificationCompat.Builder =
        NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher_monochrome)
            .setContentTitle(ctx.getString(R.string.hearth_notifyTitle))
            .setContentText(ctx.t(R.string.hearth_notifyBody, "name" to circleName))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setContentIntent(openCircle(ctx, ALERT_ID))
            .setAutoCancel(true)
            .setLocalOnly(true)

    fun showAlert(ctx: Context, circleName: String) = post(ctx, ALERT_ID, buildAlert(ctx, circleName))

    private fun post(ctx: Context, id: Int, b: NotificationCompat.Builder) {
        if (!Notifications.canPost(ctx)) return
        setUp(ctx)
        try {
            NotificationManagerCompat.from(ctx).notify(id, b.build())
        } catch (_: SecurityException) {
            // Permission revoked between the check and the post: nothing is shown.
        }
    }
}
