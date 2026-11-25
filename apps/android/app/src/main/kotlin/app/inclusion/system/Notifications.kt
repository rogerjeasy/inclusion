// Quiet notifications (PRV-11): one policy for every notification Inclusion posts. Each one is
// built here and nowhere else:
//   - VISIBILITY_PRIVATE, with a public version whose only text is "Inclusion has an update", so
//     the lock screen never shows anything about health;
//   - no medical detail in the private text either: no condition, no trial, no date;
//   - three channels (updates, reminders, screening progress), all low-key;
//   - nothing is posted without the POST_NOTIFICATIONS permission (Android 13+).
package app.inclusion.system

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.inclusion.MainActivity
import app.inclusion.R
import app.inclusion.ui.t

enum class QuietChannel(val id: String, val title: Int, val body: Int, val importance: Int) {
    UPDATES("updates", R.string.android_notify_channelUpdates, R.string.android_notify_channelUpdatesBody, NotificationManager.IMPORTANCE_DEFAULT),
    REMINDERS("reminders", R.string.android_notify_channelReminders, R.string.android_notify_channelRemindersBody, NotificationManager.IMPORTANCE_DEFAULT),
    WORK("screening", R.string.android_notify_channelWork, R.string.android_notify_channelWorkBody, NotificationManager.IMPORTANCE_LOW),
}

object Notifications {
    const val ID_SCREENING = 1001
    const val ID_WATCH = 1002
    const val ID_REMINDER = 1003
    const val ID_PULSE = 1004
    const val ID_RESULTS_HELD = 1005
    const val ID_RESULTS_NEW = 1010

    /** Creates (or renames, after a language change) the channels. Safe to call often. */
    fun setUp(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        for (c in QuietChannel.entries) {
            nm.createNotificationChannel(NotificationChannel(c.id, ctx.getString(c.title), c.importance).apply {
                description = ctx.getString(c.body)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
                setShowBadge(c != QuietChannel.WORK)
            })
        }
    }

    fun canPost(ctx: Context): Boolean =
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            NotificationManagerCompat.from(ctx).areNotificationsEnabled()

    private fun openApp(ctx: Context): PendingIntent = PendingIntent.getActivity(
        ctx, 0, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /**
     * The one builder. [text] is shown only once the phone is unlocked, and must itself be quiet
     * (no health detail); the lock screen gets the public version.
     */
    fun quiet(ctx: Context, channel: QuietChannel, text: String): NotificationCompat.Builder {
        val publicText = ctx.getString(R.string.android_notify_publicText)
        val public = NotificationCompat.Builder(ctx, channel.id)
            .setSmallIcon(R.mipmap.ic_launcher_monochrome)
            .setContentTitle(ctx.getString(R.string.app_name))
            .setContentText(publicText)
            .build()
        return NotificationCompat.Builder(ctx, channel.id)
            .setSmallIcon(R.mipmap.ic_launcher_monochrome)
            .setContentTitle(ctx.getString(R.string.android_notify_title))
            .setContentText(text)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(public)
            .setContentIntent(openApp(ctx))
            .setOnlyAlertOnce(true)
            .setLocalOnly(true)
            .setCategory(if (channel == QuietChannel.WORK) NotificationCompat.CATEGORY_PROGRESS else NotificationCompat.CATEGORY_REMINDER)
    }

    private fun post(ctx: Context, id: Int, b: NotificationCompat.Builder) {
        if (!canPost(ctx)) return
        try {
            NotificationManagerCompat.from(ctx).notify(id, b.setAutoCancel(true).build())
        } catch (_: SecurityException) {
            // Permission revoked between the check and the post: nothing is shown.
        }
    }

    /** Amendment Watch (C2): the text is exactly the quiet copy, even unlocked. */
    fun amendment(ctx: Context) = post(ctx, ID_WATCH, quiet(ctx, QuietChannel.UPDATES, ctx.getString(R.string.android_notify_publicText)))

    /** MAT-07: "A study you're interested in may be possible from tomorrow." */
    fun reminder(ctx: Context) = post(ctx, ID_REMINDER, quiet(ctx, QuietChannel.REMINDERS, ctx.getString(R.string.android_notify_reminder)))

    /** Daily Pulse: "Time for your daily check-in." Nothing about health, even unlocked. */
    fun pulse(ctx: Context) = post(ctx, ID_PULSE, quiet(ctx, QuietChannel.REMINDERS, ctx.getString(R.string.pulse_notify_body)))

    /**
     * Calm mode (Results Before the Call): results held for two days. "Something is waiting for you
     * in Inclusion." No result, test or date, even unlocked; the lock screen shows the public text.
     */
    fun resultsHeld(ctx: Context) = post(ctx, ID_RESULTS_HELD, quiet(ctx, QuietChannel.REMINDERS, ctx.getString(R.string.inbox_notify_body)))

    /**
     * Results Before the Call: the background check found new results. The same quiet words as the
     * held reminder ("Something is waiting for you in Inclusion."), never a result, test or date.
     */
    fun resultsNew(ctx: Context) = post(ctx, ID_RESULTS_NEW, quiet(ctx, QuietChannel.UPDATES, ctx.getString(R.string.inbox_notify_body)))

    /** The foreground screening service's notification, with a Stop action. */
    fun screening(ctx: Context, done: Int?, total: Int?, stop: PendingIntent): android.app.Notification {
        val text = if (done != null && total != null && total > 0) ctx.t(R.string.android_notify_progress, "done" to done, "total" to total) else ctx.getString(R.string.android_notify_working)
        return quiet(ctx, QuietChannel.WORK, text)
            .setOngoing(true)
            .setSilent(true)
            .setProgress(total ?: 0, done ?: 0, total == null || total == 0)
            .addAction(0, ctx.getString(R.string.android_notify_stop), stop)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }
}
