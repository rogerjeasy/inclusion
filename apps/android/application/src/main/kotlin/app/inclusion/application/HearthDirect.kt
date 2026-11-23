// Hearth direct link on Android (the WebRTC fast path), the same protocol as the web
// (apps/web/src/application/hearth/direct.ts, vectors in packages/conformance/hearth/direct.json).
//
// Trust is exactly the mailbox's: every signal is an ordinary inbox message, signed by its writer
// and sealed to the recipient's roster key, acted on only when the writer's roster signing key
// verifies it. The signed offer and answer carry the DTLS fingerprint; the SDP must state exactly
// that one, and once the channel opens the certificate WebRTC saw must match it, or the link
// closes. Frames on the channel are mailbox items as they are (still sealed and signed). Public
// STUN only, no TURN: with no direct path, nothing changes and the mailbox is used.
package app.inclusion.application

import app.inclusion.domain.hearth.Direct
import app.inclusion.domain.hearth.DirectFrame
import app.inclusion.domain.hearth.DirectRoute
import app.inclusion.domain.hearth.DirectSignal
import app.inclusion.domain.hearth.DirectStatus
import app.inclusion.domain.hearth.Envelope
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

// ---------- ports (infra: a WebRTC library) ----------

interface PeerHandlers {
    fun onOpen()
    fun onClose()
    fun onMessage(text: String)
}

interface PeerLink {
    /** The offer SDP after ICE gathering: every candidate is inside it (no trickle). */
    suspend fun createOffer(): String
    suspend fun createAnswer(offerSdp: String): String
    suspend fun acceptAnswer(answerSdp: String)
    /** The remote DTLS certificate's SHA-256 fingerprint as seen on the wire, when reported. */
    suspend fun remoteFingerprint(): String?
    /** Records the frame on the ledger (ciphertext, its real size), then sends it. False when not open. */
    suspend fun send(text: String, sealed: SealedBox, purpose: LedgerPurpose): Boolean
    fun close()
}

interface DirectLinkPort {
    /** False without WebRTC: the mailbox is always used. */
    val available: Boolean
    /** [stun]: ask the public STUN server for this device's address (false: local addresses only). */
    fun open(handlers: PeerHandlers, stun: Boolean): PeerLink
}

// ---------- the hub ----------

