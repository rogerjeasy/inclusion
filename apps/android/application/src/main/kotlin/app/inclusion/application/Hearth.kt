// Hearth (PRV-14) on Android: the family circle protocol, format hearth-1, the same as the web
// (apps/web/src/application/hearth). Capability mailboxes hold ciphertext only; every message is
// signed by its writer; the roster must verify under the owner key pinned at pairing; rekeys only
// under that key; relays only to roster keys. The crypto and the mailbox are ports (infra).
package app.inclusion.application

import app.inclusion.domain.hearth.CircleRole
import app.inclusion.domain.hearth.DocKind
import app.inclusion.domain.hearth.Envelope
import app.inclusion.domain.hearth.HostCandidate
import app.inclusion.domain.hearth.Hosts
import app.inclusion.domain.hearth.JudgeRung
import app.inclusion.domain.hearth.Ladder
import app.inclusion.domain.hearth.LadderInput
import app.inclusion.domain.hearth.Lww
import app.inclusion.domain.hearth.Pairing
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

// ---------- ports ----------

data class DeviceKey(val pub: String, val priv: JsonObject, val sigPub: String, val sigPriv: JsonObject)

class SealedBox(val ct: ByteArray, val iv: ByteArray)

interface HearthCryptoPort {
    fun newDeviceKey(): DeviceKey
    fun keyId(pub: String): String
    fun newSecret(): String
    fun randomId(): String
    fun newPairCode(): String
    fun pairKeys(code: String): Pair<String, String>
    fun sas(pairId: String, ownerPub: String, ownerSig: String, joinerPub: String, joinerSig: String): String
    fun docId(alertKey: String, label: String): String
    fun sign(sigPriv: JsonObject, text: String): String
    fun verify(sigPub: String, text: String, sig: String): Boolean
    fun seal(key: String, aad: String, value: JsonElement): SealedBox
    fun open(key: String, aad: String, box: SealedBox): JsonElement
    fun sealTo(pub: String, aad: String, value: JsonElement): SealedBox
    fun openWith(priv: JsonObject, aad: String, box: SealedBox): JsonElement
}

data class MailItem(val id: String, val box: SealedBox, val v: Int, val rk: String? = null)

interface CircleMailboxPort {
    val host: String
    suspend fun put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String? = null, purpose: LedgerPurpose? = null)
    suspend fun get(circle: String, box: String, id: String): MailItem?
    suspend fun list(circle: String, box: String, rk: String? = null): List<MailItem>
    suspend fun remove(circle: String, box: String, id: String)
    fun watch(circle: String, box: String, rk: String?, onItems: (List<MailItem>) -> Unit): () -> Unit
}

// ---------- state ----------

data class CircleKeys(
    val circle: String,
    val epoch: Int,
    val role: CircleRole,
    val alertKey: String,
    val fullKey: String?,
    val owner: String,
    val ownerSig: String,
    val name: String,
) {
    companion object {
        fun of(o: JsonObject) = CircleKeys(
            circle = Envelope.str(o["circle"])!!,
            epoch = Envelope.int(o["epoch"])!!,
            role = CircleRole.valueOf(Envelope.str(o["role"])!!),
            alertKey = Envelope.str(o["alertKey"])!!,
            fullKey = Envelope.str(o["fullKey"]),
            owner = Envelope.str(o["owner"])!!,
            ownerSig = Envelope.str(o["ownerSig"])!!,
            name = Envelope.str(o["name"])!!,
        )
    }
}

data class MemberInfo(val name: String, val role: CircleRole, val pub: String, val sig: String) {
    fun json(): JsonElement = buildJsonObject { put("name", name); put("role", role.name); put("pub", pub); put("sig", sig) }
    companion object {
        fun of(e: JsonElement): MemberInfo? = if (!Envelope.parseMember(e)) null else e.jsonObject.let {
            MemberInfo(Envelope.str(it["name"])!!, CircleRole.valueOf(Envelope.str(it["role"])!!), Envelope.str(it["pub"])!!, Envelope.str(it["sig"])!!)
        }
    }
}

