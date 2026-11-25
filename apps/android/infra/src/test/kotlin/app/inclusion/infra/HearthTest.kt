// Hearth on Android: the shared crypto vectors (what the web sealed and signed, Android opens and
// verifies, byte for byte), then the protocol end to end over a memory mailbox: pairing with the
// same SAS on both sides, owner-signed roster, forged rekeys and documents refused, the relay.
package app.inclusion.infra

import app.inclusion.application.HearthCircle
import app.inclusion.application.HearthMembership
import app.inclusion.application.MailItem
import app.inclusion.application.SealedBox
import app.inclusion.domain.hearth.CircleRole
import app.inclusion.domain.hearth.DocKind
import app.inclusion.domain.hearth.Envelope
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.File
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class HearthTest {
    private val crypto = HearthCrypto()

    private val vectors: JsonObject by lazy {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null && !File(dir, "packages/conformance/hearth").isDirectory) dir = dir.parentFile
        Json.parseToJsonElement(File(dir, "packages/conformance/hearth/crypto.json").readText()).jsonObject
    }
    private fun s(o: JsonObject, k: String) = o[k]!!.jsonPrimitive.content
    private fun o(k: String) = vectors[k]!!.jsonObject

    @Test
    fun `derives what the web derives`() {
        val pk = o("pairKeys")
        assertEquals(s(pk, "pairId") to s(pk, "key"), crypto.pairKeys(s(pk, "code")))
        assertEquals(s(o("keyId"), "keyId"), crypto.keyId(s(o("keyId"), "pub")))
        val sas = o("sas")
        val owner = sas["owner"]!!.jsonObject
        val joiner = sas["joiner"]!!.jsonObject
        assertEquals(s(sas, "sas"), crypto.sas(s(sas, "pairId"), s(owner, "pub"), s(owner, "sig"), s(joiner, "pub"), s(joiner, "sig")))
        assertEquals(s(o("docId"), "docId"), crypto.docId(s(o("docId"), "alertKey"), s(o("docId"), "label")))
    }

    @Test
    fun `opens the web's boxes and checks its signatures`() {
        val seal = o("seal")
        assertEquals(seal["plaintext"], crypto.open(s(seal, "key"), s(seal, "aad"), SealedBox(Sealing.fromB64url(s(seal, "ct")), Sealing.fromB64url(s(seal, "iv")))))
        val to = o("sealTo")
        val jwk = to["recipientPrivateJwk"]!!.jsonObject
        assertEquals(to["plaintext"], crypto.openWith(jwk, s(to, "aad"), SealedBox(Sealing.fromB64url(s(to, "ct")), Sealing.fromB64url(s(to, "iv")))))
        for (sig in vectors["signatures"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(sig["valid"]!!.jsonPrimitive.boolean, crypto.verify(s(sig, "sigPub"), Envelope.signingInput(s(sig, "aad"), s(sig, "m")), s(sig, "s")), s(sig, "name"))
        }
    }

    @Test
    fun `round-trips its own boxes and signatures`() {
        val k = crypto.newDeviceKey()
        val box = crypto.sealTo(k.pub, "aad", JsonPrimitive("hi"))
        assertEquals(JsonPrimitive("hi"), crypto.openWith(k.priv, "aad", box))
        val sig = crypto.sign(k.sigPriv, "text")
        assertEquals(86, sig.length)
        assertTrue(crypto.verify(k.sigPub, "text", sig))
        assertFalse(crypto.verify(k.sigPub, "other", sig))
    }

    private fun circle(mailbox: MemoryMailbox) = HearthCircle(crypto, mailbox) { Instant.now() }

    private fun pair(c: HearthCircle, mailbox: MemoryMailbox, owner: HearthMembership, role: CircleRole, name: String): Pair<HearthMembership, HearthMembership> = runBlocking {
        val invite = c.startInvite(owner, role)
        val j = (c.answerInvite(invite.code, name) as HearthCircle.JoinResult.Ok).joining
        val pending = c.readAnswer(owner, invite, mailbox.list(invite.pairId, "hearthPair"))!!
        assertEquals(pending.sas, j.sas)
        val o2 = c.admit(owner, invite, pending)
        val member = c.readWelcome(j, mailbox.list(invite.pairId, "hearthPair"))!!
        o2 to member
    }

    @Test
    fun `pairs, shares under the owner-signed roster, and refuses forgeries`() = runBlocking {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        var owner = c.announce(c.create("Rosa", "Rosa's phone"))
        val (o2, ana) = pair(c, mailbox, owner, CircleRole.caregiver, "Ana's laptop")
        owner = c.publish(o2, DocKind.facts, mapOf("ecog" to buildJsonObject { put("value", 1) }))
        val view = c.readView(ana, mailbox.list(owner.keys.circle, "hearthDocs"))
        assertEquals(CircleRole.caregiver, view.members[ana.deviceId]?.role)
        assertEquals(buildJsonObject { put("value", 1) }, view.merged[DocKind.facts]?.get("ecog")?.v)

        // A forged rekey signed by Ana (not the pinned owner) is refused.
        val docId = crypto.randomId()
        val aad = Envelope.keysAad(owner.keys.circle, docId)
        val rekey = buildJsonObject {
            put("t", "rekey"); put("v", 1); put("from", owner.keys.circle); put("circle", crypto.randomId()); put("epoch", 2)
            put("role", "caregiver"); put("alertKey", crypto.newSecret()); put("fullKey", crypto.newSecret())
            put("owner", owner.deviceId); put("ownerSig", owner.keys.ownerSig); put("name", "Rosa")
        }
        val m = rekey.toString()
        val forged = buildJsonObject { put("m", m); put("s", crypto.sign(ana.device.sigPriv, Envelope.signingInput(aad, m))) }
        assertNull(c.applyRekey(ana, listOf(MailItem(docId, crypto.sealTo(ana.device.pub, aad, forged), 1))))

        // A real rotation: Ana moves only under the owner's signature, and waits for the roster.
        val rotated = c.revoke(owner, "nobody", emptyList())
        val moved = c.applyRekey(ana, mailbox.list(owner.keys.circle, "hearthKeys", crypto.keyId(ana.device.pub)))
        assertNotNull(moved)
        assertTrue(moved.awaitingRoster)
        assertEquals(rotated.keys.circle, moved.keys.circle)
        assertTrue(c.rosterListsMe(moved, c.readView(moved, mailbox.list(rotated.keys.circle, "hearthDocs"))))
    }

    private class Vault(private val slowMs: Long = 0) : app.inclusion.application.VaultPort {
        val map = java.util.concurrent.ConcurrentHashMap<String, kotlinx.serialization.json.JsonElement>()
        override suspend fun get(key: String): kotlinx.serialization.json.JsonElement? { kotlinx.coroutines.delay(slowMs); return map[key] }
        override suspend fun set(key: String, value: kotlinx.serialization.json.JsonElement) { map[key] = value }
        override suspend fun delete(key: String) { map.remove(key) }
        override suspend fun wipe() = map.clear()
    }

    private val noModel = object : app.inclusion.application.DeviceModelPort {
        override suspend fun availability() = app.inclusion.application.ModelAvailability.UNAVAILABLE
        override suspend fun download(onProgress: (Long) -> Unit) = app.inclusion.application.ModelAvailability.UNAVAILABLE
        override suspend fun readText(prompt: app.inclusion.application.Phi<String>): String = error("no model")
        override suspend fun readImage(prompt: String, image: app.inclusion.application.Phi<Any>): String = error("no model")
    }

    @Test
    fun `switching workspace mid-pairing saves the welcome into neither vault`() = runBlocking<Unit> {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        var owner = c.announce(c.create("Rosa", "Rosa's phone"))
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default + kotlinx.coroutines.SupervisorJob())
        val hearth = app.inclusion.application.HearthController(crypto, mailbox, noModel, scope)
        val a = Vault()
        val b = Vault()
        hearth.bind(a)
        val invite = c.startInvite(owner, CircleRole.caregiver)
        assertNull(hearth.join(invite.code, "Ana's laptop"))
        hearth.confirmJoin()
        // The person opens another profile before the owner lets this device in.
        hearth.bind(b)
        val pending = c.readAnswer(owner, invite, mailbox.list(invite.pairId, "hearthPair"))!!
        owner = c.admit(owner, invite, pending)
        kotlinx.coroutines.delay(300)
        assertNull(a.map[app.inclusion.application.HearthController.KEY])
        assertNull(b.map[app.inclusion.application.HearthController.KEY])
        assertNull(hearth.ui.value.membership)
        scope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
    }

    @Test
    fun `concurrent binds, the latest workspace wins and an older one's circle never shows`() = runBlocking<Unit> {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default + kotlinx.coroutines.SupervisorJob())
        val hearth = app.inclusion.application.HearthController(crypto, mailbox, noModel, scope)
        // a's vault is slow to open: the person switches to b while a is still loading.
        val a = Vault(slowMs = 200).also { it.map[app.inclusion.application.HearthController.KEY] = app.inclusion.application.HearthController.encode(c.create("Rosa", "Phone")) }
        val b = Vault()
        val first = scope.launch { hearth.bind(a) }
        kotlinx.coroutines.delay(50)
        val second = scope.launch { hearth.bind(b) }
        first.join(); second.join()
        // b was bound last: no circle is open, and a create now lands in b only.
        assertNull(hearth.ui.value.membership)
        val before = a.map[app.inclusion.application.HearthController.KEY]
        hearth.create("Mei", "Tablet")
        assertEquals(before, a.map[app.inclusion.application.HearthController.KEY])
        assertNotNull(b.map[app.inclusion.application.HearthController.KEY])
        scope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
    }

    /** Waits (up to 5 s) for [ok]; the controller syncs on its own coroutines. */
    private suspend fun until(ok: () -> Boolean) {
        repeat(250) { if (ok()) return; kotlinx.coroutines.delay(20) }
        assertTrue(ok(), "timed out")
    }

    private val snapshot = app.inclusion.application.HearthSnapshot(
        facts = mapOf("ecog" to buildJsonObject { put("value", 1) }),
        results = mapOf("NCT01234567" to JsonPrimitive("POSSIBLE_MATCH")),
        screening = buildJsonObject {
            put("at", "2026-11-21T10:00:00.000Z"); put("trials", 7); put("possible", 1); put("conversation", 0); put("unknown", 2); put("rung", "THIS_DEVICE")
        },
    )

    @Test
    fun `the owner shares facts, results and the screening, only into the bound workspace's circle`() = runBlocking<Unit> {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default + kotlinx.coroutines.SupervisorJob())
        val owner = app.inclusion.application.HearthController(crypto, mailbox, noModel, scope)
        val a = Vault()
        owner.bind(a)
        owner.create("Rosa", "Rosa's phone")
        // A snapshot from another workspace never lands in this circle.
        owner.share(snapshot, Vault())
        assertNull(owner.ui.value.membership!!.own[DocKind.facts])
        owner.share(snapshot, a)
        val m = owner.ui.value.membership!!
        val (_, ana) = pair(c, mailbox, m, CircleRole.caregiver, "Ana's phone")
        val view = c.readView(ana, mailbox.list(m.keys.circle, "hearthDocs"))
        val shared = app.inclusion.application.HearthShare.shared(view)
        assertEquals(setOf("ecog"), shared.facts.keys)
        assertEquals(mapOf("NCT01234567" to "POSSIBLE_MATCH"), shared.results)
        assertEquals(7, shared.screening?.trials)
        // Unchanged: nothing is published again. A trial that is gone becomes a tombstone.
        val before = owner.ui.value.membership
        owner.share(snapshot, a)
        assertTrue(before === owner.ui.value.membership)
        owner.share(snapshot.copy(results = emptyMap()), a)
        val after = c.readView(ana, mailbox.list(m.keys.circle, "hearthDocs"))
        assertTrue(app.inclusion.application.HearthShare.shared(after).results.isEmpty())
        // Daily Pulse: one day, its level and worst ratings.
        owner.sharePulse(mapOf("2026-11-15" to buildJsonObject { put("level", "AMBER"); put("worst", buildJsonObject { put("pain", 2) }) }), a)
        val pulse = app.inclusion.application.HearthShare.shared(c.readView(ana, mailbox.list(m.keys.circle, "hearthDocs"))).pulse
        assertEquals(listOf(app.inclusion.application.HearthPulseDay("2026-11-15", "AMBER", mapOf("pain" to 2), null)), pulse)
        scope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
    }

    @Test
    fun `the owner's switches withdraw what was shared, keep alerts, and share again when back on`() = runBlocking<Unit> {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default + kotlinx.coroutines.SupervisorJob())
        val owner = app.inclusion.application.HearthController(crypto, mailbox, noModel, scope)
        val a = Vault()
        owner.bind(a)
        owner.create("Rosa", "Rosa's phone")
        val day = mapOf("2026-11-15" to buildJsonObject { put("level", "AMBER"); put("worst", buildJsonObject { put("pain", 2) }) })
        owner.share(snapshot, a)
        owner.sharePulse(day, a)
        owner.publishCircleAlert("RED_FLAG", "hearth.alertMsg.redFlag", emptyMap())
        val (_, ana) = pair(c, mailbox, owner.ui.value.membership!!, CircleRole.caregiver, "Ana's phone")
        val circleId = owner.ui.value.membership!!.keys.circle
        suspend fun anaSees() = app.inclusion.application.HearthShare.shared(c.readView(ana, mailbox.list(circleId, "hearthDocs")))
        suspend fun anaAlerts() = c.readView(ana, mailbox.list(circleId, "hearthDocs")).merged[DocKind.alerts].orEmpty()

        owner.setSharing(records = false)
        var seen = anaSees()
        assertEquals(app.inclusion.application.HearthSharing(records = false, pulse = true), seen.sharing)
        assertTrue(seen.facts.isEmpty() && seen.results.isEmpty())
        assertNull(seen.screening)
        assertEquals(1, seen.pulse.size)
        assertEquals(1, anaAlerts().size)
        // While off, sharing publishes nothing, and the vault keeps the switch.
        owner.share(snapshot, a)
        assertTrue(anaSees().facts.isEmpty())
        assertFalse(app.inclusion.application.HearthController.decode(a.map[app.inclusion.application.HearthController.KEY]!!.jsonObject).share)

        owner.setSharing(pulse = false)
        seen = anaSees()
        assertEquals(app.inclusion.application.HearthSharing(records = false, pulse = false), seen.sharing)
        assertTrue(seen.pulse.isEmpty())
        owner.sharePulse(day, a)
        assertTrue(anaSees().pulse.isEmpty())

        owner.setSharing(records = true, pulse = true)
        owner.share(snapshot, a)
        owner.sharePulse(day, a)
        seen = anaSees()
        assertEquals(app.inclusion.application.HearthSharing(), seen.sharing)
        assertEquals(setOf("ecog"), seen.facts.keys)
        assertEquals(7, seen.screening?.trials)
        assertEquals(1, seen.pulse.size)
        scope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
    }

    /** A mailbox whose next alert or facts upload waits at a gate, so another change can start meanwhile. */
    private class GatedMailbox(val inner: MemoryMailbox) : app.inclusion.application.CircleMailboxPort by inner {
        @Volatile var gate: kotlinx.coroutines.CompletableDeferred<Unit>? = null
        val waiting = kotlinx.coroutines.CompletableDeferred<Unit>()
        override suspend fun put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: app.inclusion.application.LedgerPurpose?) {
            gate?.let { g -> gate = null; waiting.complete(Unit); g.await() }
            inner.put(circle, box, id, sealed, v, rk, purpose)
        }
    }

    @Test
    fun `turning sharing off while an alert or a Keep mine is in flight leaves it off and shares nothing`() = runBlocking<Unit> {
        val mailbox = GatedMailbox(MemoryMailbox())
        val c = circle(mailbox.inner)
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default + kotlinx.coroutines.SupervisorJob())
        val owner = app.inclusion.application.HearthController(crypto, mailbox, noModel, scope)
        val a = Vault()
        owner.bind(a)
        owner.create("Rosa", "Rosa's phone")
        owner.share(snapshot, a)
        val (_, ana) = pair(c, mailbox.inner, owner.ui.value.membership!!, CircleRole.caregiver, "Ana's phone")
        val circleId = owner.ui.value.membership!!.keys.circle
        suspend fun anaSees() = app.inclusion.application.HearthShare.shared(c.readView(ana, mailbox.inner.list(circleId, "hearthDocs")))

        // An alert is on its way when the patient turns facts and results off.
        val gate = kotlinx.coroutines.CompletableDeferred<Unit>()
        mailbox.gate = gate
        val alert = async(kotlinx.coroutines.Dispatchers.Default) { owner.publishCircleAlert("RED_FLAG", "hearth.alertMsg.redFlag", emptyMap()) }
        mailbox.waiting.await()
        val off = async(kotlinx.coroutines.Dispatchers.Default) { owner.setSharing(records = false) }
        kotlinx.coroutines.delay(100)
        gate.complete(Unit)
        assertTrue(alert.await())
        off.await()
        val m = owner.ui.value.membership!!
        assertFalse(m.share)
        assertFalse(app.inclusion.application.HearthController.decode(a.map[app.inclusion.application.HearthController.KEY]!!.jsonObject).share)
        assertTrue(anaSees().facts.isEmpty())
        assertFalse(anaSees().sharing.records)
        assertEquals(1, c.readView(ana, mailbox.inner.list(circleId, "hearthDocs")).merged[DocKind.alerts].orEmpty().size)

        // "Keep mine" while sharing is off publishes a tombstone, never the patient's value.
        val ecog = app.inclusion.application.HearthFacts.parse("ecog", buildJsonObject { put("value", 1) })!!
        owner.ignoreSuggestion("ecog", ecog)
        assertEquals(JsonNull, owner.ui.value.membership!!.own[DocKind.facts]?.get("ecog")?.v)
        assertTrue(anaSees().facts.isEmpty())
        scope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
    }

    @Test
    fun `a share still waiting when the workspace switches is dropped, and never reaches the other profile's circle`() = runBlocking<Unit> {
        val mailbox = GatedMailbox(MemoryMailbox())
        val c = circle(mailbox.inner)
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default + kotlinx.coroutines.SupervisorJob())
        val hearth = app.inclusion.application.HearthController(crypto, mailbox, noModel, scope)
        val a = Vault()
        hearth.bind(a)
        hearth.create("Rosa", "Rosa's phone")
        val circleA = hearth.ui.value.membership!!.keys.circle
        // Another profile on this device, with its own circle.
        val other = c.announce(c.create("Ben", "Ben's phone"))
        val b = Vault().also { it.map[app.inclusion.application.HearthController.KEY] = app.inclusion.application.HearthController.encode(other) }

        // A slow alert holds the turn; the profile switch waits behind it, then Rosa's share.
        val gate = kotlinx.coroutines.CompletableDeferred<Unit>()
        mailbox.gate = gate
        val alert = async(kotlinx.coroutines.Dispatchers.Default) { hearth.publishCircleAlert("TEST", "hearth.alertMsg.test", mapOf("name" to "Rosa")) }
        mailbox.waiting.await()
        val switch = async(kotlinx.coroutines.Dispatchers.Default) { hearth.bind(b) }
        kotlinx.coroutines.delay(100)
        val share = async(kotlinx.coroutines.Dispatchers.Default) { hearth.share(snapshot, a) }
        kotlinx.coroutines.delay(100)
        gate.complete(Unit)
        alert.await(); switch.await(); share.await()

        assertEquals(other.keys.circle, hearth.ui.value.membership?.keys?.circle)
        assertNull(hearth.ui.value.membership!!.own[DocKind.facts])
        val bDocs = c.readView(other, mailbox.inner.list(other.keys.circle, "hearthDocs"))
        assertNull(bDocs.merged[DocKind.facts])
        // Rosa's circle never got the dropped snapshot either.
        val aOwner = app.inclusion.application.HearthController.decode(a.map[app.inclusion.application.HearthController.KEY]!!.jsonObject)
        assertNull(aOwner.own[DocKind.facts])
        assertNull(c.readView(aOwner, mailbox.inner.list(circleA, "hearthDocs")).merged[DocKind.facts])
        scope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
    }

    @Test
    fun `a caregiver sees what is shared, sends its changes, and gets one quiet notice per new alert`() = runBlocking<Unit> {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        var owner = c.announce(c.create("Rosa", "Rosa's phone"))
        owner = c.publish(owner, DocKind.facts, mapOf("ecog" to buildJsonObject { put("value", 1) }))
        val (o2, ana) = pair(c, mailbox, owner, CircleRole.caregiver, "Ana's phone")
        owner = o2
        val notices = java.util.concurrent.CopyOnWriteArrayList<String>()
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default + kotlinx.coroutines.SupervisorJob())
        val hearth = app.inclusion.application.HearthController(crypto, mailbox, noModel, scope, onAlert = { notices += it })
        val v = Vault().also { it.map[app.inclusion.application.HearthController.KEY] = app.inclusion.application.HearthController.encode(ana) }
        hearth.bind(v)
        until { hearth.ui.value.shared.facts.isNotEmpty() }
        assertEquals(setOf("ecog"), hearth.ui.value.shared.facts.keys)
        // This profile says ECOG 2: one change goes back for Rosa to approve.
        val ecog2 = app.inclusion.application.HearthFacts.parse("ecog", buildJsonObject { put("value", 2) })!!
        assertEquals(1, hearth.sendLocalChanges(mapOf("ecog" to ecog2)))
        val ownerView = c.readView(owner, mailbox.list(owner.keys.circle, "hearthDocs"))
        assertEquals(1, app.inclusion.application.HearthFacts.suggestions(owner, ownerView, mapOf("ecog" to app.inclusion.application.HearthFacts.parse("ecog", buildJsonObject { put("value", 1) })!!)).size)
        // Rosa's red check-in: one notice with the circle's name, and not again on the next sync.
        owner = c.publishAlert(owner, "RED_FLAG", "hearth.alertMsg.redFlag", emptyMap())!!
        until { notices.size == 1 }
        assertEquals("Rosa", notices.single())
        c.publish(owner, DocKind.circle, mapOf("clinicPhone" to JsonPrimitive("+1 555 0100")))
        until { hearth.ui.value.clinicPhone != null }
        assertEquals(1, notices.size)
        // Its own alert never notifies this device.
        hearth.publishCircleAlert("TEST", "hearth.alertMsg.test", mapOf("name" to "Rosa"))
        kotlinx.coroutines.delay(300)
        assertEquals(1, notices.size)
        assertTrue(app.inclusion.application.HearthController.decode(v.map[app.inclusion.application.HearthController.KEY]!!.jsonObject).seenAlerts.isNotEmpty())
        scope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
    }

    @Test
    fun `a viewer never hosts, and a future-dated note can't pin a host`() = runBlocking {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        var owner = c.announce(c.create("Rosa", "Rosa's phone"))
        val (o2, dad) = pair(c, mailbox, owner, CircleRole.viewer, "Dad")
        owner = o2
        c.publish(dad, DocKind.caps, mapOf("device" to buildJsonObject {
            put("name", "Dad"); put("pub", dad.device.pub); put("canHost", true); put("autoServe", true)
        }))
        val view = c.readView(owner, mailbox.list(owner.keys.circle, "hearthDocs"))
        assertNull(c.pickHost(view, owner.deviceId))
        // A caregiver's note dated far in the future is not "the freshest" host.
        val (o3, ana) = pair(c, mailbox, owner, CircleRole.caregiver, "Ana")
        val future = HearthCircle(crypto, mailbox) { Instant.parse("2099-01-01T00:00:00Z") }
        future.publish(ana, DocKind.caps, mapOf("device" to buildJsonObject {
            put("name", "Ana"); put("pub", ana.device.pub); put("canHost", true); put("autoServe", true)
        }))
        assertNull(c.pickHost(c.readView(o3, mailbox.list(owner.keys.circle, "hearthDocs")), o3.deviceId))
    }

    @Test
    fun `relays a judge batch to the roster key of a family host`() = runBlocking {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        var owner = c.announce(c.create("Rosa", "Rosa's phone"))
        val (o2, ana) = pair(c, mailbox, owner, CircleRole.caregiver, "Ana's laptop")
        owner = o2
        val anaHost = c.publish(ana, DocKind.caps, mapOf("device" to buildJsonObject {
            put("name", "Ana's laptop"); put("pub", ana.device.pub); put("canHost", true); put("autoServe", true)
        }))
        val view = c.readView(owner, mailbox.list(owner.keys.circle, "hearthDocs"))
        val host = c.pickHost(view, owner.deviceId)
        assertEquals(ana.device.pub, host?.pub)
        val prompt = Envelope.JUDGE_PROMPT_PREFIX + "\nFACTS\nF1 age_years=60"
        val reply = async { c.sendRelay(owner, host!!, prompt, listOf("q1" to "sha256:aa"), 10_000) }
        // The host reads the request (verified against its roster) and answers on its device.
        var answered = false
        while (!answered) {
            val anaView = c.readView(anaHost, mailbox.list(owner.keys.circle, "hearthDocs"))
            val reqs = c.readInbox(anaHost, mailbox.list(owner.keys.circle, "hearthInbox", crypto.keyId(ana.device.pub)), anaView.members)
            for (r in reqs) { c.answerRelay(anaHost, r, true) { """[{"id":"q1","verdict":"APPLIES","facts":["F1"]}]""" }; answered = true }
            kotlinx.coroutines.delay(10)
        }
        // The patient's device reads the answer, verified as signed by the host's roster key.
        while (!reply.isCompleted) {
            c.readInbox(owner, mailbox.list(owner.keys.circle, "hearthInbox", crypto.keyId(owner.device.pub)), view.members)
            kotlinx.coroutines.delay(10)
        }
        assertEquals(HearthCircle.RelayOutcome.Ok("""[{"id":"q1","verdict":"APPLIES","facts":["F1"]}]"""), reply.await())
    }

    @Test
    fun `the host audits on its own device only what it answered definitely`() = runBlocking {
        val mailbox = MemoryMailbox()
        val c = circle(mailbox)
        var owner = c.announce(c.create("Rosa", "Rosa's phone"))
        val (o2, ana) = pair(c, mailbox, owner, CircleRole.caregiver, "Ana's laptop")
        owner = o2
        val anaHost = c.publish(ana, DocKind.caps, mapOf("device" to buildJsonObject {
            put("name", "Ana's laptop"); put("pub", ana.device.pub); put("canHost", true); put("autoServe", true)
        }))
        val view = c.readView(owner, mailbox.list(owner.keys.circle, "hearthDocs"))
        val host = c.pickHost(view, owner.deviceId)!!
        val prompt = Envelope.JUDGE_PROMPT_PREFIX + "\nFACTS\nF1 age_years=60"
        val audit1 = Envelope.AUDIT_PROMPT_PREFIX + " q1"
        val audit2 = Envelope.AUDIT_PROMPT_PREFIX + " q2"
        val reading = """{"value":"60","check":"60 is at least 18","verdict":"TRUE"}"""
        val reply = async {
            c.sendRelay(owner, host, prompt, listOf("q1" to "sha256:aa", "q2" to "sha256:bb"), 10_000, audits = listOf("q1" to audit1, "q2" to audit2))
        }
        val asked = ArrayList<String>()
        var answered = false
        while (!answered) {
            val anaView = c.readView(anaHost, mailbox.list(owner.keys.circle, "hearthDocs"))
            val reqs = c.readInbox(anaHost, mailbox.list(owner.keys.circle, "hearthInbox", crypto.keyId(ana.device.pub)), anaView.members)
            for (r in reqs) {
                c.answerRelay(anaHost, r, true, audit = { p -> asked += p; reading }) {
                    """[{"id":"q1","verdict":"APPLIES","facts":["F1"]},{"id":"q2","verdict":"UNKNOWN","facts":[]}]"""
                }
                answered = true
            }
            kotlinx.coroutines.delay(10)
        }
        while (!reply.isCompleted) {
            c.readInbox(owner, mailbox.list(owner.keys.circle, "hearthInbox", crypto.keyId(owner.device.pub)), view.members)
            kotlinx.coroutines.delay(10)
        }
        assertEquals(listOf(audit1), asked, "q2 was Unknown: not asked again")
        assertEquals(mapOf("q1" to reading), (reply.await() as HearthCircle.RelayOutcome.Ok).audits)
    }
}