class DirectHub(
    private val crypto: HearthCryptoPort,
    private val base: CircleMailboxPort,
    private val now: () -> Instant,
    private val scope: CoroutineScope,
    private val port: DirectLinkPort,
    private val membership: () -> HearthMembership?,
    private val members: () -> Map<String, MemberInfo>,
    private val stun: Boolean = true,
    private val onStatus: (Map<String, DirectStatus>) -> Unit = {},
) {
    private class Peer(val deviceId: String, val pub: String, val sig: String, val rk: String) {
        @Volatile var link: PeerLink? = null
        @Volatile var sid: String? = null
        @Volatile var remoteFp: String? = null
        @Volatile var status = DirectStatus.MAILBOX
        var lastTry = 0L
        var lastSignal: String? = null
        var timer: Job? = null
    }

    private class Watcher(val circle: String, val box: String, val rk: String?, val emit: () -> Unit)

    private val lock = Mutex()
    private val peers = ConcurrentHashMap<String, Peer>()
    /** Items that came over a link: "circle/box" → id → (item, peer). */
    private val overlay = ConcurrentHashMap<String, ConcurrentHashMap<String, Pair<MailItem, String>>>()
    private val watchers = CopyOnWriteArrayList<Watcher>()
    private val handled = mutableSetOf<String>()
    @Volatile private var circle: String? = null
    @Volatile private var myRk: String? = null
    private var unwatch: (() -> Unit)? = null
    @Volatile private var lastInbox: List<MailItem> = emptyList()

    fun status(): Map<String, DirectStatus> = peers.values.associate { it.deviceId to it.status }

    fun routeTo(deviceId: String, box: String): DirectRoute {
        val p = peers[deviceId]
        val member = members()[deviceId]
        return Direct.route(p?.status == DirectStatus.DIRECT && p.link != null, p?.status == DirectStatus.DIRECT,
            member != null && p != null && member.pub == p.pub, box in Direct.BOXES)
    }

    /** Call on every verified view: links to new members, drops removed ones, follows rekeys. */
    suspend fun sync() = lock.withLock {
        if (!port.available) return@withLock
        val m = membership()
        if (m == null) { resetLocked(); return@withLock }
        if (m.keys.circle != circle) moveTo(m)
        val roster = members()
        for ((id, p) in peers.toMap()) {
            val now = roster[id]
            if (now == null || now.pub != p.pub || now.sig != p.sig) drop(id)
        }
        for ((id, info) in roster) {
            if (id == m.deviceId || peers.containsKey(id)) continue
            peers[id] = Peer(id, info.pub, info.sig, crypto.keyId(info.pub))
            report()
            runCatching { reach(m, id) }
        }
        readSignals(m, lastInbox)
    }

    /** Sign-out, a workspace switch or leaving: every link closes. */
    suspend fun reset() = lock.withLock { resetLocked() }

    private fun resetLocked() {
        unwatch?.invoke()
        unwatch = null
        circle = null
        for (id in peers.keys.toList()) drop(id)
        overlay.clear()
        handled.clear()
        lastInbox = emptyList()
    }

    // ---------- signalling ----------

    private fun moveTo(m: HearthMembership) {
        resetLocked()
        val c = m.keys.circle
        circle = c
        val rk = crypto.keyId(m.device.pub)
        myRk = rk
        unwatch = base.watch(c, "hearthInbox", rk) { items ->
            if (c != circle) return@watch
            lastInbox = items
            scope.launch { lock.withLock { membership()?.takeIf { it.keys.circle == c }?.let { readSignals(it, items) } } }
        }
    }

    private suspend fun reach(m: HearthMembership, id: String) {
        val p = peers[id] ?: return
        if (p.status != DirectStatus.MAILBOX) return
        val t = now().toEpochMilli()
        if (p.lastTry != 0L && t - p.lastTry < Direct.RETRY_MS) return
        p.lastTry = t
        if (Direct.role(m.deviceId, id) == "OFFER") offer(m, p) else signal(m, p, "rtc-hello", crypto.randomId(), null)
    }

    private suspend fun offer(m: HearthMembership, p: Peer) {
        resetPeer(p)
        val sid = crypto.randomId()
        val link = runCatching { openLink(p, sid) }.getOrElse { fail(p, null); return }
        try {
            val sdp = link.createOffer()
            if (p.link !== link) return
            signal(m, p, "rtc-offer", sid, sdp)
        } catch (e: Exception) {
            fail(p, link)
        }
    }

    private fun iso() = now().toString().let { if (it.length == 20) it.replace("Z", ".000Z") else it.substring(0, 23) + "Z" }

    private fun signed(m: HearthMembership, aad: String, value: JsonElement): JsonElement {
        val text = value.toString()
        return buildJsonObject { put("m", text); put("s", crypto.sign(m.device.sigPriv, Envelope.signingInput(aad, text))) }
    }

    private suspend fun signal(m: HearthMembership, p: Peer, t: String, sid: String, sdp: String?) {
        val fp = sdp?.let { Direct.sdpFingerprint(it) ?: error("fingerprint") }
        val msg = Direct.encodeSignal(DirectSignal(t, sid, m.device.pub, p.deviceId, iso(), sdp, fp))
        val id = crypto.randomId()
        val aad = Envelope.inboxAad(m.keys.circle, id)
        val sealed = crypto.sealTo(p.pub, aad, signed(m, aad, msg))
        p.lastSignal?.let { old -> runCatching { base.remove(m.keys.circle, "hearthInbox", old) } }
        p.lastSignal = id
        base.put(m.keys.circle, "hearthInbox", id, sealed, Envelope.FORMAT, p.rk, LedgerPurpose.HEARTH_DIRECT)
    }

    /** Signals addressed to this device, each acted on once, only when the writer's roster key verifies. */
    private suspend fun readSignals(m: HearthMembership, items: List<MailItem>) {
        val roster = members()
        for (it in items) {
            if (it.id in handled || m.keys.circle != circle) continue
            val aad = Envelope.inboxAad(m.keys.circle, it.id)
            val s = runCatching { Envelope.parseSigned(crypto.openWith(m.device.priv, aad, it.box)) }.getOrNull() ?: continue
            val raw = Envelope.parseJson(s.m)
            if (!Direct.isSignal(raw)) continue // a relay message: the circle reads it
            val peek = Direct.parseSignal(raw)
            val sender = peek?.let { pk -> roster.entries.firstOrNull { e -> e.value.pub == pk.from } }
            // Not yet in the verified roster: read again when it arrives (or the TTL deletes it).
            if (peek != null && sender == null && Direct.fresh(peek.at, now().toEpochMilli())) continue
            handled += it.id
            runCatching { base.remove(m.keys.circle, "hearthInbox", it.id) }
            if (peek == null || sender == null) continue
            val ok = if (crypto.verify(sender.value.sig, Envelope.signingInput(aad, s.m), s.s)) Envelope.parseJson(s.m) else null
            val sig = Direct.parseSignal(ok) ?: continue
            if (sig.to != m.deviceId || !Direct.fresh(sig.at, now().toEpochMilli())) continue
            onSignal(m, sender.key, sig)
        }
    }

    private suspend fun onSignal(m: HearthMembership, from: String, s: DirectSignal) {
        val p = peers[from] ?: return
        if (s.from != p.pub) return
        val role = Direct.role(m.deviceId, from)
        when (s.t) {
            "rtc-hello" -> if (role == "OFFER") {
                p.lastTry = now().toEpochMilli()
                offer(m, p)
            }
            "rtc-offer" -> {
                val sdp = s.sdp
                if (role != "ANSWER" || sdp == null || s.fp == null) return
                resetPeer(p)
                val link = runCatching { openLink(p, s.sid) }.getOrElse { fail(p, null); return }
                p.remoteFp = s.fp
                try {
                    val answer = link.createAnswer(sdp)
                    if (p.link !== link) return
                    signal(m, p, "rtc-answer", s.sid, answer)
                } catch (e: Exception) {
                    fail(p, link)
                }
            }
            "rtc-answer" -> {
                val link = p.link
                val sdp = s.sdp
                if (role != "OFFER" || sdp == null || s.fp == null || link == null || p.sid != s.sid) return
                p.remoteFp = s.fp
                try { link.acceptAnswer(sdp) } catch (e: Exception) { fail(p, link) }
            }
            "rtc-bye" -> if (p.sid == s.sid) fail(p, p.link)
        }
    }

    // ---------- links ----------

    private fun openLink(p: Peer, sid: String): PeerLink {
        val holder = arrayOfNulls<PeerLink>(1)
        val link = port.open(object : PeerHandlers {
            override fun onOpen() { scope.launch { lock.withLock { holder[0]?.let { opened(p, it) } } } }
            override fun onClose() { scope.launch { lock.withLock { holder[0]?.let { if (p.link === it) fail(p, it) } } } }
            override fun onMessage(text: String) { if (p.link === holder[0] && p.status == DirectStatus.DIRECT) received(p, text) }
        }, stun)
        holder[0] = link
        p.link = link
        p.sid = sid
        p.status = DirectStatus.CONNECTING
        p.timer = scope.launch {
            delay(Direct.CONNECT_TIMEOUT_MS)
            lock.withLock { if (p.link === link && p.status != DirectStatus.DIRECT) fail(p, link) }
        }
        report()
        return link
    }

    /** Open: the certificate on the wire must be the one in the peer's signed signal. */
    private suspend fun opened(p: Peer, link: PeerLink) {
        if (p.link !== link) return
        val seen = runCatching { link.remoteFingerprint() }.getOrNull()
        if (p.link !== link) return
        val fp = p.remoteFp
        if (fp == null || (seen != null && seen != fp)) { fail(p, link); return }
        p.timer?.cancel()
        p.timer = null
        p.status = DirectStatus.DIRECT
        p.lastSignal = null
        report()
    }

    private fun received(p: Peer, text: String) {
        val f = Direct.parseFrame(Envelope.parseJson(text)) ?: return
        if (f.circle != circle) return
        if (f.box == "hearthInbox" && f.rk != myRk) return
        val ct = Direct.fromBase64Url(f.ct) ?: return
        val iv = Direct.fromBase64Url(f.iv) ?: return
        val key = "${f.circle}/${f.box}"
        overlay.getOrPut(key) { ConcurrentHashMap() }[f.id] = MailItem(f.id, SealedBox(ct, iv), f.ev, f.rk) to p.deviceId
        notify(f.circle, f.box)
    }

    private suspend fun sendFrame(p: Peer, circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose): Boolean {
        val link = p.link ?: return false
        val text = Direct.encodeFrame(DirectFrame(circle, box, id, v, rk, Direct.toBase64Url(sealed.ct), Direct.toBase64Url(sealed.iv)))
        return runCatching { link.send(text, sealed, purpose) }.getOrDefault(false)
    }

    private fun resetPeer(p: Peer) {
        p.timer?.cancel()
        p.timer = null
        p.link?.close()
        p.link = null
        p.sid = null
        p.remoteFp = null
    }

    private fun fail(p: Peer, link: PeerLink?) {
        if (link != null && p.link !== link) { link.close(); return }
        val was = p.status
        resetPeer(p)
        p.status = DirectStatus.MAILBOX
        p.lastTry = now().toEpochMilli()
        dropOverlay(p.deviceId)
        if (was != DirectStatus.MAILBOX) report()
    }

    private fun drop(id: String) {
        val p = peers.remove(id) ?: return
        resetPeer(p)
        dropOverlay(id)
        report()
    }

    private fun dropOverlay(peer: String) {
        for ((key, map) in overlay) {
            if (map.entries.removeIf { it.value.second == peer }) {
                val (c, b) = key.split("/", limit = 2)
                notify(c, b)
            }
        }
    }

    private fun report() = onStatus(status())

    private fun notify(circle: String, box: String) = watchers.filter { it.circle == circle && it.box == box }.forEach { it.emit() }

    private fun overlayItems(circle: String, box: String, rk: String?): List<MailItem> =
        overlay["$circle/$box"]?.values?.map { it.first }?.filter { rk == null || it.rk == rk }.orEmpty()

    private fun merge(baseItems: List<MailItem>, circle: String, box: String, rk: String?): List<MailItem> {
        val direct = overlayItems(circle, box, rk)
        val ids = direct.map { it.id }.toSet()
        return baseItems.filter { it.id !in ids } + direct
    }

    // ---------- the mailbox the circle uses ----------

    val mailbox: CircleMailboxPort = object : CircleMailboxPort {
        override val host: String get() = base.host

        override suspend fun put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) {
            val linked = peers.values.filter { circle == this@DirectHub.circle && routeTo(it.deviceId, box) == DirectRoute.DIRECT }
            if (box == "hearthInbox" && rk != null && purpose != LedgerPurpose.HEARTH_DIRECT) {
                // Addressed to one device: direct only, when that device is linked.
                val p = linked.firstOrNull { it.rk == rk }
                if (p != null && sendFrame(p, circle, box, id, sealed, v, rk, purpose ?: LedgerPurpose.HEARTH_RELAY_REQUEST)) return
                return base.put(circle, box, id, sealed, v, rk, purpose)
            }
            // Shared documents: the mailbox keeps the copy for offline members; linked ones get it at once.
            base.put(circle, box, id, sealed, v, rk, purpose)
            if (box == "hearthDocs") for (p in linked) sendFrame(p, circle, box, id, sealed, v, null, purpose ?: LedgerPurpose.HEARTH_SYNC)
        }

        override suspend fun get(circle: String, box: String, id: String) = overlay["$circle/$box"]?.get(id)?.first ?: base.get(circle, box, id)

        override suspend fun list(circle: String, box: String, rk: String?) = merge(base.list(circle, box, rk), circle, box, rk)

        override suspend fun remove(circle: String, box: String, id: String) {
            if (overlay["$circle/$box"]?.remove(id) != null) { notify(circle, box); return }
            base.remove(circle, box, id)
        }

        override fun watch(circle: String, box: String, rk: String?, onItems: (List<MailItem>) -> Unit): () -> Unit {
            var baseItems: List<MailItem> = emptyList()
            val w = Watcher(circle, box, rk) { onItems(merge(baseItems, circle, box, rk)) }
            watchers += w
            val stop = base.watch(circle, box, rk) { items -> baseItems = items; w.emit() }
            return { stop(); watchers -= w }
        }
    }
}
