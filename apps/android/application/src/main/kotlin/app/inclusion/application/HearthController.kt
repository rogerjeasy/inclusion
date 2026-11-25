// Hearth on Android (PRV-14): the open workspace's family circle. It keeps the membership in that
// workspace's encrypted vault, watches the circle, pairs devices with a code and a six-number
// check, shares facts and the screening summary, raises and shows alerts, lends this device's
// Gemini Nano as a host and routes judge calls down the privacy ladder (JudgeRouter).
package app.inclusion.application

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.domain.engine.buildAuditPrompt
import app.inclusion.domain.engine.buildJudgePrompt
import app.inclusion.domain.hearth.CircleRole
import app.inclusion.domain.hearth.DocKind
import app.inclusion.domain.hearth.Envelope
import app.inclusion.domain.hearth.JudgeRung
import app.inclusion.domain.hearth.Lww
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import java.time.Instant

/** Routes each judge call down the Hearth privacy ladder (set on PatientController). */
fun interface JudgeRouter {
    suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode, local: JudgePort): Pair<JudgeResult, JudgeRung>
}

data class HearthAlert(val id: String, val key: String, val name: String, val at: String, val from: String, val by: String = "")

data class HearthUi(
    val membership: HearthMembership? = null,
    val view: CircleView = CircleView(),
    val invite: HearthCircle.Invite? = null,
    val pending: HearthCircle.PendingJoiner? = null,
    val joining: HearthCircle.Joining? = null,
    val joinConfirmed: Boolean = false,
    val host: HostInfo? = null,
    val requests: List<JsonObject> = emptyList(),
    val alerts: List<HearthAlert> = emptyList(),
    val clinicPhone: String? = null,
    /** What the patient's device shares (owner and caregivers; a viewer can open none of it). */
    val shared: HearthShared = HearthShared(),
    val lastRung: JudgeRung? = null,
    /** Per member: reached directly (WebRTC) right now, connecting, or through the mailbox. */
    val routes: Map<String, app.inclusion.domain.hearth.DirectStatus> = emptyMap(),
)

