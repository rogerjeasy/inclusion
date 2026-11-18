// The app lock (PRV-09): opt-in. When it is on, Inclusion asks for the fingerprint, face or screen
// lock at start and after a minute in the background, and its screen is hidden from the recent
// apps preview (FLAG_SECURE before Android 13). The vault stays encrypted at rest by its Keystore key either way; the lock is the
// gate in front of the screens. BiometricPrompt accepts a strong biometric or the device
// credential, so people without a fingerprint can use their PIN.
package app.inclusion.system

import android.content.Context
import android.os.Build
import android.os.SystemClock
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import app.inclusion.R
import app.inclusion.application.PrefKeys
import app.inclusion.application.PreferencesPort
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Pure decision: lock again after this long in the background. */
const val LOCK_AFTER_MS = 60_000L

/**
 * Times come from the monotonic clock (elapsedRealtime), so changing the device's date or time
 * can't skip the lock. A negative difference (the clock went back, as after a reboot) locks too.
 */
fun shouldLockOnReturn(enabled: Boolean, backgroundSinceMs: Long?, nowMs: Long): Boolean {
    if (!enabled || backgroundSinceMs == null) return false
    val away = nowMs - backgroundSinceMs
    return away < 0 || away >= LOCK_AFTER_MS
}

class AppLock(private val prefs: PreferencesPort, private val now: () -> Long = SystemClock::elapsedRealtime) : DefaultLifecycleObserver {
    private val _locked = MutableStateFlow(enabled)
    val locked: StateFlow<Boolean> = _locked.asStateFlow()
    private val _on = MutableStateFlow(enabled)
    val on: StateFlow<Boolean> = _on.asStateFlow()
    private var backgroundSince: Long? = null

    val enabled: Boolean get() = prefs.bool(PrefKeys.APP_LOCK) == true

    fun install() = ProcessLifecycleOwner.get().lifecycle.addObserver(this)

    override fun onStop(owner: LifecycleOwner) { backgroundSince = now() }

    override fun onStart(owner: LifecycleOwner) {
        if (shouldLockOnReturn(enabled, backgroundSince, now())) _locked.value = true
        backgroundSince = null
    }

    fun setEnabled(value: Boolean) {
        prefs.setBool(PrefKeys.APP_LOCK, value)
        _on.value = value
        if (!value) _locked.value = false
    }

    fun unlocked() { _locked.value = false }

    companion object {
        private val AUTHENTICATORS = if (Build.VERSION.SDK_INT >= 30) BIOMETRIC_STRONG or DEVICE_CREDENTIAL else BIOMETRIC_WEAK or DEVICE_CREDENTIAL

        /** Whether this phone has a biometric or a screen lock the prompt can use. */
        fun available(context: Context): Boolean =
            BiometricManager.from(context).canAuthenticate(AUTHENTICATORS) == BiometricManager.BIOMETRIC_SUCCESS

        fun prompt(activity: FragmentActivity, onUnlocked: () -> Unit) {
            val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = onUnlocked()
            })
            val info = BiometricPrompt.PromptInfo.Builder()
                .setTitle(activity.getString(R.string.android_lock_promptTitle))
                .setSubtitle(activity.getString(R.string.android_lock_promptSubtitle))
                .setAllowedAuthenticators(AUTHENTICATORS)
                .build()
            runCatching { prompt.authenticate(info) }
        }
    }
}
