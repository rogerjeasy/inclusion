// Daily Pulse reminder: one periodic WorkManager job under an opaque name, first run at the chosen
// local time. It posts the quiet text only ("Time for your daily check-in"); the lock screen shows
// the public version (PRV-11). Nothing about health reaches the system's job store.
package app.inclusion.system

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.inclusion.application.PULSE_REMINDER_KEY
import app.inclusion.application.PulseReminderPort
import java.time.Duration
import java.time.LocalDateTime
import java.util.concurrent.TimeUnit

class WorkPulseReminders(private val context: Context, private val now: () -> LocalDateTime = LocalDateTime::now) : PulseReminderPort {
    private val work get() = WorkManager.getInstance(context)

    override fun scheduleDaily(hour: Int, minute: Int) {
        val n = now()
        var first = n.withHour(hour).withMinute(minute).withSecond(0).withNano(0)
        if (!first.isAfter(n)) first = first.plusDays(1)
        val request = PeriodicWorkRequestBuilder<PulseReminderWorker>(1, TimeUnit.DAYS)
            .setInitialDelay(Duration.between(n, first).toMillis(), TimeUnit.MILLISECONDS)
            .build()
        work.enqueueUniquePeriodicWork(PULSE_REMINDER_KEY, ExistingPeriodicWorkPolicy.UPDATE, request)
    }

    override fun cancel() { work.cancelUniqueWork(PULSE_REMINDER_KEY) }
}

class PulseReminderWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        Notifications.pulse(applicationContext)
        return Result.success()
    }
}