data class HearthMembership(
    val device: DeviceKey,
    val deviceId: String,
    val deviceName: String,
    val keys: CircleKeys,
    val roster: Map<String, MemberInfo> = emptyMap(),
    val own: Map<DocKind, Map<String, Envelope.Field>> = emptyMap(),
    val familyRelay: Boolean = true,
    val host: Boolean = false,
    val autoServe: Boolean = false,
    val awaitingRoster: Boolean = false,
    /** Owner: share facts, results and the screening summary with caregivers (default on). */
    val share: Boolean = true,
    /** Owner: share the last days of Daily Pulse with caregivers (default on). */
    val sharePulse: Boolean = true,
    /** Alerts this device already gave a quiet notice for (the newest few). */
    val seenAlerts: List<String> = emptyList(),
)

data class HostInfo(val deviceId: String, val name: String, val pub: String, val sig: String, val at: String)

data class CircleView(
    val members: Map<String, MemberInfo> = emptyMap(),
    val hosts: Map<String, HostInfo> = emptyMap(),
    val merged: Map<DocKind, Map<String, Envelope.Field>> = emptyMap(),
)

// ---------- protocol ----------

class HearthCircle(private val crypto: HearthCryptoPort, private val mailbox: CircleMailboxPort, private val now: () -> Instant) {
    private fun iso() = now().toString().let { if (it.length == 20) it.replace("Z", ".000Z") else it.substring(0, 23) + "Z" }

    private fun signed(device: DeviceKey, aad: String, value: JsonElement): JsonElement {
        val m = value.toString()
        return buildJsonObject { put("m", m); put("s", crypto.sign(device.sigPriv, Envelope.signingInput(aad, m))) }
    }

    /** The message, only when `sigPub` signed it for this slot (fail closed). */
    private fun verified(s: Envelope.Signed, aad: String, sigPub: String?): JsonElement? =
        if (sigPub != null && crypto.verify(sigPub, Envelope.signingInput(aad, s.m), s.s)) Envelope.parseJson(s.m) else null

    private fun openSigned(key: String, aad: String, box: SealedBox) = runCatching { Envelope.parseSigned(crypto.open(key, aad, box)) }.getOrNull()
    private fun openSignedWith(priv: JsonObject, aad: String, box: SealedBox) =
        runCatching { Envelope.parseSigned(crypto.openWith(priv, aad, box)) }.getOrNull()

    fun create(name: String, deviceName: String): HearthMembership {
        val device = crypto.newDeviceKey()
        val id = crypto.keyId(device.pub)
        val keys = CircleKeys(crypto.randomId(), 1, CircleRole.owner, crypto.newSecret(), crypto.newSecret(), id, device.sigPub, name)
        return HearthMembership(device, id, deviceName, keys, roster = mapOf(id to MemberInfo(deviceName, CircleRole.owner, device.pub, device.sigPub)))
    }

    private fun keyFor(m: HearthMembership, kind: DocKind) = if (Envelope.sealedWithAlertKey(kind)) m.keys.alertKey else m.keys.fullKey

    suspend fun publish(m: HearthMembership, kind: DocKind, fields: Map<String, JsonElement?>): HearthMembership {
        if (keyFor(m, kind) == null || !Envelope.canWrite(m.keys.role, kind)) return m
        val at = iso()
        val map = (m.own[kind] ?: emptyMap()).toMutableMap()
        for ((k, v) in fields) {
            val value = v ?: JsonNull
            val cur = map[k]
            if (cur != null && cur.by == m.deviceId && cur.v == value) continue
            map[k] = Envelope.Field(value, at, m.deviceId)
        }
        val next = m.copy(own = m.own + (kind to map))
        if (!m.awaitingRoster) upload(next, kind)
        return next
    }

    suspend fun upload(m: HearthMembership, kind: DocKind) {
        val key = keyFor(m, kind) ?: return
        val map = m.own[kind] ?: return
        if (!Envelope.canWrite(m.keys.role, kind)) return
        val id = crypto.docId(m.keys.alertKey, Envelope.docLabel(kind, m.deviceId))
        val doc = buildJsonObject {
            put("t", "doc"); put("kind", kind.name); put("by", m.deviceId)
            put("fields", buildJsonObject {
                for ((k, f) in map) put(k, buildJsonObject { put("v", f.v); put("at", f.at); put("by", f.by) })
            })
        }
        val aad = Envelope.docAad(m.keys.circle, id, m.keys.epoch)
        mailbox.put(m.keys.circle, "hearthDocs", id, crypto.seal(key, aad, signed(m.device, aad, doc)), m.keys.epoch)
    }

