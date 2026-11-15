package app.inclusion

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory

/**
 * Debug builds use the App Check debug provider. When the local-dev token registered by Terraform is
 * available at build time, it is preset in the provider's store so the emulator is accepted without
 * registering a new random token by hand.
 */
object AppCheckSetup {
    fun install() {
        val token = BuildConfig.APPCHECK_DEBUG_TOKEN
        if (token.isNotEmpty()) {
            val app = FirebaseApp.getInstance()
            app.applicationContext
                .getSharedPreferences("com.google.firebase.appcheck.debug.store.${app.persistenceKey}", Context.MODE_PRIVATE)
                .edit().putString("com.google.firebase.appcheck.debug.DEBUG_SECRET", token).apply()
        }
        FirebaseAppCheck.getInstance().installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
    }
}
