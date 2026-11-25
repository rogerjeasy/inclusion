// Android system plumbing for the workspace: whether the app is in the foreground (Gemini Nano
// only runs then), on-device preferences, the foreground screening service (PLT-02), and the two
// background jobs: the Amendment Watch sync (TRI-06) and local reminders (MAT-07). None of it
// holds health data: WorkManager's job store only ever sees an opaque key and a time.
package app.inclusion.system

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import app.inclusion.InclusionApplication
import app.inclusion.application.PreferencesPort
import app.inclusion.application.RemindersPort
import app.inclusion.application.ScreeningEvent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

/** The process is visible (an activity is started). Gemini Nano only answers then. */
class ForegroundTracker : DefaultLifecycleObserver {
    private val _state = MutableStateFlow(false)
    val state: StateFlow<Boolean> = _state.asStateFlow()

    fun install() = ProcessLifecycleOwner.get().lifecycle.addObserver(this)
    override fun onStart(owner: LifecycleOwner) { _state.value = true }
    override fun onStop(owner: LifecycleOwner) { _state.value = false }
}

/** Opt-ins and the app lock: preferences, not health data (AGENTS.md §5.7). */
class SharedPrefsPreferences(context: Context) : PreferencesPort {
    private val prefs = context.getSharedPreferences("inclusion_preferences", Context.MODE_PRIVATE)
    override fun bool(key: String): Boolean? = if (prefs.contains(key)) prefs.getBoolean(key, false) else null
    override fun setBool(key: String, value: Boolean?) {
        prefs.edit().apply { if (value == null) remove(key) else putBoolean(key, value) }.apply()
    }

    fun long(key: String): Long = prefs.getLong(key, 0)
    fun setLong(key: String, value: Long) = prefs.edit().putLong(key, value).apply()
}

// ---------- reminders (MAT-07) ----------

class WorkReminders(private val context: Context) : RemindersPort {
    private val work get() = WorkManager.getInstance(context)

    override fun schedule(key: String, fireAtEpochMs: Long) {
        val delay = (fireAtEpochMs - System.currentTimeMillis()).coerceAtLeast(0)
        val request = OneTimeWorkRequestBuilder<ReminderWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            // Only which quiet text to post: "held" or a study date; never what or for whom.
            .setInputData(workDataOf(ReminderWorker.KIND to ReminderWorker.kindOf(key)))
            .addTag(TAG)
            .build()
        work.enqueueUniqueWork(key, ExistingWorkPolicy.REPLACE, request)
    }

    override fun cancel(key: String) { work.cancelUniqueWork(key) }
    override fun cancelAll() { work.cancelAllWorkByTag(TAG) }

    private companion object { const val TAG = "reminder" }
}

/** Posts the quiet reminder. It knows nothing about which study, date or result it is for. */
class ReminderWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        if (inputData.getString(KIND) == HELD) Notifications.resultsHeld(applicationContext)
        else Notifications.reminder(applicationContext)
        return Result.success()
    }

    companion object {
        const val KIND = "kind"
        const val HELD = "held"
        const val DOOR = "door"

        /** Calm mode's hold reminder, or a study-date reminder (MAT-07). */
        fun kindOf(key: String) = if (key == app.inclusion.application.HOLD_REMINDER_KEY) HELD else DOOR
    }
}

// ---------- Amendment Watch (TRI-06) ----------

object Watch {
    private const val NAME = "amendment-watch"
    private const val LAST = "watch_notified_at"
    /** At most one Amendment Watch notification a day. */
    private const val MIN_GAP_MS = 20 * 60 * 60 * 1000L

    /** A topic ping arrived: sync when there is a network. Repeated pings fold into one run. */
    fun enqueue(context: Context) {
        val request = OneTimeWorkRequestBuilder<WatchWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(NAME, ExistingWorkPolicy.KEEP, request)
    }

    fun mayNotify(prefs: SharedPrefsPreferences, now: Long): Boolean = now - prefs.long(LAST) >= MIN_GAP_MS
    fun notified(prefs: SharedPrefsPreferences, now: Long) = prefs.setLong(LAST, now)
}