    suspend fun announce(m: HearthMembership): HearthMembership {
        val withMembers = publish(m, DocKind.members, m.roster.mapValues { it.value.json() })
        return publish(withMembers, DocKind.circle, mapOf("name" to JsonPrimitive(m.keys.name)))
    }

    /** Opens what it can; trusts the roster only under the pinned owner key, every doc under its writer's roster key. */
    fun readView(m: HearthMembership, items: List<MailItem>): CircleView {
        data class Opened(val doc: Envelope.CircleDoc, val s: Envelope.Signed, val aad: String)
        val opened = mutableListOf<Opened>()
        for (it in items) {
            if (it.v != m.keys.epoch) continue
            val aad = Envelope.docAad(m.keys.circle, it.id, it.v)
            for ((key, isAlert) in listOf(m.keys.alertKey to true, m.keys.fullKey to false)) {
                if (key == null) continue
                val s = openSigned(key, aad, it.box) ?: continue
                val doc = Envelope.parseCircleDoc(Envelope.parseJson(s.m))
                if (doc != null && isAlert == Envelope.sealedWithAlertKey(doc.kind) &&
                    it.id == crypto.docId(m.keys.alertKey, Envelope.docLabel(doc.kind, doc.by))
                ) opened += Opened(doc, s, aad)
                break
            }
        }
        val members = mutableMapOf<String, MemberInfo>()
        if (m.keys.role == CircleRole.owner) members += m.roster else {
            val ownerDoc = opened.firstOrNull { it.doc.kind == DocKind.members && it.doc.by == m.keys.owner }
            val ok = ownerDoc?.let { verified(it.s, it.aad, m.keys.ownerSig) }
            Envelope.parseCircleDoc(ok)?.fields?.forEach { (id, f) -> MemberInfo.of(f.v)?.let { members[id] = it } }
        }
        fun signer(id: String) = if (id == m.keys.owner) m.keys.ownerSig else members[id]?.sig
        fun role(id: String) = if (id == m.keys.owner) CircleRole.owner else members[id]?.role
        val byDevice = mutableMapOf<String, MutableMap<DocKind, Map<String, Envelope.Field>>>()
        for (o in opened) {
            val r = role(o.doc.by) ?: continue
            if (!Envelope.canWrite(r, o.doc.kind) || !Envelope.canRead(m.keys.role, o.doc.kind)) continue
            val doc = Envelope.parseCircleDoc(verified(o.s, o.aad, signer(o.doc.by))) ?: continue
            if (doc.by != o.doc.by || doc.kind != o.doc.kind) continue
            byDevice.getOrPut(doc.by) { mutableMapOf() }[doc.kind] = doc.fields
        }
        byDevice.getOrPut(m.deviceId) { mutableMapOf() }.putAll(m.own)
        val merged = DocKind.entries.associateWith { k -> Lww.merge(byDevice.values.mapNotNull { it[k] }) }.filterValues { it.isNotEmpty() }
        val hosts = mutableMapOf<String, HostInfo>()
        for ((id, kinds) in byDevice) {
            val f = kinds[DocKind.caps]?.get("device") ?: continue
            val member = members[id] ?: continue
            if (!Envelope.parseCaps(f.v)) continue
            val c = f.v.jsonObject
            // A host is reachable only under the key the owner put in the roster.
            if (Envelope.str(c["pub"]) != member.pub || Envelope.bool(c["canHost"]) != true) continue
            // A viewer gets alerts only: it never receives a judge batch.
            if (member.role == CircleRole.viewer) continue
            hosts[id] = HostInfo(id, Envelope.str(c["name"])!!, member.pub, member.sig, f.at)
        }
        return CircleView(members, hosts, merged)
    }

    // ---- pairing ----

