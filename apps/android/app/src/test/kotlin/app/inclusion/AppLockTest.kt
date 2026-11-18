package app.inclusion

import android.view.WindowManager
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import app.inclusion.application.MemoryPreferences
import app.inclusion.application.PrefKeys
import app.inclusion.system.AppLock
import app.inclusion.system.LOCK_AFTER_MS
import app.inclusion.system.shouldLockOnReturn
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** PRV-09: the lock can't be skipped by changing the clock, and the recents preview stays hidden. */
@RunWith(RobolectricTestRunner::class)
@Config(application = TestApp::class, sdk = [30])
class AppLockTest {
    private val owner = object : LifecycleOwner { override val lifecycle: Lifecycle get() = error("unused") }

    @Test
    fun `the lock decision uses elapsed time and fails closed`() {
        assertFalse(shouldLockOnReturn(enabled = false, backgroundSinceMs = 0, nowMs = LOCK_AFTER_MS * 10))
        assertFalse(shouldLockOnReturn(true, null, 5))
        assertFalse(shouldLockOnReturn(true, 1_000, 1_000 + LOCK_AFTER_MS - 1))
        assertTrue(shouldLockOnReturn(true, 1_000, 1_000 + LOCK_AFTER_MS))
        // The monotonic clock going back (a reboot) locks.
        assertTrue(shouldLockOnReturn(true, 50_000, 10))
    }

    @Test
    fun `a minute away locks, a moment away doesn't, and the wall clock plays no part`() {
        var now = 100_000L
        val prefs = MemoryPreferences().also { it.setBool(PrefKeys.APP_LOCK, true) }
        val lock = AppLock(prefs) { now }
        assertTrue(lock.locked.value, "locked at start")
        lock.unlocked()
        lock.onStop(owner); now += 5_000; lock.onStart(owner)
        assertFalse(lock.locked.value)
        lock.onStop(owner); now += LOCK_AFTER_MS; lock.onStart(owner)
        assertTrue(lock.locked.value)
        lock.unlocked()
        // Elapsed time that goes backwards is never "no time passed".
        lock.onStop(owner); now -= 10_000; lock.onStart(owner)
        assertTrue(lock.locked.value)
        lock.setEnabled(false)
        assertFalse(lock.locked.value)
        assertEquals(false, prefs.bool(PrefKeys.APP_LOCK))
    }

    @Test
    fun `before Android 13 the screen is FLAG_SECURE while the lock is on`() {
        val app = ApplicationProvider.getApplicationContext<TestApp>()
        app.lock.setEnabled(true)
        ActivityScenario.launch(MainActivity::class.java).use { s ->
            org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle()
            s.onActivity { a -> assertTrue(a.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0) }
            app.lock.setEnabled(false)
            org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle()
            s.onActivity { a -> assertEquals(0, a.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) }
        }
    }
}
