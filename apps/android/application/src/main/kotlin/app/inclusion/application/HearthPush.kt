// Hearth content-free push on Android, the same protocol as the web (apps/web/src/application/
// hearth/push.ts): this device's Cloud Messaging token goes into its circle under a slot only
// members can derive (HMAC of the device id under the alert key), signed with the circle's push-auth
// key (HKDF of the alert key, registered once per circle). Raising an alert writes a signed ping and
// nothing else, and the hearthPing function sends every other device the same generic notice. The
// app then reads and decrypts the change from the mailbox. The infra adapter does the HKDF and
// HMACs (packages/conformance/hearth/push.json).
package app.inclusion.application

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class PushPermission { GRANTED, DENIED, DEFAULT, UNSUPPORTED }

/** What the Family circle screen shows for this device. */
enum class PushStatus { UNAVAILABLE, BLOCKED, OFF, ON }

enum class PushEnableResult { ON, BLOCKED, FAILED }

/** One device's place in one circle, for the push adapter (which derives the push-auth key). */
data class PushCircle(val circle: String, val alertKey: String, val slot: String)

interface PushMessagingPort {
    /** POST_NOTIFICATIONS (Android 13+) and whether notifications are on for the app. */
    fun permission(): PushPermission
    /** This device's Cloud Messaging token, or null; the request is on the privacy ledger. */
    suspend fun token(): String?
}

interface HearthPushStorePort {
    /** circles/{circle}/hearthPushAuth/key = { key, at }, once per circle (create-only). */
    suspend fun ensureAuth(c: PushCircle)
    /** circles/{circle}/hearthPush/{slot} = { token, ts, mac, updatedAt, expireAt }. */
    suspend fun register(c: PushCircle, token: String)
    suspend fun unregister(c: PushCircle)
    /** circles/{circle}/hearthPing/{id} = { slot, ts, mac, at, expireAt }. */
    suspend fun ping(c: PushCircle, id: String)
}

/** The device-wide "alerts when the app is closed" switch (a preference, not health data). */
interface PushSwitchPort {
    var on: Boolean
}

class HearthPushServices(
    val messaging: PushMessagingPort,
    val store: HearthPushStorePort,
    val switch: PushSwitchPort,
)

/** Registration, refresh, pings and removal for the open circle. Injected into HearthController. */
class HearthPush(private val crypto: HearthCryptoPort, private val services: HearthPushServices) {
    private val _on = MutableStateFlow(services.switch.on)
    val on: StateFlow<Boolean> = _on.asStateFlow()
    /** Circle and slot pairs registered since the app started: one refresh each per start. */
    private val refreshed = mutableSetOf<String>()

    fun circle(m: HearthMembership) =
        PushCircle(m.keys.circle, m.keys.alertKey, crypto.docId(m.keys.alertKey, "hearth-push:${m.deviceId}"))

    fun status(): PushStatus = when (services.messaging.permission()) {
        PushPermission.UNSUPPORTED -> PushStatus.UNAVAILABLE
        PushPermission.DENIED -> if (_on.value) PushStatus.BLOCKED else PushStatus.OFF
        PushPermission.DEFAULT -> PushStatus.OFF
        PushPermission.GRANTED -> if (_on.value) PushStatus.ON else PushStatus.OFF
    }

    /** On opening a circle (and after a rekey): register once per app start while push is on. */
    suspend fun sync(m: HearthMembership) {
        if (!_on.value) return
        val c = circle(m)
        val key = "${c.circle}:${c.slot}"
        if (!refreshed.add(key)) return
        runCatching {
            if (services.messaging.permission() != PushPermission.GRANTED) {
                services.store.unregister(c)
                return
            }
            val token = services.messaging.token() ?: return
            services.store.ensureAuth(c)
            services.store.register(c, token)
        }
    }

    /** A new token from Cloud Messaging: register again on the next sync. */
    fun tokenChanged() = refreshed.clear()

    /** After the screen asked for POST_NOTIFICATIONS (the system dialog runs in the UI). */
    suspend fun enable(m: HearthMembership?): PushEnableResult {
        if (services.messaging.permission() != PushPermission.GRANTED) return PushEnableResult.BLOCKED
        val token = runCatching { services.messaging.token() }.getOrNull() ?: return PushEnableResult.FAILED
        services.switch.on = true
        _on.value = true
        if (m != null) {
            val c = circle(m)
            val ok = runCatching { services.store.ensureAuth(c); services.store.register(c, token) }.isSuccess
            if (!ok) return PushEnableResult.FAILED
            refreshed.add("${c.circle}:${c.slot}")
        }
        return PushEnableResult.ON
    }

    suspend fun disable(m: HearthMembership?) {
        services.switch.on = false
        _on.value = false
        if (m != null) runCatching { services.store.unregister(circle(m)) }
        refreshed.clear()
    }

    /** After an alert is published: wake the circle's other devices (never fails the alert). */
    suspend fun ping(m: HearthMembership) {
        runCatching { services.store.ping(circle(m), crypto.randomId()) }
    }

    /** On leaving a circle: take this device's token out of it. */
    suspend fun forget(m: HearthMembership) {
        runCatching { services.store.unregister(circle(m)) }
    }
}