    data class Invite(val code: String, val pairId: String, val key: String, val role: CircleRole, val expiresAt: String)
    data class PendingJoiner(val pub: String, val sig: String, val name: String, val sas: String)
    data class Joining(val pairId: String, val key: String, val ownerPub: String, val ownerSig: String, val device: DeviceKey, val deviceName: String, val sas: String)

    suspend fun startInvite(m: HearthMembership, role: CircleRole): Invite {
        val code = crypto.newPairCode()
        val (pairId, key) = crypto.pairKeys(code)
        val exp = now().plusSeconds(Pairing.TTL_MINUTES * 60L).toString().let { if (it.length == 20) it.replace("Z", ".000Z") else it.substring(0, 23) + "Z" }
        val offer = buildJsonObject {
            put("t", "offer"); put("v", Envelope.FORMAT); put("owner", m.device.pub); put("ownerSig", m.keys.ownerSig)
            put("ownerName", m.deviceName); put("role", role.name); put("exp", exp)
        }
        val aad = Envelope.pairAad(pairId, "offer")
        mailbox.put(pairId, "hearthPair", "offer", crypto.seal(key, aad, signed(m.device, aad, offer)), Envelope.FORMAT)
        return Invite(code, pairId, key, role, exp)
    }

    fun readAnswer(m: HearthMembership, invite: Invite, items: List<MailItem>): PendingJoiner? {
        val it = items.firstOrNull { it.id == "answer" } ?: return null
        val aad = Envelope.pairAad(invite.pairId, "answer")
        val s = openSigned(invite.key, aad, it.box) ?: return null
        val peek = Envelope.parseAnswer(Envelope.parseJson(s.m)) ?: return null
        val a = Envelope.parseAnswer(verified(s, aad, Envelope.str(peek["sig"]))) ?: return null
        val pub = Envelope.str(a["pub"])!!
        val sig = Envelope.str(a["sig"])!!
        return PendingJoiner(pub, sig, Envelope.str(a["name"])!!, crypto.sas(invite.pairId, m.device.pub, m.keys.ownerSig, pub, sig))
    }

    suspend fun admit(m: HearthMembership, invite: Invite, j: PendingJoiner): HearthMembership {
        val welcome = buildJsonObject {
            put("t", "welcome"); put("v", Envelope.FORMAT); put("circle", m.keys.circle); put("epoch", m.keys.epoch)
            put("role", invite.role.name); put("alertKey", m.keys.alertKey)
            if (invite.role == CircleRole.caregiver) put("fullKey", m.keys.fullKey)
            put("owner", m.keys.owner); put("ownerSig", m.keys.ownerSig); put("name", m.keys.name)
        }
        val aad = Envelope.pairAad(invite.pairId, "welcome")
        mailbox.put(invite.pairId, "hearthPair", "welcome", crypto.sealTo(j.pub, aad, signed(m.device, aad, welcome)), Envelope.FORMAT)
        val id = crypto.keyId(j.pub)
        val info = MemberInfo(j.name, invite.role, j.pub, j.sig)
        return publish(m.copy(roster = m.roster + (id to info)), DocKind.members, mapOf(id to info.json()))
    }

    sealed interface JoinResult {
        data class Ok(val joining: Joining) : JoinResult
        data object NotFound : JoinResult
        data object Expired : JoinResult
    }

    suspend fun answerInvite(code: String, deviceName: String): JoinResult {
        val (pairId, key) = crypto.pairKeys(code)
        val it = mailbox.get(pairId, "hearthPair", "offer") ?: return JoinResult.NotFound
        val aad = Envelope.pairAad(pairId, "offer")
        val s = openSigned(key, aad, it.box) ?: return JoinResult.NotFound
        val peek = Envelope.parseOffer(Envelope.parseJson(s.m)) ?: return JoinResult.NotFound
        val offer = Envelope.parseOffer(verified(s, aad, Envelope.str(peek["ownerSig"]))) ?: return JoinResult.NotFound
        if (Envelope.str(offer["exp"])!! <= iso()) return JoinResult.Expired
        val device = crypto.newDeviceKey()
        val answer = buildJsonObject { put("t", "answer"); put("v", Envelope.FORMAT); put("pub", device.pub); put("sig", device.sigPub); put("name", deviceName) }
        val answerAad = Envelope.pairAad(pairId, "answer")
        mailbox.put(pairId, "hearthPair", "answer", crypto.seal(key, answerAad, signed(device, answerAad, answer)), Envelope.FORMAT)
        val ownerPub = Envelope.str(offer["owner"])!!
        val ownerSig = Envelope.str(offer["ownerSig"])!!
        return JoinResult.Ok(Joining(pairId, key, ownerPub, ownerSig, device, deviceName, crypto.sas(pairId, ownerPub, ownerSig, device.pub, device.sigPub)))
    }

