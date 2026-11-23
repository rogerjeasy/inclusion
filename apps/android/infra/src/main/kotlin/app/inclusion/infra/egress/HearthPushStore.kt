// Hearth content-free push on Android: the Cloud Messaging token (FirebaseMessaging), the push slot
// and signed pings on Firestore, and the dispatch of a received Hearth push. The same documents and
// rules as the web; every write is on the privacy ledger before it leaves. A push carries nothing
// but {"t": "hearth"}: the app shows the generic notice and reads the change from the mailbox.
package app.inclusion.infra.egress

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import app.inclusion.application.DataClass
import app.inclusion.application.HearthPushStorePort
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.PushCircle
import app.inclusion.application.PushMessagingPort
import app.inclusion.application.PushPermission
import app.inclusion.infra.HearthPushCrypto
import com.google.firebase.Timestamp
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.tasks.await
import java.util.Date

/** Matches the rules' caps (30 days, one hour), less a minute of clock skew. */
private const val PUSH_TTL_MS = 720 * 3_600_000L - 60_000
private const val PING_TTL_MS = 3_600_000L - 60_000

/** Who needs this device's FCM token. Amendment Watch deletes it only when Hearth push is off too. */
object PushTokenUsers {
    @Volatile var hearth = false
}

/** Where a Hearth push goes; the composition root sets both (notice, and re-registration). */
object HearthPushEvents {
    @Volatile var onPush: (() -> Unit)? = null
    @Volatile var onNewToken: (() -> Unit)? = null
}

class FcmPushMessaging(private val context: Context, private val ledger: LedgerPort) : PushMessagingPort {
    override fun permission(): PushPermission {
        val granted = Build.VERSION.SDK_INT < 33 ||
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        val enabled = context.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() == true
        return if (granted && enabled) PushPermission.GRANTED else if (granted) PushPermission.DENIED else PushPermission.DEFAULT
    }

    override suspend fun token(): String? {
        ledger.record(NewLedgerEntry("fcmregistrations.googleapis.com", LedgerPurpose.HEARTH_PUSH_REGISTRATION, 0, 0, DataClass.NONE, false))
        PushTokenUsers.hearth = true
        val m = FirebaseMessaging.getInstance()
        m.isAutoInitEnabled = true
        return runCatching { m.token.await() }.getOrNull()
    }
}

class FirestorePushStore(
    private val db: FirebaseFirestore,
    private val ledger: LedgerPort,
    private val now: () -> Long = System::currentTimeMillis,
) : HearthPushStorePort {
    private fun col(circle: String, box: String) = db.collection("circles").document(circle).collection(box)
    private fun entry(purpose: LedgerPurpose, bytes: Int) = NewLedgerEntry(Hosts.FIRESTORE, purpose, bytes.toLong(), 0, DataClass.NONE, false)
    /** Circles whose push-auth key this run already registered (or found registered). */
    private val authed = mutableSetOf<String>()

    override suspend fun ensureAuth(c: PushCircle) {
        if (c.circle in authed) return
        val key = HearthPushCrypto.pushAuthKey(c.alertKey)
        ledger.record(entry(LedgerPurpose.HEARTH_PUSH_REGISTRATION, key.length))
        // Create-only: when another member registered it first, the write is refused, which is fine.
        runCatching { col(c.circle, "hearthPushAuth").document("key").set(mapOf("key" to key, "at" to FieldValue.serverTimestamp())).await() }
        authed += c.circle
    }

    override suspend fun register(c: PushCircle, token: String) {
        val key = HearthPushCrypto.pushAuthKey(c.alertKey)
        val ts = now()
        val mac = HearthPushCrypto.registrationMac(key, c.slot, token, ts)
        ledger.record(entry(LedgerPurpose.HEARTH_PUSH_REGISTRATION, token.length + mac.length + 8))
        col(c.circle, "hearthPush").document(c.slot).set(
            mapOf(
                "token" to token, "ts" to ts, "mac" to mac,
                "updatedAt" to FieldValue.serverTimestamp(), "expireAt" to Timestamp(Date(ts + PUSH_TTL_MS)),
            ),
        ).await()
    }

    override suspend fun unregister(c: PushCircle) {
        ledger.record(entry(LedgerPurpose.HEARTH_PUSH_REGISTRATION, 0))
        runCatching { col(c.circle, "hearthPush").document(c.slot).delete().await() }
    }

    override suspend fun ping(c: PushCircle, id: String) {
        val key = HearthPushCrypto.pushAuthKey(c.alertKey)
        val ts = now()
        val mac = HearthPushCrypto.pingMac(key, id, c.slot, ts)
        ledger.record(entry(LedgerPurpose.HEARTH_PUSH_PING, c.slot.length + mac.length + 8))
        col(c.circle, "hearthPing").document(id).set(
            mapOf(
                "slot" to c.slot, "ts" to ts, "mac" to mac,
                "at" to FieldValue.serverTimestamp(), "expireAt" to Timestamp(Date(ts + PING_TTL_MS)),
            ),
        ).await()
    }
}
