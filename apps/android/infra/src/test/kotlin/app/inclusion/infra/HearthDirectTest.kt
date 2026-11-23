// The Hearth direct link on Android end to end: two HearthControllers (real crypto, one in-memory
// mailbox) and a fake WebRTC network in place of the library. Signals verify against the roster,
// the certificate seen must be the signed one, and anything else falls back to the mailbox.
package app.inclusion.infra

import app.inclusion.application.DirectLinkPort
import app.inclusion.application.HearthCircle
import app.inclusion.application.HearthController
import app.inclusion.application.HearthMembership
import app.inclusion.application.LedgerEntry
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.PeerHandlers
import app.inclusion.application.PeerLink
import app.inclusion.application.SealedBox
import app.inclusion.application.VaultPort
import app.inclusion.domain.hearth.CircleRole
import app.inclusion.domain.hearth.Direct
import app.inclusion.domain.hearth.DirectStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonElement
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Links in one process pair through their SDPs, open together and pass frames (ledgered first). */
class FakeDirectNetwork(private val ledger: LedgerPort, private val tamper: Boolean = false) : DirectLinkPort {
    override val available = true
    val opened = AtomicInteger()
    private val links = ConcurrentHashMap<Int, Link>()

    private fun hex(n: Int) = (0 until 32).joinToString(":") { "%02X".format((n * 7 + it) % 256) }

    inner class Link(val n: Int, val handlers: PeerHandlers) : PeerLink {
        val fp = "sha-256 ${hex(n)}"
        @Volatile var partner: Link? = null
        private fun sdp() = "v=0\r\na=fingerprint:sha-256 ${hex(n)}\r\na=x-link:$n\r\n"
        override suspend fun createOffer() = sdp()
        override suspend fun createAnswer(offerSdp: String): String {
            val other = links[Regex("a=x-link:(\\d+)").find(offerSdp)!!.groupValues[1].toInt()]!!
            partner = other
            other.partner = this
            return sdp()
        }
        override suspend fun acceptAnswer(answerSdp: String) {
            handlers.onOpen()
            partner?.handlers?.onOpen()
        }
        override suspend fun remoteFingerprint() = if (tamper) "sha-256 ${hex(999)}" else partner?.fp
        override suspend fun send(text: String, sealed: SealedBox, purpose: LedgerPurpose): Boolean {
            val to = partner ?: return false
            ledger.append(NewLedgerEntry(Direct.DIRECT_HOST, purpose, (sealed.ct.size + sealed.iv.size).toLong(), 0, app.inclusion.application.DataClass.ENCRYPTED, true))
            to.handlers.onMessage(text)
            return true
        }
        override fun close() {
            val p = partner ?: return
            partner = null
            if (p.partner === this) { p.partner = null; p.handlers.onClose() }
        }
    }

    override fun open(handlers: PeerHandlers, stun: Boolean): PeerLink {
        val n = opened.incrementAndGet()
        return Link(n, handlers).also { links[n] = it }
    }
}

class ListLedger : LedgerPort {
    val entries = CopyOnWriteArrayList<NewLedgerEntry>()
    override suspend fun append(entry: NewLedgerEntry) { entries += entry }
    override suspend fun list(): List<LedgerEntry> = emptyList()
    override fun subscribe(listener: () -> Unit): () -> Unit = {}
}

class HearthDirectTest {
    private val crypto = HearthCrypto()

    private class Vault : VaultPort {
        val map = ConcurrentHashMap<String, JsonElement>()
        override suspend fun get(key: String) = map[key]
        override suspend fun set(key: String, value: JsonElement) { map[key] = value }
        override suspend fun delete(key: String) { map.remove(key) }
        override suspend fun wipe() = map.clear()
    }

    private val noModel = object : app.inclusion.application.DeviceModelPort {
        override suspend fun availability() = app.inclusion.application.ModelAvailability.UNAVAILABLE
        override suspend fun download(onProgress: (Long) -> Unit) = app.inclusion.application.ModelAvailability.UNAVAILABLE
        override suspend fun readText(prompt: app.inclusion.application.Phi<String>): String = error("no model")
        override suspend fun readImage(prompt: String, image: app.inclusion.application.Phi<Any>): String = error("no model")
    }