    suspend fun readWelcome(j: Joining, items: List<MailItem>): HearthMembership? {
        val it = items.firstOrNull { it.id == "welcome" } ?: return null
        val aad = Envelope.pairAad(j.pairId, "welcome")
        val s = openSignedWith(j.device.priv, aad, it.box) ?: return null
        val w = Envelope.parseWelcome(verified(s, aad, j.ownerSig)) ?: return null
        val keys = CircleKeys.of(w)
        if (keys.ownerSig != j.ownerSig || keys.owner != crypto.keyId(j.ownerPub)) return null
        for (slot in listOf("offer", "answer", "welcome")) mailbox.remove(j.pairId, "hearthPair", slot)
        return HearthMembership(j.device, crypto.keyId(j.device.pub), j.deviceName, keys)
    }

    // ---- rotation ----

    suspend fun revoke(m: HearthMembership, removed: String, oldItems: List<MailItem>): HearthMembership {
        if (m.keys.role != CircleRole.owner) return m
        val old = m.keys.circle
        val roster = m.roster - removed
        val keys = m.keys.copy(circle = crypto.randomId(), epoch = m.keys.epoch + 1, alertKey = crypto.newSecret(), fullKey = crypto.newSecret())
        var next = m.copy(keys = keys, roster = roster, own = m.own - DocKind.members)
        next = publish(next, DocKind.members, roster.mapValues { it.value.json() })
        for (k in DocKind.entries) if (k != DocKind.members) upload(next, k)
        for ((id, info) in roster) {
            if (id == m.deviceId) continue
            val docId = crypto.randomId()
            val rekey = buildJsonObject {
                put("t", "rekey"); put("v", Envelope.FORMAT); put("from", old); put("circle", keys.circle); put("epoch", keys.epoch)
                put("role", info.role.name); put("alertKey", keys.alertKey)
                if (info.role != CircleRole.viewer) put("fullKey", keys.fullKey)
                put("owner", keys.owner); put("ownerSig", keys.ownerSig); put("name", keys.name)
            }
            val aad = Envelope.keysAad(old, docId)
            mailbox.put(old, "hearthKeys", docId, crypto.sealTo(info.pub, aad, signed(m.device, aad, rekey)), Envelope.FORMAT, crypto.keyId(info.pub))
        }
        for (it in oldItems) mailbox.remove(old, "hearthDocs", it.id)
        return next
    }

    /** Switches circles only under the pinned owner key; uploads nothing until the new roster lists this device. */
    suspend fun applyRekey(m: HearthMembership, items: List<MailItem>): HearthMembership? {
        for (it in items) {
            val aad = Envelope.keysAad(m.keys.circle, it.id)
            val s = openSignedWith(m.device.priv, aad, it.box) ?: continue
            val r = Envelope.parseRekey(verified(s, aad, m.keys.ownerSig)) ?: continue
            val keys = CircleKeys.of(r)
            if (Envelope.str(r["from"]) != m.keys.circle || keys.owner != m.keys.owner || keys.ownerSig != m.keys.ownerSig || keys.epoch <= m.keys.epoch) continue
            mailbox.remove(m.keys.circle, "hearthKeys", it.id)
            return m.copy(keys = keys, awaitingRoster = true)
        }
        return null
    }

    fun rosterListsMe(m: HearthMembership, v: CircleView) =
        v.members[m.deviceId]?.let { it.pub == m.device.pub && it.sig == m.device.sigPub } == true

