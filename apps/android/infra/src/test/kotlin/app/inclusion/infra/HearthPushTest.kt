// Hearth push on Android: the shared formats (packages/conformance/hearth/push.json, the same the
// web and the hearthPing function check), then the controller's hooks with fakes: a registration
// when a circle opens with push on, a signed ping per alert, removal on leave.
package app.inclusion.infra

import app.inclusion.application.HearthController
import app.inclusion.application.HearthCircle
import app.inclusion.application.HearthPush
import app.inclusion.application.HearthPushServices
import app.inclusion.application.HearthPushStorePort
import app.inclusion.application.PushCircle
import app.inclusion.application.PushEnableResult
import app.inclusion.application.PushMessagingPort
import app.inclusion.application.PushPermission
import app.inclusion.application.PushStatus
import app.inclusion.application.PushSwitchPort
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import java.io.File
import java.time.Instant
import java.util.Collections
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class HearthPushTest {
    private val crypto = HearthCrypto()

    private val v: JsonObject by lazy {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null && !File(dir, "packages/conformance/hearth").isDirectory) dir = dir.parentFile
        Json.parseToJsonElement(File(dir, "packages/conformance/hearth/push.json").readText()).jsonObject
    }
    private fun s(o: JsonObject, k: String) = o[k]!!.jsonPrimitive.content

    @Test
    fun `derives the push-auth key, slot and MACs the web and the server derive`() {
        val key = HearthPushCrypto.pushAuthKey(s(v, "alertKey"))
        assertEquals(s(v, "pushAuthKey"), key)
        assertEquals(s(v, "slot"), crypto.docId(s(v, "alertKey"), s(v, "slotLabel")))
        val r = v["registration"]!!.jsonObject
        assertEquals(s(r, "tokenHash"), HearthPushCrypto.tokenHash(s(r, "token")))
        assertEquals(s(r, "mac"), HearthPushCrypto.registrationMac(key, s(v, "slot"), s(r, "token"), r["ts"]!!.jsonPrimitive.long))
        for (p in v["pings"]!!.jsonArray.map { it.jsonObject })
            assertEquals(s(p, "mac"), HearthPushCrypto.pingMac(key, s(p, "pingId"), s(v, "slot"), p["ts"]!!.jsonPrimitive.long))
    }

    private class Fakes(var permission: PushPermission = PushPermission.GRANTED, on: Boolean = false) {
        val auth: MutableList<PushCircle> = Collections.synchronizedList(mutableListOf())
        val registered: MutableList<PushCircle> = Collections.synchronizedList(mutableListOf())
        val unregistered: MutableList<PushCircle> = Collections.synchronizedList(mutableListOf())
        val pings: MutableList<PushCircle> = Collections.synchronizedList(mutableListOf())
        val switch = object : PushSwitchPort { override var on = on }
        val services = HearthPushServices(
            object : PushMessagingPort {
                override fun permission() = permission
                override suspend fun token() = if (permission == PushPermission.GRANTED) "fcm-token_0123456789:abcdef" else null
            },
            object : HearthPushStorePort {
                override suspend fun ensureAuth(c: PushCircle) { auth += c }
                override suspend fun register(c: PushCircle, token: String) { registered += c }
                override suspend fun unregister(c: PushCircle) { unregistered += c }
                override suspend fun ping(c: PushCircle, id: String) { pings += c }
            },
            switch,
        )
    }

    private val noModel = object : app.inclusion.application.DeviceModelPort {
        override suspend fun availability() = app.inclusion.application.ModelAvailability.UNAVAILABLE
        override suspend fun download(onProgress: (Long) -> Unit) = app.inclusion.application.ModelAvailability.UNAVAILABLE
        override suspend fun readText(prompt: app.inclusion.application.Phi<String>): String = error("no model")
        override suspend fun readImage(prompt: String, image: app.inclusion.application.Phi<Any>): String = error("no model")
    }

    private class Vault : app.inclusion.application.VaultPort {
        val map = java.util.concurrent.ConcurrentHashMap<String, kotlinx.serialization.json.JsonElement>()
        override suspend fun get(key: String) = map[key]
        override suspend fun set(key: String, value: kotlinx.serialization.json.JsonElement) { map[key] = value }
        override suspend fun delete(key: String) { map.remove(key) }
        override suspend fun wipe() = map.clear()
    }

    @Test
    fun `status follows the permission and the switch, and enabling registers this circle`() = runBlocking {
        val f = Fakes(PushPermission.DEFAULT)
        val push = HearthPush(crypto, f.services)
        val m = HearthCircle(crypto, MemoryMailbox()) { Instant.now() }.create("Rosa", "Rosa's phone")
        assertEquals(PushStatus.OFF, push.status())
        assertEquals(PushEnableResult.BLOCKED, push.enable(m))
        f.permission = PushPermission.GRANTED
        assertEquals(PushEnableResult.ON, push.enable(m))
        assertEquals(PushStatus.ON, push.status())
        assertTrue(f.switch.on)
        val c = push.circle(m)
        assertEquals(listOf(c), f.registered)
        assertEquals(listOf(c), f.auth)
        assertEquals(crypto.docId(m.keys.alertKey, "hearth-push:${m.deviceId}"), c.slot)
        f.permission = PushPermission.DENIED
        assertEquals(PushStatus.BLOCKED, push.status())
        push.disable(m)
        assertEquals(listOf(c), f.unregistered)
        assertEquals(PushStatus.OFF, push.status())
        f.permission = PushPermission.UNSUPPORTED
        assertEquals(PushStatus.UNAVAILABLE, push.status())
    }

    @Test
    fun `the controller registers on open, pings on an alert and forgets on leave`() = runBlocking<Unit> {
        val f = Fakes(on = true)
        val push = HearthPush(crypto, f.services)
        val mailbox = MemoryMailbox()
        val scope = CoroutineScope(Dispatchers.Default + SupervisorJob())
        val hearth = HearthController(crypto, mailbox, noModel, scope, push = push)
        hearth.bind(Vault())
        hearth.create("Rosa", "Rosa's phone")
        val m = hearth.ui.value.membership!!
        val c = push.circle(m)
        delay(300)
        assertEquals(listOf(c), f.registered)
        assertTrue(hearth.publishCircleAlert("TEST", "hearth.alertMsg.test", mapOf("name" to "Rosa")))
        delay(300)
        assertEquals(listOf(c), f.pings)
        hearth.leave()
        assertEquals(listOf(c), f.unregistered)
        scope.coroutineContext[Job]?.cancel()
    }

    @Test
    fun `nothing registers while push is off`() = runBlocking<Unit> {
        val f = Fakes(on = false)
        val scope = CoroutineScope(Dispatchers.Default + SupervisorJob())
        val hearth = HearthController(crypto, MemoryMailbox(), noModel, scope, push = HearthPush(crypto, f.services))
        hearth.bind(Vault())
        hearth.create("Rosa", "Rosa's phone")
        delay(300)
        assertEquals(emptyList(), f.registered)
        scope.coroutineContext[Job]?.cancel()
    }
}
