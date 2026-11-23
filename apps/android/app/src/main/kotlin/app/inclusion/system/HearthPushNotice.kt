// Hearth push on Android: the notice a family member gets while the app is closed. Its own channel
// ("Family circle alerts"), and the same generic words everywhere, even unlocked: "Inclusion has an
// update." Nothing from the push is shown (it carries nothing). A tap opens the app, which reads
// and decrypts the change from the circle's mailbox. Posted only with POST_NOTIFICATIONS.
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

object HearthPushNotice {
    const val CHANNEL = "hearth_alerts"
    const val ID = 1005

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
        val open = PendingIntent.getActivity(
            ctx, ID, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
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

    fun show(ctx: Context) {
        if (!Notifications.canPost(ctx)) return
        setUp(ctx)
        try {
            NotificationManagerCompat.from(ctx).notify(ID, build(ctx).build())
        } catch (_: SecurityException) {
            // Permission revoked between the check and the post: nothing is shown.
        }
    }
}
