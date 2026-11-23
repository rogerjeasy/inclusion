// Cloud Messaging for Amendment Watch (TRI-06, contract C2). Every device subscribes to the same
// topic, so the server never knows who is watching which trial, and the message is data-only and
// identical for everyone: it only says that a new trial list exists. Auto-init stays off until the
// patient keeps Amendment Watch on, so an opted-out device never registers a token.
package app.inclusion.infra.egress

import android.content.Context
import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.tasks.await

const val BUNDLE_TOPIC = "bundle-oncology-us"

class Topics(@Suppress("unused") private val context: Context, private val ledger: LedgerPort) {
    suspend fun subscribe() {
        ledger.record(NewLedgerEntry(Hosts.MESSAGING, LedgerPurpose.PUSH_TOPIC, BUNDLE_TOPIC.length.toLong(), 0, DataClass.PUBLIC, false))
        val m = FirebaseMessaging.getInstance()
        m.isAutoInitEnabled = true
        m.subscribeToTopic(BUNDLE_TOPIC).await()
    }

    suspend fun unsubscribe() {
        ledger.record(NewLedgerEntry(Hosts.MESSAGING, LedgerPurpose.PUSH_TOPIC, BUNDLE_TOPIC.length.toLong(), 0, DataClass.PUBLIC, false))
        val m = FirebaseMessaging.getInstance()
        m.unsubscribeFromTopic(BUNDLE_TOPIC).await()
        // Forget the registration entirely: nothing links this device to the topic any more. Hearth
        // push uses the same token; while it is on, the token stays (it is in no topic now).
        if (PushTokenUsers.hearth) return
        m.isAutoInitEnabled = false
        runCatching { m.deleteToken().await() }
    }
}

/** Where a bundle ping goes; the composition root sets it (it enqueues the background sync). */
object BundlePing {
    @Volatile var listener: (() -> Unit)? = null
}

/** Receives the data-only topic message. It carries no content, so it is only a wake-up call. */
class BundleMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        if (message.from == "/topics/$BUNDLE_TOPIC") BundlePing.listener?.invoke()
        // Hearth push: data-only and the same for everyone; its content is never read.
        else if (message.data["t"] == "hearth") HearthPushEvents.onPush?.invoke()
    }

    // Amendment Watch sends the token nowhere; Hearth push registers it again in each circle.
    override fun onNewToken(token: String) {
        HearthPushEvents.onNewToken?.invoke()
    }
}
