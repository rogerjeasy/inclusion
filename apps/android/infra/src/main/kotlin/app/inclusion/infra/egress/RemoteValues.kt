// Remote Config: the same template for everyone, fetched at most hourly. Reading a value is local;
// only the fetch leaves the device, and it is recorded first.
package app.inclusion.infra.egress

import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import com.google.firebase.FirebaseApp
import com.google.firebase.remoteconfig.FirebaseRemoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings
import kotlinx.coroutines.tasks.await

class RemoteValues(private val app: FirebaseApp, private val ledger: LedgerPort) {
    private var defaults: Map<String, Any> = emptyMap()

    private val rc by lazy {
        FirebaseRemoteConfig.getInstance(app).apply {
            setConfigSettingsAsync(remoteConfigSettings { minimumFetchIntervalInSeconds = 3600 })
            setDefaultsAsync(defaults)
        }
    }

    /** In-code defaults, identical to firebase/remoteconfig.template.json (C4). Call before reading. */
    fun setDefaults(values: Map<String, Any>) { defaults = values }

    fun bool(key: String): Boolean? = runCatching { rc.getBoolean(key) }.getOrNull()
    fun long(key: String): Long? = runCatching { rc.getLong(key) }.getOrNull()
    fun string(key: String): String? = runCatching { rc.getString(key) }.getOrNull()

    suspend fun fetch() {
        ledger.record(NewLedgerEntry(Hosts.REMOTE_CONFIG, LedgerPurpose.REMOTE_CONFIG, 0, 0, DataClass.PUBLIC, false))
        rc.fetchAndActivate().await()
    }
}