class HearthController(
    private val crypto: HearthCryptoPort,
    private val mailbox: CircleMailboxPort,
    private val device: DeviceModelPort,
    private val scope: CoroutineScope,
    private val now: () -> Instant = Instant::now,
    /** The direct link (WebRTC fast path); without it, the mailbox is always used. */
    direct: DirectLinkPort? = null,
    /** Content-free push (optional): registration on open, a ping per alert, removal on leave. */
    val push: HearthPush? = null,
    /**
     * A quiet notice for a new alert from another member, with the circle's name ("Rosa may need a
     * call."); the app posts it and a tap opens the circle, where the Call the clinic button is.
     */
    private val onAlert: ((circleName: String) -> Unit)? = null,
) : JudgeRouter {
    private val _ui = MutableStateFlow(HearthUi())
    private val hub = direct?.takeIf { it.available }?.let { port ->
        DirectHub(crypto, mailbox, now, scope, port, { _ui.value.membership }, { _ui.value.view.members }) { routes ->
            _ui.update { it.copy(routes = routes) }
        }
    }
    /** What the circle reads and writes through: direct to linked members, the mailbox otherwise. */
    private val box: CircleMailboxPort = hub?.mailbox ?: mailbox
    private val circle = HearthCircle(crypto, box, now)
    val ui: StateFlow<HearthUi> = _ui.asStateFlow()
    private val lock = Mutex()
    private val bindLock = Mutex()
    /**
     * Every read-modify-save of the membership runs under this lock and reads the membership inside
     * it ([change]), so a slow step (an alert, a share, a rekey) never writes back a stale copy over
     * a newer one, such as a sharing switch the patient just turned off.
     */
    private val memberLock = Mutex()

    /**
     * Runs [block] on the current membership, one change at a time, only while [w] is still the
     * open workspace (null: none, or it moved on). [bind] takes the same lock, so the workspace
     * can't switch while a change runs: nothing from one profile lands in another's circle.
     */
    private suspend fun <T> change(w: Ws, block: suspend (HearthMembership) -> T): T? = memberLock.withLock {
        if (w !== ws) return@withLock null
        val m = _ui.value.membership ?: return@withLock null
        block(m)
    }

    /**
     * One open workspace: its vault, a generation and the coroutines started for it. Every async
     * step captures the Ws it started in and saves only if that is still the open one, so a late
     * pairing, sync or relay result never lands in another workspace's vault (or in a closed one).
     */
    private class Ws(val gen: Long, val vault: VaultPort?, val job: Job)

    @Volatile private var ws = Ws(0, null, SupervisorJob(scope.coroutineContext[Job]))
    private var unsubs = emptyList<() -> Unit>()
    private var docs = emptyList<MailItem>()
    private var inbox = emptyList<MailItem>()
    private val seenRequests = mutableSetOf<String>()

    private fun launchIn(w: Ws, block: suspend CoroutineScope.() -> Unit) {
        if (w === ws) CoroutineScope(scope.coroutineContext + w.job).launch(block = block)
    }

    // ---- the workspace ----

    /** Opens the circle stored in this workspace's vault (null on sign-out). Binds run one at a time; the latest wins. */
    suspend fun bind(v: VaultPort?) = bindLock.withLock { memberLock.withLock { bindIn(v) } }

    private suspend fun bindIn(v: VaultPort?) {
        close()
        hub?.reset()
        val w = Ws(ws.gen + 1, v, SupervisorJob(scope.coroutineContext[Job]))
        ws = w
        seenRequests.clear()
        _ui.value = HearthUi()
        val m = v?.get(KEY)?.let { runCatching { decode(it.jsonObject) }.getOrNull() }
        if (w !== ws) return
        _ui.value = HearthUi(membership = m)
        if (m != null) open(w, m)
    }

    /** Saves into the workspace the step started in, only while it is still the open one. */
    private suspend fun save(w: Ws, m: HearthMembership?): Boolean {
        if (w !== ws) return false
        _ui.update { it.copy(membership = m) }
        w.vault?.let { v -> if (m == null) v.delete(KEY) else v.set(KEY, encode(m)) }
        return true
    }

    /** Stops every watcher and cancels this workspace's pending pairing, sync and relay work. */
    private fun close() {
        unsubs.forEach { it() }
        unsubs = emptyList()
        docs = emptyList()
        inbox = emptyList()
        ws.job.cancel()
    }

    private fun open(w: Ws, m: HearthMembership) {
        if (w !== ws) return
        unsubs.forEach { it() }
        val kid = crypto.keyId(m.device.pub)
        unsubs = listOf(
            box.watch(m.keys.circle, "hearthDocs", null) { items -> if (w === ws) { docs = items; launchIn(w) { refresh(w) } } },
            box.watch(m.keys.circle, "hearthKeys", kid) { items -> if (items.isNotEmpty()) launchIn(w) { rekey(w, items) } },
            box.watch(m.keys.circle, "hearthInbox", kid) { items -> if (w === ws) { inbox = items; launchIn(w) { readInbox(w) } } },
        )
        push?.let { p -> launchIn(w) { p.sync(m) } }
    }

    private suspend fun refresh(w: Ws) = lock.withLock {
        if (w !== ws) return@withLock
        val m = _ui.value.membership ?: return@withLock
        val v = circle.readView(m, docs)
        val alerts = v.merged[DocKind.alerts].orEmpty().mapNotNull { (id, f) ->
            if (!Envelope.parseAlert(f.v)) return@mapNotNull null
            val o = f.v.jsonObject
            HearthAlert(id, Envelope.str(o["key"])!!, Envelope.str(o["params"]?.jsonObject?.get("name")) ?: m.keys.name, Envelope.str(o["at"])!!, v.members[f.by]?.name ?: "", f.by)
        }.sortedByDescending { it.at }
        val phone = Envelope.str(v.merged[DocKind.circle]?.get("clinicPhone")?.v)
        if (w !== ws) return@withLock
        _ui.update { it.copy(view = v, host = circle.pickHost(v, m.deviceId), alerts = alerts, clinicPhone = phone, shared = HearthShare.shared(v)) }
        // One quiet notice for alerts from someone else this device hasn't shown yet.
        val fresh = alerts.filter { it.id !in m.seenAlerts && it.by != m.deviceId }
        if (fresh.isNotEmpty() && change(w) { cur -> save(w, cur.copy(seenAlerts = (cur.seenAlerts + fresh.map { it.id }).distinct().takeLast(SEEN_ALERTS_MAX))) } == true) onAlert?.invoke(m.keys.name)
        change(w) { cur -> if (cur.awaitingRoster && circle.rosterListsMe(cur, v)) save(w, circle.resumeUploads(cur)) }
        hub?.let { h -> launchIn(w) { runCatching { h.sync() } } }
    }

    private suspend fun rekey(w: Ws, items: List<MailItem>) = lock.withLock {
        if (w !== ws) return@withLock
        change(w) { m ->
            val next = circle.applyRekey(m, items) ?: return@change
            if (save(w, next)) open(w, next)
        }
    }

    private suspend fun readInbox(w: Ws) {
        val m = _ui.value.membership ?: return
        val fresh = circle.readInbox(m, inbox, _ui.value.view.members).filter { seenRequests.add(Envelope.str(it["id"])!!) }
        for (r in fresh) {
            if (w !== ws) return
            if (m.host && m.autoServe) serve(r, true) else if (!m.host) circle.answerRelay(m, r, false) { "" }
            else _ui.update { it.copy(requests = it.requests + r) }
        }
    }

    private suspend fun serve(r: JsonObject, yes: Boolean) {
        val m = _ui.value.membership ?: return
        val ready = device.availability() == ModelAvailability.AVAILABLE
        // The audit of its own definite answers runs on this device too (readText is ONLY_ON_DEVICE).
        circle.answerRelay(m, r, yes && ready, audit = { prompt -> device.readText(phi(prompt)) }) { prompt -> device.readText(phi(prompt)) }
    }

    // ---- actions ----

    suspend fun create(name: String, deviceName: String) {
        val w = ws
        val m = circle.announce(circle.create(name.trim().take(40), deviceName.trim().take(40)))
        memberLock.withLock { if (save(w, m)) open(w, m) }
    }

    suspend fun invite(role: CircleRole) {
        val w = ws
        val m = _ui.value.membership ?: return
        val inv = circle.startInvite(m, role)
        if (w !== ws) return
        _ui.update { it.copy(invite = inv, pending = null) }
        unsubs = unsubs + box.watch(inv.pairId, "hearthPair", null) { items ->
            if (w !== ws) return@watch
            circle.readAnswer(m, inv, items)?.let { p -> if (w === ws) _ui.update { it.copy(pending = p) } }
        }
    }

    suspend fun admit() {
        val w = ws
        val s = _ui.value
        val inv = s.invite ?: return
        val p = s.pending ?: return
        change(w) { m -> if (save(w, circle.admit(m, inv, p))) _ui.update { it.copy(invite = null, pending = null) } }
    }

    fun cancelInvite() = _ui.update { it.copy(invite = null, pending = null) }

    /** Null on success (compare the six numbers next); otherwise what went wrong. */
    suspend fun join(code: String, deviceName: String): String? {
        val w = ws
        val c = app.inclusion.domain.hearth.Pairing.normalize(code) ?: return "NOT_FOUND"
        return when (val r = circle.answerInvite(c, deviceName.trim().take(40))) {
            is HearthCircle.JoinResult.Ok -> { if (w === ws) _ui.update { it.copy(joining = r.joining) }; null }
            HearthCircle.JoinResult.Expired -> "EXPIRED"
            HearthCircle.JoinResult.NotFound -> "NOT_FOUND"
        }
    }

    /** After the person said the numbers match: wait for the owner's signed welcome. */
    fun confirmJoin() {
        val w = ws
        val j = _ui.value.joining ?: return
        _ui.update { it.copy(joinConfirmed = true) }
        unsubs = unsubs + box.watch(j.pairId, "hearthPair", null) { items ->
            launchIn(w) {
                val m = circle.readWelcome(j, items) ?: return@launchIn
                if (w !== ws) return@launchIn
                _ui.update { it.copy(joining = null, joinConfirmed = false) }
                memberLock.withLock { if (save(w, m)) open(w, m) }
            }
        }
    }

    fun cancelJoin() = _ui.update { it.copy(joining = null, joinConfirmed = false) }

    suspend fun revoke(deviceId: String) {
        val w = ws
        change(w) { m ->
            val next = circle.revoke(m, deviceId, docs)
            if (save(w, next)) open(w, next)
        }
    }

    suspend fun leave() {
        val w = ws
        _ui.value.membership?.let { m -> push?.forget(m) }
        unsubs.forEach { it() }
        unsubs = emptyList()
        memberLock.withLock { save(w, null) }
        hub?.reset()
    }

    suspend fun setSettings(familyRelay: Boolean? = null, host: Boolean? = null, autoServe: Boolean? = null) {
        val w = ws
        val ready = device.availability() == ModelAvailability.AVAILABLE
        change(w) { m ->
            val next = m.copy(familyRelay = familyRelay ?: m.familyRelay, host = host ?: m.host, autoServe = autoServe ?: m.autoServe)
            save(w, circle.publish(next, DocKind.caps, mapOf("device" to buildJsonObject {
                put("name", next.deviceName); put("pub", next.device.pub); put("canHost", next.host && ready); put("autoServe", next.autoServe)
            })))
        }
    }

    suspend fun answerRequest(id: String, yes: Boolean) {
        val r = _ui.value.requests.firstOrNull { Envelope.str(it["id"]) == id } ?: return
        _ui.update { s -> s.copy(requests = s.requests - r) }
        serve(r, yes)
    }

    /** The integration point for Daily Pulse's red flag: a generic alert, quiet on the lock screen. */
    suspend fun publishCircleAlert(kind: String, messageKey: String, params: Map<String, String>): Boolean {
        val w = ws
        return change(w) { m ->
            val next = circle.publishAlert(m, kind, messageKey, params) ?: return@change false
            push?.let { p -> launchIn(w) { p.ping(next) } }
            save(w, next)
        } ?: false
    }

    suspend fun setClinicPhone(phone: String) {
        val w = ws
        change(w) { m -> save(w, circle.publish(m, DocKind.circle, mapOf("clinicPhone" to phone.trim().takeIf { it.isNotEmpty() }?.let(::JsonPrimitive)))) }
    }

    /**
     * Owner: the switches for what the circle sees (null keeps one as it is). Off withdraws what
     * was shared of that kind and tells the circle; back on, the usual sharing publishes it again.
     * Alerts are never covered.
     */
    suspend fun setSharing(records: Boolean? = null, pulse: Boolean? = null) {
        val w = ws
        change(w) { m ->
            if (m.keys.role != CircleRole.owner) return@change
            var next = m.copy(share = records ?: m.share, sharePulse = pulse ?: m.sharePulse)
            for ((kind, fields) in HearthShare.sharingWrites(next)) next = circle.publish(next, kind, fields)
            save(w, next)
        }
    }

    /**
     * Owner: shares this workspace's facts (as the engine reads them), live trial results and the
     * last screening's summary with the circle. Only a part that changed is published.
     */
    suspend fun share(s: HearthSnapshot, vault: VaultPort?) {
        val w = ws
        // Only into the circle of the workspace the snapshot came from (checked again in turn).
        if (vault == null || w.vault !== vault) return
        change(w) { start -> if (w.vault === vault) shareIn(w, start, s) }
    }

    private suspend fun shareIn(w: Ws, start: HearthMembership, s: HearthSnapshot) {
        if (start.keys.role != CircleRole.owner || !start.share) return
        var m = start
        val facts = Lww.values(m.own[DocKind.facts].orEmpty())
        if (facts != s.facts) m = circle.publish(m, DocKind.facts, HearthShare.fields(facts, s.facts))
        val results = Lww.values(m.own[DocKind.results].orEmpty())
        if (results != s.results) m = circle.publish(m, DocKind.results, HearthShare.fields(results, s.results))
        if (s.screening != null && m.own[DocKind.screening]?.get("last")?.v != s.screening) {
            m = circle.publish(m, DocKind.screening, mapOf("last" to s.screening))
        }
        if (m !== start) save(w, m)
    }

    /** Owner: shares these Daily Pulse days (by date); a day no longer listed is withdrawn. */
    suspend fun sharePulse(days: Map<String, JsonElement>, vault: VaultPort?) {
        val w = ws
        if (vault == null || w.vault !== vault) return
        change(w) { m ->
            if (w.vault !== vault || m.keys.role != CircleRole.owner || !m.sharePulse) return@change
            val current = Lww.values(m.own[DocKind.pulse].orEmpty())
            if (current == days) return@change
            save(w, circle.publish(m, DocKind.pulse, HearthShare.fields(current, days)))
        }
    }

    /** Caregiver: sends the facts this profile holds that differ from the shared ones; the patient approves each. */
    suspend fun sendLocalChanges(facts: app.inclusion.domain.engine.Facts): Int {
        val w = ws
        return change(w) { m ->
            if (m.keys.role != CircleRole.caregiver) return@change 0
            val changes = HearthShare.localChanges(facts, _ui.value.shared.facts)
            if (changes.isEmpty()) return@change 0
            save(w, circle.publish(m, DocKind.facts, changes.mapValues { HearthFacts.json(it.value) }))
            changes.size
        } ?: 0
    }

    /** Owner: caregiver changes that differ from this profile's [facts], to accept or ignore. */
    fun suggestions(facts: app.inclusion.domain.engine.Facts): List<FactSuggestion> {
        val s = _ui.value
        val m = s.membership ?: return emptyList()
        return HearthFacts.suggestions(m, s.view, facts)
    }

    /** "Keep mine": re-asserts the patient's own value (newer) in the circle, which settles it. */
    suspend fun ignoreSuggestion(id: String, mine: app.inclusion.domain.engine.FactInput?) {
        val w = ws
        val saved = change(w) { m ->
            if (m.keys.role != CircleRole.owner) return@change false
            // Read in turn: with sharing off, a newer tombstone settles it, so "Keep mine" never shares the value.
            val value = mine?.takeIf { m.share }?.let(HearthFacts::json) ?: kotlinx.serialization.json.JsonNull
            save(w, circle.publish(m, DocKind.facts, mapOf(id to value)))
        }
        if (saved == true) launchIn(w) { refresh(w) }
    }

    // ---- the ladder ----

    override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode, local: JudgePort): Pair<JudgeResult, JudgeRung> {
        val m = _ui.value.membership
        val deviceReady = device.availability() == ModelAvailability.AVAILABLE
        val host = _ui.value.host
        val rung = HearthCircle.rung(deviceReady, m?.familyRelay != false, host, mode == PrivacyMode.CLOUD_BACKUP, true)
        _ui.update { it.copy(lastRung = rung) }
        return when (rung) {
            JudgeRung.THIS_DEVICE -> local.judge(summary, batch, PrivacyMode.DEVICE_ONLY) to rung
            JudgeRung.FAMILY_DEVICE -> {
                // The audit prompts come from the same de-identified summary: nothing new leaves.
                val audits = batch.questions.map { it.label to buildAuditPrompt(summary, it) }.filter { it.second.length <= Envelope.MAX_AUDIT_PROMPT_CHARS }
                val out = circle.sendRelay(m!!, host!!, buildJudgePrompt(summary, batch), batch.questions.map { it.label to it.qhash }, audits = audits)
                when (out) {
                    is HearthCircle.RelayOutcome.Ok -> JudgeResult(
                        JudgeReply.Text(out.text), InferenceSource.ON_DEVICE,
                        audits = out.audits?.let { byLabel -> batch.questions.mapNotNull { q -> byLabel[q.label]?.let { q.qhash to JudgeReply.Text(it) } }.toMap() },
                    ) to rung
                    HearthCircle.RelayOutcome.Timeout -> JudgeResult(JudgeReply.Error(JudgeError.TIMEOUT), null) to rung
                    else -> JudgeResult(JudgeReply.Error(JudgeError.BUSY), null) to rung
                }
            }
            JudgeRung.CLOUD -> local.judge(summary, batch, PrivacyMode.CLOUD_BACKUP) to rung
            JudgeRung.RULES_ONLY -> JudgeResult(JudgeReply.Error(JudgeError.SDK), null) to rung
        }
    }

    // ---- storage (inside the workspace's encrypted vault only) ----

    companion object {
        const val KEY = "hearth"
        const val SEEN_ALERTS_MAX = 50

        fun encode(m: HearthMembership): JsonObject = buildJsonObject {
            put("v", 1)
            put("device", buildJsonObject { put("pub", m.device.pub); put("priv", m.device.priv); put("sigPub", m.device.sigPub); put("sigPriv", m.device.sigPriv) })
            put("deviceId", m.deviceId); put("deviceName", m.deviceName)
            put("keys", buildJsonObject {
                put("circle", m.keys.circle); put("epoch", m.keys.epoch); put("role", m.keys.role.name); put("alertKey", m.keys.alertKey)
                m.keys.fullKey?.let { put("fullKey", it) }; put("owner", m.keys.owner); put("ownerSig", m.keys.ownerSig); put("name", m.keys.name)
            })
            put("roster", buildJsonObject { m.roster.forEach { (k, v) -> put(k, v.json()) } })
            put("own", buildJsonObject {
                m.own.forEach { (kind, map) -> put(kind.name, buildJsonObject { map.forEach { (k, f) -> put(k, buildJsonObject { put("v", f.v); put("at", f.at); put("by", f.by) }) } }) }
            })
            put("familyRelay", m.familyRelay); put("host", m.host); put("autoServe", m.autoServe); put("awaitingRoster", m.awaitingRoster)
            put("share", m.share); put("sharePulse", m.sharePulse)
            put("seenAlerts", kotlinx.serialization.json.JsonArray(m.seenAlerts.map(::JsonPrimitive)))
        }

        fun decode(o: JsonObject): HearthMembership {
            val d = o["device"]!!.jsonObject
            return HearthMembership(
                device = DeviceKey(Envelope.str(d["pub"])!!, d["priv"]!!.jsonObject, Envelope.str(d["sigPub"])!!, d["sigPriv"]!!.jsonObject),
                deviceId = Envelope.str(o["deviceId"])!!,
                deviceName = Envelope.str(o["deviceName"])!!,
                keys = CircleKeys.of(o["keys"]!!.jsonObject),
                roster = o["roster"]?.jsonObject?.mapNotNull { (k, v) -> MemberInfo.of(v)?.let { k to it } }?.toMap().orEmpty(),
                own = o["own"]?.jsonObject?.mapNotNull { (kind, map) ->
                    DocKind.entries.firstOrNull { it.name == kind }?.let { k ->
                        k to map.jsonObject.mapValues { (_, f) -> f.jsonObject.let { Envelope.Field(it["v"]!!, Envelope.str(it["at"])!!, Envelope.str(it["by"])!!) } }
                    }
                }?.toMap().orEmpty(),
                familyRelay = Envelope.bool(o["familyRelay"]) ?: true,
                host = Envelope.bool(o["host"]) ?: false,
                autoServe = Envelope.bool(o["autoServe"]) ?: false,
                awaitingRoster = Envelope.bool(o["awaitingRoster"]) ?: false,
                share = Envelope.bool(o["share"]) ?: true,
                // Fails closed: a circle saved with only the one switch keeps an earlier "off" for Pulse too.
                sharePulse = Envelope.bool(o["sharePulse"]) ?: Envelope.bool(o["share"]) ?: true,
                seenAlerts = (o["seenAlerts"] as? kotlinx.serialization.json.JsonArray)?.mapNotNull { Envelope.str(it) }.orEmpty(),
            )
        }
    }
}