    suspend fun resumeUploads(m: HearthMembership): HearthMembership {
        val next = m.copy(awaitingRoster = false)
        for (k in DocKind.entries) upload(next, k)
        return next
    }

    // ---- inference relay ----

    private val waiters = ConcurrentHashMap<String, Pair<String, CompletableDeferred<JsonObject>>>()

    /** The shared selection rules (owner or caregiver only, recent, not from the future). */
    fun pickHost(v: CircleView, self: String): HostInfo? {
        val candidates = v.hosts.values.mapNotNull { h -> v.members[h.deviceId]?.let { HostCandidate(h.deviceId, it.role, true, h.at) } }
        return Hosts.select(candidates, self, now().toEpochMilli())?.let { v.hosts[it] }
    }

    sealed interface RelayOutcome {
        /** [audits]: the host's own audit readings by label, when it ran the audit (null: it didn't). */
        data class Ok(val text: String, val audits: Map<String, String>? = null) : RelayOutcome
        data object Timeout : RelayOutcome
        data object Declined : RelayOutcome
        data object Unavailable : RelayOutcome
    }

    /**
     * Sends a judge prompt to a family device. [audits]: an audit prompt per question label (built
     * from the same de-identified summary), so the host can audit its own definite answers.
     */
    suspend fun sendRelay(
        m: HearthMembership, host: HostInfo, prompt: String, questions: List<Pair<String, String>>,
        timeoutMs: Long = 90_000, audits: List<Pair<String, String>> = emptyList(),
    ): RelayOutcome {
        val id = crypto.randomId()
        val req = buildJsonObject {
            put("t", "judge-req"); put("v", Envelope.FORMAT); put("id", id); put("from", m.device.pub); put("name", m.deviceName)
            put("prompt", prompt)
            put("questions", kotlinx.serialization.json.JsonArray(questions.map { (l, q) -> buildJsonObject { put("label", l); put("qhash", q) } }))
            put("at", iso())
            if (audits.isNotEmpty()) put("audits", kotlinx.serialization.json.JsonArray(audits.map { (l, p) -> buildJsonObject { put("label", l); put("prompt", p) } }))
        }
        val aad = Envelope.inboxAad(m.keys.circle, id)
        val done = CompletableDeferred<JsonObject>()
        waiters[id] = host.sig to done
        try {
            mailbox.put(m.keys.circle, "hearthInbox", id, crypto.sealTo(host.pub, aad, signed(m.device, aad, req)), Envelope.FORMAT, crypto.keyId(host.pub), LedgerPurpose.HEARTH_RELAY_REQUEST)
        } catch (e: Exception) {
            waiters.remove(id)
            return RelayOutcome.Unavailable
        }
        val res = withTimeoutOrNull(timeoutMs) { done.await() }
        waiters.remove(id)
        if (res == null) {
            mailbox.remove(m.keys.circle, "hearthInbox", id)
            return RelayOutcome.Timeout
        }
        return when (Envelope.str(res["status"])) {
            "OK" -> RelayOutcome.Ok(
                Envelope.str(res["text"]) ?: "",
                (res["audits"] as? JsonObject)?.mapNotNull { (k, v) -> Envelope.str(v)?.let { k to it } }?.toMap(),
            )
            "DECLINED" -> RelayOutcome.Declined
            else -> RelayOutcome.Unavailable
        }
    }

    /** Requests (verified against the roster) for a host to answer; answers resolve waiting relays. */
    suspend fun readInbox(m: HearthMembership, items: List<MailItem>, members: Map<String, MemberInfo>): List<JsonObject> {
        val requests = mutableListOf<JsonObject>()
        for (it in items) {
            val aad = Envelope.inboxAad(m.keys.circle, it.id)
            val s = openSignedWith(m.device.priv, aad, it.box) ?: continue
            val raw = Envelope.parseJson(s.m)
            if (app.inclusion.domain.hearth.Direct.isSignal(raw)) continue // the direct link's signalling: DirectHub reads it
            val peekRes = Envelope.parseResponse(raw)
            if (peekRes != null) {
                val w = waiters[Envelope.str(peekRes["id"])!!]
                val res = Envelope.parseResponse(verified(s, aad, w?.first))
                if (res != null) w?.second?.complete(res)
                mailbox.remove(m.keys.circle, "hearthInbox", it.id)
                continue
            }
            val peekReq = Envelope.parseRequest(raw)
            val sender = peekReq?.let { r -> members.values.firstOrNull { it.pub == Envelope.str(r["from"]) } }
            if (peekReq != null && sender == null) continue
            val req = sender?.let { Envelope.parseRequest(verified(s, aad, it.sig)) }
            if (req != null && Envelope.str(req["id"]) == it.id) requests += req else mailbox.remove(m.keys.circle, "hearthInbox", it.id)
        }
        return requests
    }

