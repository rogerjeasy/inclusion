// Calm mode's system reminder (Results Before the Call): the job carries only which quiet text to
// post, and the notification says nothing about results, even unlocked; the lock screen shows the
// public text only.
package app.inclusion

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import app.inclusion.application.HOLD_REMINDER_KEY
import app.inclusion.system.Notifications
import app.inclusion.system.ReminderWorker
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [34])
class QuietRemindersTest {
    private val app = ApplicationProvider.getApplicationContext<TestApp>()

    @Test
    fun `the hold reminder job is told only which quiet text to post`() {
        assertEquals(ReminderWorker.HELD, ReminderWorker.kindOf(HOLD_REMINDER_KEY))
        assertEquals(ReminderWorker.DOOR, ReminderWorker.kindOf("NCT01234567:2026-12-01"))
    }

    @Test
    fun `held results post a generic notification, with a generic lock-screen version`() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        Notifications.setUp(app)
        Notifications.resultsHeld(app)
        val nm = app.getSystemService(NotificationManager::class.java)
        val posted = assertNotNull(shadowOf(nm).allNotifications.singleOrNull())
        assertEquals(app.getString(R.string.inbox_notify_body), posted.extras.getString(Notification.EXTRA_TEXT))
        assertEquals(Notification.VISIBILITY_PRIVATE, posted.visibility)
        val public = assertNotNull(posted.publicVersion)
        assertEquals(app.getString(R.string.android_notify_publicText), public.extras.getString(Notification.EXTRA_TEXT))
        assertEquals("reminders", posted.channelId)
    }

    @Test
    fun `results found by the background check post the same generic words`() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        Notifications.setUp(app)
        Notifications.resultsNew(app)
        val nm = app.getSystemService(NotificationManager::class.java)
        val posted = assertNotNull(shadowOf(nm).allNotifications.singleOrNull())
        assertEquals(app.getString(R.string.inbox_notify_body), posted.extras.getString(Notification.EXTRA_TEXT))
        assertEquals(Notification.VISIBILITY_PRIVATE, posted.visibility)
        assertEquals(app.getString(R.string.android_notify_publicText), assertNotNull(posted.publicVersion).extras.getString(Notification.EXTRA_TEXT))
    }
}