    private fun circleOfTwo(mailbox: MemoryMailbox): Pair<HearthMembership, HearthMembership> = runBlocking {
        val c = HearthCircle(crypto, mailbox) { Instant.now() }
        val owner = c.announce(c.create("Rosa", "Rosa's phone"))
        val invite = c.startInvite(owner, CircleRole.caregiver)
        val j = (c.answerInvite(invite.code, "Ana's laptop") as HearthCircle.JoinResult.Ok).joining
        val pending = c.readAnswer(owner, invite, mailbox.list(invite.pairId, "hearthPair"))!!
        val o2 = c.admit(owner, invite, pending)
        o2 to c.readWelcome(j, mailbox.list(invite.pairId, "hearthPair"))!!
    }

    private suspend fun open(m: HearthMembership, mailbox: MemoryMailbox, net: DirectLinkPort, scope: CoroutineScope): HearthController {
        val h = HearthController(crypto, mailbox, noModel, scope, direct = net)
        h.bind(Vault().also { it.map[HearthController.KEY] = HearthController.encode(m) })
        return h
    }

    private suspend fun until(what: String, ok: () -> Boolean) {
        withTimeout(10_000) { while (!ok()) delay(20) }
        assertTrue(ok(), what)
    }

    @Test
    fun `two members online link directly and share over the link as well as the mailbox`() = runBlocking<Unit> {
        val ledger = ListLedger()
        val mailbox = MemoryMailbox(ledger)
        val (owner, ana) = circleOfTwo(mailbox)
        val net = FakeDirectNetwork(ledger)
        val scope = CoroutineScope(Dispatchers.Default + SupervisorJob())
        val a = open(owner, mailbox, net, scope)
        val b = open(ana, mailbox, net, scope)
        until("both direct") { a.ui.value.routes[ana.deviceId] == DirectStatus.DIRECT && b.ui.value.routes[owner.deviceId] == DirectStatus.DIRECT }
        assertTrue(a.publishCircleAlert("TEST", "hearth.alertMsg.test", mapOf("name" to "Rosa")))
        until("the alert arrives") { b.ui.value.alerts.isNotEmpty() }
        val sync = ledger.entries.filter { it.purpose == LedgerPurpose.HEARTH_SYNC }
        assertTrue(sync.any { it.host == Direct.DIRECT_HOST }, "pushed over the link")
        assertTrue(sync.any { it.host != Direct.DIRECT_HOST }, "and kept in the mailbox for offline members")
        val signals = ledger.entries.filter { it.purpose == LedgerPurpose.HEARTH_DIRECT }
        assertTrue(signals.size >= 2 && signals.none { it.carriesPatientData })
        scope.coroutineContext[Job]?.cancel()
    }

    @Test
    fun `a certificate that is not the signed one closes the link, and the mailbox is used`() = runBlocking<Unit> {
        val ledger = ListLedger()
        val mailbox = MemoryMailbox(ledger)
        val (owner, ana) = circleOfTwo(mailbox)
        val net = FakeDirectNetwork(ledger, tamper = true)
        val scope = CoroutineScope(Dispatchers.Default + SupervisorJob())
        val a = open(owner, mailbox, net, scope)
        val b = open(ana, mailbox, net, scope)
        until("a link was tried") { net.opened.get() >= 2 }
        until("both fall back") { a.ui.value.routes[ana.deviceId] == DirectStatus.MAILBOX && b.ui.value.routes[owner.deviceId] == DirectStatus.MAILBOX }
        assertTrue(a.publishCircleAlert("TEST", "hearth.alertMsg.test", mapOf("name" to "Rosa")))
        until("the alert arrives through the mailbox") { b.ui.value.alerts.isNotEmpty() }
        assertTrue(ledger.entries.none { it.host == Direct.DIRECT_HOST })
        scope.coroutineContext[Job]?.cancel()
    }

    @Test
    fun `without WebRTC nothing changes`() = runBlocking<Unit> {
        val ledger = ListLedger()
        val mailbox = MemoryMailbox(ledger)
        val (owner, _) = circleOfTwo(mailbox)
        val none = object : DirectLinkPort {
            override val available = false
            override fun open(handlers: PeerHandlers, stun: Boolean): PeerLink = error("no webrtc")
        }
        val scope = CoroutineScope(Dispatchers.Default + SupervisorJob())
        val a = open(owner, mailbox, none, scope)
        until("the circle opens") { a.ui.value.view.members.size == 2 }
        assertEquals(emptyMap(), a.ui.value.routes)
        assertTrue(ledger.entries.none { it.purpose == LedgerPurpose.HEARTH_DIRECT })
        scope.coroutineContext[Job]?.cancel()
    }
}