/** Syncs the trial list, re-screens on the device and posts one quiet notification if needed. */
class WatchWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as InclusionApplication
        val notify = runCatching { app.patient.backgroundSync() }.getOrElse { return Result.retry() }
        val now = System.currentTimeMillis()
        if (notify && Watch.mayNotify(app.devicePrefs, now)) {
            Notifications.amendment(applicationContext)
            Watch.notified(app.devicePrefs, now)
        }
        return Result.success()
    }
}

// ---------- Results Before the Call: the background check ----------

/**
 * A few times a day, while an account has a portal connected, the phone asks the portal for new
 * results with its refresh token and diffs them on the device (Health Connect gives no change
 * notice for medical records, so it is read when the person checks). The job carries no data at
 * all: it only wakes the app, which reads its own vault. Off in a demo and after sign-out.
 */
object ResultsCheck {
    private const val NAME = "results-check"
    const val HOURS = 6L

    fun sync(context: Context, wanted: Boolean) {
        // WorkManager not set up (JVM tests): nothing to schedule.
        val work = runCatching { WorkManager.getInstance(context) }.getOrNull() ?: return
        if (!wanted) { work.cancelUniqueWork(NAME); return }
        val request = PeriodicWorkRequestBuilder<ResultsCheckWorker>(HOURS, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInitialDelay(HOURS, TimeUnit.HOURS)
            .build()
        work.enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, request)
    }
}

/** Checks the portal on the device; one quiet notification when something new may be read now. */
class ResultsCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as InclusionApplication
        val news = runCatching { app.results.backgroundCheck() }.getOrElse { return Result.retry() }
        // The open app shows new results itself.
        if (news && !app.foreground.state.value) Notifications.resultsNew(applicationContext)
        return Result.success()
    }
}

// ---------- the foreground screening service (PLT-02) ----------

/**
 * Keeps a screening alive while the person switches apps, with a quiet progress notification and
 * a Stop action. Gemini Nano itself only answers in the foreground: when the app leaves it, the
 * screening pauses at a checkpoint and this service stops; it starts again when the screening
 * resumes. With the private cloud backup and no on-device model, checking goes on meanwhile.
 */
class ScreeningService : Service() {
    private var scope: CoroutineScope? = null
    private var watcher: Job? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val app = application as InclusionApplication
        if (intent?.action == ACTION_STOP) {
            app.patient.cancelScreening()
            stop()
            return START_NOT_STICKY
        }
        val stopIntent = android.app.PendingIntent.getService(
            this, 1, Intent(this, ScreeningService::class.java).setAction(ACTION_STOP),
            android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val type = if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
        try {
            ServiceCompat.startForeground(this, Notifications.ID_SCREENING, Notifications.screening(this, null, null, stopIntent), type)
        } catch (_: Exception) {
            // Not allowed right now (started too late): the screening still runs in the app.
            stopSelf()
            return START_NOT_STICKY
        }
        if (watcher == null) {
            val s = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
            scope = s
            watcher = s.launch {
                app.patient.view.collect { v ->
                    val run = v.screening
                    if (!run.running) { stop(); return@collect }
                    val e = run.event as? ScreeningEvent.Judge
                    val nm = getSystemService(android.app.NotificationManager::class.java)
                    if (Notifications.canPost(this@ScreeningService)) nm.notify(Notifications.ID_SCREENING, Notifications.screening(this@ScreeningService, e?.done, e?.total, stopIntent))
                }
            }
        }
        return START_NOT_STICKY
    }

    /** Android 15+: the daily data-sync budget ran out; stop now, the checkpoint keeps progress. */
    override fun onTimeout(startId: Int, fgsType: Int) = stop()

    private fun stop() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        scope?.cancel()
        scope = null
        watcher = null
        super.onDestroy()
    }

    companion object {
        private const val ACTION_STOP = "app.inclusion.screening.STOP"

        /** Starts the service for a running screening. Only allowed while the app is visible. */
        fun start(context: Context) {
            runCatching { ContextCompat.startForegroundService(context, Intent(context, ScreeningService::class.java)) }
        }
    }
}