    /**
     * Host side: runs the judge prompt on this device only and seals the reply back. With [audit]
     * and a request that carries audit prompts, each question this device answered definitely is
     * asked again with its audit prompt, on this device only, and the readings go back too.
     */
    suspend fun answerRelay(
        m: HearthMembership, req: JsonObject, serve: Boolean,
        audit: (suspend (String) -> String)? = null,
        model: suspend (String) -> String,
    ): String {
        var status = if (serve) "OK" else "DECLINED"
        var text: String? = null
        if (serve) text = runCatching { model(Envelope.str(req["prompt"])!!) }.getOrElse { status = "UNAVAILABLE"; null }
        val prompts = (req["audits"] as? kotlinx.serialization.json.JsonArray)?.mapNotNull { a ->
            val o = a as? JsonObject ?: return@mapNotNull null
            Envelope.str(o["label"])?.let { l -> Envelope.str(o["prompt"])?.let { l to it } }
        }
        val readings = if (status == "OK" && text != null && audit != null && prompts != null) relayAudits(text, prompts, audit) else null
        val id = crypto.randomId()
        val from = Envelope.str(req["from"])!!
        val res = buildJsonObject {
            put("t", "judge-res"); put("v", Envelope.FORMAT); put("id", Envelope.str(req["id"])); put("status", status)
            if (status == "OK") put("text", text)
            if (readings != null) put("audits", buildJsonObject { readings.forEach { (l, r) -> put(l, r) } })
        }
        val aad = Envelope.inboxAad(m.keys.circle, id)
        mailbox.put(m.keys.circle, "hearthInbox", id, crypto.sealTo(from, aad, signed(m.device, aad, res)), Envelope.FORMAT, crypto.keyId(from), LedgerPurpose.HEARTH_RELAY_SERVE)
        mailbox.remove(m.keys.circle, "hearthInbox", Envelope.str(req["id"])!!)
        return status
    }

    /** The host's audit: a reading per definite answer; one that fails or runs long is left out (fails closed). */
    private suspend fun relayAudits(text: String, prompts: List<Pair<String, String>>, audit: suspend (String) -> String): Map<String, String> {
        val definite = Envelope.relayAuditLabels(text).toSet()
        val out = linkedMapOf<String, String>()
        for ((label, prompt) in prompts) {
            if (label !in definite) continue
            val r = runCatching { audit(prompt) }.getOrNull() ?: continue
            if (r.length <= Envelope.MAX_AUDIT_REPLY_CHARS) out[label] = r
        }
        return out
    }

    // ---- alerts ----

    suspend fun publishAlert(m: HearthMembership, kind: String, messageKey: String, params: Map<String, String>): HearthMembership? {
        if (m.keys.role == CircleRole.viewer || messageKey !in Envelope.ALERT_MESSAGE_KEYS) return null
        val alert = buildJsonObject {
            put("kind", kind); put("key", messageKey)
            put("params", buildJsonObject { params.forEach { (k, v) -> put(k, v) } }); put("at", iso())
        }
        return publish(m, DocKind.alerts, mapOf(crypto.randomId().substring(0, 16) to alert))
    }

    companion object {
        /** The ladder for one judge call, with the Hearth rung. */
        fun rung(deviceReady: Boolean, familyAllowed: Boolean, host: HostInfo?, cloudConsent: Boolean, cloudAllowed: Boolean): JudgeRung =
            Ladder.choose(LadderInput(deviceReady, familyAllowed, host != null, cloudConsent, cloudAllowed)).rung
    }
}
