// Hearth (PRV-14), the pure parts, mirroring apps/web/src/domain/hearth: the privacy ladder, the
// message envelope (format hearth-1) and its strict parsers, last-writer-wins merging, pairing
// codes and the short authentication string. Checked by packages/conformance/hearth.
package app.inclusion.domain.hearth

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

// ---------- the privacy ladder ----------

enum class JudgeRung { THIS_DEVICE, FAMILY_DEVICE, CLOUD, RULES_ONLY }

enum class SkipReason { NO_MODEL, FAMILY_OFF, NO_FAMILY_HOST, NO_CONSENT, CLOUD_OFF }

data class LadderInput(
    val deviceReady: Boolean,
    val familyAllowed: Boolean,
    val familyHostReady: Boolean,
    val cloudConsent: Boolean,
    val cloudAllowed: Boolean,
)

data class LadderChoice(val rung: JudgeRung, val skipped: List<Pair<JudgeRung, SkipReason>>)

object Ladder {
    val ORDER = listOf(JudgeRung.THIS_DEVICE, JudgeRung.FAMILY_DEVICE, JudgeRung.CLOUD, JudgeRung.RULES_ONLY)

    /** The highest rung available; only the opt-in backup can reach a cloud model. */
    fun choose(i: LadderInput): LadderChoice {
        val skipped = mutableListOf<Pair<JudgeRung, SkipReason>>()
        if (i.deviceReady) return LadderChoice(JudgeRung.THIS_DEVICE, skipped)
        skipped += JudgeRung.THIS_DEVICE to SkipReason.NO_MODEL
        if (i.familyAllowed && i.familyHostReady) return LadderChoice(JudgeRung.FAMILY_DEVICE, skipped)
        skipped += JudgeRung.FAMILY_DEVICE to (if (i.familyAllowed) SkipReason.NO_FAMILY_HOST else SkipReason.FAMILY_OFF)
        if (i.cloudConsent && i.cloudAllowed) return LadderChoice(JudgeRung.CLOUD, skipped)
        skipped += JudgeRung.CLOUD to (if (i.cloudConsent) SkipReason.CLOUD_OFF else SkipReason.NO_CONSENT)
        return LadderChoice(JudgeRung.RULES_ONLY, skipped)
    }
}

// ---------- pairing ----------

object Pairing {
    const val ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
    const val CODE_LENGTH = 16
    const val TTL_MINUTES = 15
    const val KEY_SALT = "hearth-pair-salt"
    const val KEY_INFO = "hearth-pair-key-v1"

    fun codeFromBytes(bytes: ByteArray): String {
        require(bytes.size == 10) { "pair-code-bytes" }
        var bits = 0
        var acc = 0
        val out = StringBuilder()
        for (b in bytes) {
            acc = (acc shl 8) or (b.toInt() and 0xff)
            bits += 8
            while (bits >= 5) {
                bits -= 5
                out.append(ALPHABET[(acc shr bits) and 31])
            }
            acc = acc and ((1 shl bits) - 1)
        }
        return out.toString()
    }

    fun normalize(raw: String): String? {
        val s = raw.uppercase().replace(Regex("[\\s-]"), "").replace('O', '0').replace('I', '1').replace('L', '1')
        if (s.length != CODE_LENGTH || s.any { it !in ALPHABET }) return null
        return s
    }

    fun format(code: String): String = code.chunked(4).joinToString(" ")

    /** The join link (the same as the web's): the code rides in the #fragment, never sent to a server. */
    fun joinLink(origin: String, code: String) = "${origin.trimEnd('/')}/circle/join#code=$code"

    /** What a scanned QR code holds: a join link (web or Android) or the bare code. Null otherwise. */
    fun codeFromScan(text: String): String? {
        val frag = Regex("(?:#|&)code=([A-Za-z0-9-]+)").find(text)?.groupValues?.get(1)
        return normalize(frag ?: text.trim())
    }
    fun idMaterial(code: String) = "hearth-pair-id:$code"
    fun sasMaterial(pairId: String, ownerPub: String, ownerSig: String, joinerPub: String, joinerSig: String) =
        "hearth-sas-v1:$pairId:$ownerPub:$ownerSig:$joinerPub:$joinerSig"

    /** Six digits: big-endian uint32 of the first 4 digest bytes, mod 10^6, as "123 456". */
    fun sasFromDigest(d: ByteArray): String {
        require(d.size >= 4)
        val n = ((d[0].toLong() and 0xff) shl 24) or ((d[1].toLong() and 0xff) shl 16) or
            ((d[2].toLong() and 0xff) shl 8) or (d[3].toLong() and 0xff)
        val s = (n % 1_000_000).toString().padStart(6, '0')
        return "${s.substring(0, 3)} ${s.substring(3)}"
    }
}

// ---------- envelope ----------

enum class CircleRole { owner, caregiver, viewer }

enum class DocKind { members, circle, caps, alerts, facts, results, screening, pulse }

object Envelope {
    const val FORMAT = 1
    const val JUDGE_PROMPT_PREFIX = "You check one patient's facts against clinical-trial criteria."
    /** The on-device audit's prompt (buildAuditPrompt's first line): the only other prompt a host runs. */
    const val AUDIT_PROMPT_PREFIX = "You check ONE statement about a patient against the FACTS."
    const val MAX_AUDIT_PROMPT_CHARS = 4_000
    const val MAX_AUDIT_REPLY_CHARS = 1_000
    const val BOX_INFO = "hearth-box-v1"
    val ALERT_MESSAGE_KEYS = setOf("hearth.alertMsg.redFlag", "hearth.alertMsg.test")
    val BOX_TTL_HOURS = mapOf("hearthDocs" to 720, "hearthInbox" to 24, "hearthKeys" to 720, "hearthPair" to 1)

    fun docAad(circle: String, docId: String, epoch: Int) = "hearth-doc:$circle:$docId:$epoch"
    fun inboxAad(circle: String, docId: String) = "hearth-inbox:$circle:$docId"
    fun keysAad(circle: String, docId: String) = "hearth-keys:$circle:$docId"
    fun pairAad(pairId: String, slot: String) = "hearth-pair:$pairId:$slot"
    fun docLabel(kind: DocKind, deviceId: String) = "hearth-doc-id:${kind.name}:$deviceId"
    fun keyIdMaterial(pub: String) = "hearth-kid:$pub"
    fun signingInput(aad: String, m: String) = "hearth-sig-v1\n$aad\n$m"

    fun sealedWithAlertKey(k: DocKind) = k == DocKind.members || k == DocKind.circle || k == DocKind.caps || k == DocKind.alerts
    fun canRead(role: CircleRole, k: DocKind) = role != CircleRole.viewer || sealedWithAlertKey(k)
    fun canWrite(role: CircleRole, k: DocKind) = when {
        role == CircleRole.owner -> true
        k == DocKind.caps -> true
        role == CircleRole.caregiver -> k == DocKind.facts || k == DocKind.alerts
        else -> false
    }

    private val DEVICE_ID = Regex("^[A-Za-z0-9_-]{11}$")
    private val PUB = Regex("^[A-Za-z0-9_-]{87}$")
    private val CIRCLE = Regex("^[A-Za-z0-9_-]{22}$")
    private val KEY = Regex("^[A-Za-z0-9_-]{43}$")
    private val SIG = Regex("^[A-Za-z0-9_-]{86}$")
    private val TIME = Regex("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$")
    private val FACT_ID = Regex("^[a-z][a-z0-9_]{1,63}$")
    private val NCT = Regex("^NCT\\d{8}$")
    private val ALERT_ID = Regex("^[A-Za-z0-9_-]{8,22}$")
    private val PARAM = Regex("^[a-z]{1,16}$")

    fun isDeviceId(e: JsonElement?) = str(e)?.let(DEVICE_ID::matches) == true
    fun isPub(e: JsonElement?) = str(e)?.let(PUB::matches) == true
    fun isTime(e: JsonElement?) = str(e)?.let(TIME::matches) == true
    private fun isCircle(e: JsonElement?) = str(e)?.let(CIRCLE::matches) == true
    private fun isSecret(e: JsonElement?) = str(e)?.let(KEY::matches) == true
    private fun isName(e: JsonElement?) = str(e)?.let { it.isNotBlank() && it.length <= 40 } == true

    fun str(e: JsonElement?): String? = (e as? JsonPrimitive)?.takeIf { it.isString }?.content
    fun int(e: JsonElement?): Int? = (e as? JsonPrimitive)?.takeIf { !it.isString }?.content?.toIntOrNull()
    fun bool(e: JsonElement?): Boolean? = (e as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
    private fun obj(e: JsonElement?) = e as? JsonObject
    private fun JsonObject.only(vararg keys: String) = this.keys.all { it in keys }

    fun parseJson(text: String): JsonElement? = runCatching { Json.parseToJsonElement(text) }.getOrNull()

    data class Signed(val m: String, val s: String)

    fun parseSigned(e: JsonElement?): Signed? {
        val o = obj(e) ?: return null
        if (!o.only("m", "s")) return null
        val m = str(o["m"]) ?: return null
        val s = str(o["s"]) ?: return null
        return if (m.length <= 200_000 && SIG.matches(s)) Signed(m, s) else null
    }

    fun parseAlert(e: JsonElement?): Boolean {
        val o = obj(e) ?: return false
        if (!o.only("kind", "key", "params", "at")) return false
        if (str(o["kind"]) !in setOf("RED_FLAG", "TEST") || str(o["key"]) !in ALERT_MESSAGE_KEYS || !isTime(o["at"])) return false
        val p = obj(o["params"]) ?: return false
        return p.size <= 4 && p.all { (k, v) -> PARAM.matches(k) && (str(v)?.length ?: 99) <= 40 }
    }

    fun parseMember(e: JsonElement?): Boolean {
        val o = obj(e) ?: return false
        return o.only("name", "role", "pub", "sig") && isName(o["name"]) &&
            str(o["role"]) in CircleRole.entries.map { it.name } && isPub(o["pub"]) && isPub(o["sig"])
    }

    fun parseCaps(e: JsonElement?): Boolean {
        val o = obj(e) ?: return false
        return o.only("name", "pub", "canHost", "autoServe") && isName(o["name"]) && isPub(o["pub"]) &&
            bool(o["canHost"]) != null && bool(o["autoServe"]) != null
    }

    private fun count(e: JsonElement?) = int(e)?.let { it in 0 until 1_000_000 } == true

    /** How many days of Daily Pulse the patient's device shares (older days are withdrawn). */
    const val PULSE_SHARE_DAYS = 14

    /**
     * The owner's sharing switches, in the circle document (every member reads them): shareRecords
     * covers facts, results and the screening summary, sharePulse the Daily Pulse days. Missing
     * means on; false means the owner withdrew that kind. Alerts are never covered.
     */
    val SHARING_KEYS = setOf("shareRecords", "sharePulse")
    private val PULSE_DATE = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    private val SYMPTOM_ID = Regex("^[a-z_]{1,32}$")

    /**
     * One day of Daily Pulse as the circle sees it: the triage level shown that day, the worst rating
     * (1 to 4) of each symptom felt and the temperature. Never the patient's words or a note.
     */
    fun parsePulseDay(e: JsonElement?): Boolean {
        val o = obj(e) ?: return false
        if (!o.only("level", "worst", "temperatureC")) return false
        if (o["level"] != null && str(o["level"]) !in listOf("RED", "AMBER", "GREEN")) return false
        val worst = obj(o["worst"]) ?: return false
        if (worst.size > 20 || !worst.all { (k, v) -> SYMPTOM_ID.matches(k) && int(v)?.let { it in 1..4 } == true }) return false
        val t = o["temperatureC"] ?: return true
        val c = (t as? JsonPrimitive)?.takeIf { !it.isString }?.content?.toDoubleOrNull() ?: return false
        return c in 30.0..45.0
    }

    private fun parseScreening(e: JsonElement?): Boolean {
        val o = obj(e) ?: return false
        return o.only("at", "trials", "possible", "conversation", "unknown", "rung") && isTime(o["at"]) &&
            count(o["trials"]) && count(o["possible"]) && count(o["conversation"]) && count(o["unknown"]) &&
            str(o["rung"]) in JudgeRung.entries.map { it.name }
    }

    private fun factValue(e: JsonElement?): Boolean {
        val o = obj(e) ?: return false
        if (!o.only("value", "observedAt", "complete", "qualifier")) return false
        val v = o["value"]
        val scalar = { x: JsonElement? -> x is JsonPrimitive && x !is JsonNull && (!x.isString || x.content.length <= 200) }
        val ok = scalar(v) || (v is JsonArray && v.size <= 50 && v.all { (str(it)?.length ?: 999) <= 100 })
        return ok && (o["observedAt"] == null || (str(o["observedAt"])?.length ?: 99) <= 10) &&
            (o["complete"] == null || bool(o["complete"]) != null) &&
            (o["qualifier"] == null || (str(o["qualifier"])?.length ?: 99) <= 40)
    }

    private fun validField(kind: DocKind, key: String, v: JsonElement?): Boolean {
        if (v == null || v is JsonNull) return true
        return when (kind) {
            DocKind.members -> DEVICE_ID.matches(key) && parseMember(v)
            DocKind.circle -> (key == "name" && isName(v)) ||
                (key == "clinicPhone" && str(v)?.let { Regex("^[+0-9 ()-]{3,24}$").matches(it) } == true) ||
                (key in SHARING_KEYS && bool(v) != null)
            DocKind.caps -> key == "device" && parseCaps(v)
            DocKind.alerts -> ALERT_ID.matches(key) && parseAlert(v)
            DocKind.facts -> FACT_ID.matches(key) && factValue(v)
            DocKind.results -> NCT.matches(key) && str(v) in setOf("POSSIBLE_MATCH", "NEEDS_CONVERSATION", "NOT_A_MATCH")
            DocKind.screening -> key == "last" && parseScreening(v)
            DocKind.pulse -> PULSE_DATE.matches(key) && parsePulseDay(v)
        }
    }

    data class Field(val v: JsonElement, val at: String, val by: String)
    data class CircleDoc(val kind: DocKind, val by: String, val fields: Map<String, Field>)

    fun parseCircleDoc(e: JsonElement?): CircleDoc? {
        val o = obj(e) ?: return null
        if (!o.only("t", "kind", "by", "fields") || str(o["t"]) != "doc" || !isDeviceId(o["by"])) return null
        val kind = DocKind.entries.firstOrNull { it.name == str(o["kind"]) } ?: return null
        val fieldsObj = obj(o["fields"]) ?: return null
        val by = str(o["by"])!!
        val out = linkedMapOf<String, Field>()
        for ((k, raw) in fieldsObj.entries.take(400)) {
            val f = obj(raw) ?: continue
            if (!f.only("v", "at", "by") || !f.containsKey("v") || !isTime(f["at"]) || !isDeviceId(f["by"])) continue
            if (!validField(kind, k, f["v"]) || str(f["by"]) != by) continue
            out[k] = Field(f["v"] ?: JsonNull, str(f["at"])!!, by)
        }
        return CircleDoc(kind, by, out)
    }

    fun parseOffer(e: JsonElement?): JsonObject? {
        val o = obj(e) ?: return null
        return o.takeIf {
            it.only("t", "v", "owner", "ownerSig", "ownerName", "role", "exp") && str(it["t"]) == "offer" && int(it["v"]) == FORMAT &&
                isPub(it["owner"]) && isPub(it["ownerSig"]) && isName(it["ownerName"]) &&
                str(it["role"]) in setOf("caregiver", "viewer") && isTime(it["exp"])
        }
    }

    fun parseAnswer(e: JsonElement?): JsonObject? {
        val o = obj(e) ?: return null
        return o.takeIf {
            it.only("t", "v", "pub", "sig", "name") && str(it["t"]) == "answer" && int(it["v"]) == FORMAT &&
                isPub(it["pub"]) && isPub(it["sig"]) && isName(it["name"])
        }
    }

    private val KEY_FIELDS = arrayOf("t", "v", "circle", "epoch", "role", "alertKey", "fullKey", "owner", "ownerSig", "name")

    private fun keysOk(o: JsonObject): Boolean {
        val role = str(o["role"]) ?: return false
        if (!isCircle(o["circle"]) || (int(o["epoch"]) ?: 0) < 1 || role !in CircleRole.entries.map { it.name }) return false
        if (!isSecret(o["alertKey"]) || !isDeviceId(o["owner"]) || !isPub(o["ownerSig"]) || !isName(o["name"])) return false
        return if (role == "viewer") o["fullKey"] == null else isSecret(o["fullKey"])
    }

    fun parseWelcome(e: JsonElement?): JsonObject? {
        val o = obj(e) ?: return null
        return o.takeIf { it.only(*KEY_FIELDS) && str(it["t"]) == "welcome" && int(it["v"]) == FORMAT && keysOk(it) }
    }

    fun parseRekey(e: JsonElement?): JsonObject? {
        val o = obj(e) ?: return null
        return o.takeIf { it.only(*KEY_FIELDS, "from") && str(it["t"]) == "rekey" && int(it["v"]) == FORMAT && isCircle(it["from"]) && keysOk(it) }
    }

    private val MSG_ID = Regex("^[A-Za-z0-9_-]{22}$")

    fun parseRequest(e: JsonElement?): JsonObject? {
        val o = obj(e) ?: return null
        if (!o.only("t", "v", "id", "from", "name", "prompt", "questions", "at", "audits") || str(o["t"]) != "judge-req" || int(o["v"]) != FORMAT) return null
        if (str(o["id"])?.let(MSG_ID::matches) != true || !isPub(o["from"]) || !isName(o["name"]) || !isTime(o["at"])) return null
        val prompt = str(o["prompt"]) ?: return null
        if (prompt.length > 12_000 || !prompt.startsWith(JUDGE_PROMPT_PREFIX)) return null
        val qs = o["questions"] as? JsonArray ?: return null
        if (qs.isEmpty() || qs.size > 5) return null
        val ok = qs.all { q ->
            val qo = obj(q)
            qo != null && qo.only("label", "qhash") && str(qo["label"])?.let { LABEL.matches(it) } == true &&
                str(qo["qhash"])?.let { Regex("^[A-Za-z0-9:_-]{1,80}$").matches(it) } == true
        }
        if (!ok) return null
        val audits = o["audits"] ?: return o
        val labels = qs.mapNotNull { str(obj(it)?.get("label")) }.toSet()
        return if (auditsOk(audits, labels)) o else null
    }

    private val LABEL = Regex("^q[1-5]$")

    /** 1 to 5 audit prompts, at most one per question of the batch, each a real audit prompt. */
    private fun auditsOk(e: JsonElement, labels: Set<String>): Boolean {
        val list = e as? JsonArray ?: return false
        if (list.isEmpty() || list.size > 5) return false
        val seen = mutableSetOf<String>()
        return list.all { a ->
            val ao = obj(a) ?: return@all false
            val label = str(ao["label"])
            val prompt = str(ao["prompt"])
            ao.only("label", "prompt") && label != null && label in labels && seen.add(label) &&
                prompt != null && prompt.length <= MAX_AUDIT_PROMPT_CHARS && prompt.startsWith(AUDIT_PROMPT_PREFIX)
        }
    }

    /** The host's audit readings: an object of at most 5 labels, each a string of at most 1000 characters. */
    private fun auditRepliesOk(e: JsonElement): Boolean {
        val o = obj(e) ?: return false
        return o.size <= 5 && o.all { (k, v) -> LABEL.matches(k) && (str(v)?.length ?: Int.MAX_VALUE) <= MAX_AUDIT_REPLY_CHARS }
    }

    /**
     * The host's side of the relayed audit: the labels its own judge reply answered APPLIES or
     * DOES_NOT_APPLY, read loosely (the requester's validator decides what counts), sorted.
     */
    fun relayAuditLabels(text: String): List<String> {
        val t = text.trim()
        val fenced = Regex("^```(?:json)?\\s*\\n?([\\s\\S]*?)\\n?```$").find(t)
        val payload = parseJson(fenced?.groupValues?.get(1)?.trim() ?: t)
        val list = (payload as? JsonObject)?.get("verdicts") ?: payload
        if (list !is JsonArray) return emptyList()
        val out = sortedSetOf<String>()
        for (item in list) {
            val io = obj(item) ?: continue
            val id = str(io["id"]) ?: continue
            if (!LABEL.matches(id)) continue
            val v = str(io["verdict"])
            if (v == "APPLIES" || v == "DOES_NOT_APPLY") out += id
        }
        return out.toList()
    }

    fun parseResponse(e: JsonElement?): JsonObject? {
        val o = obj(e) ?: return null
        if (!o.only("t", "v", "id", "status", "text", "audits") || str(o["t"]) != "judge-res" || int(o["v"]) != FORMAT) return null
        if (str(o["id"])?.let(MSG_ID::matches) != true) return null
        return when (str(o["status"])) {
            "OK" -> o.takeIf { (str(it["text"])?.length ?: Int.MAX_VALUE) <= 4_000 && (it["audits"]?.let(::auditRepliesOk) ?: true) }
            "DECLINED", "UNAVAILABLE" -> o.takeIf { it["text"] == null && it["audits"] == null }
            else -> null
        }
    }
}

// ---------- last-writer-wins ----------

object Lww {
    fun newer(a: Envelope.Field, b: Envelope.Field?): Boolean =
        b == null || (if (a.at != b.at) a.at > b.at else a.by > b.by)

    fun merge(maps: List<Map<String, Envelope.Field>>): Map<String, Envelope.Field> {
        val out = linkedMapOf<String, Envelope.Field>()
        for (m in maps) for ((k, f) in m) if (newer(f, out[k])) out[k] = f
        return out
    }

    fun values(map: Map<String, Envelope.Field>): Map<String, JsonElement> =
        map.filterValues { it.v !is JsonNull }.mapValues { it.value.v }
}

// ---------- host selection (packages/conformance/hearth/hosts.json) ----------

/** A device that may answer a relayed judge batch, as the verified roster knows it. */
data class HostCandidate(val deviceId: String, val role: CircleRole, val canHost: Boolean, val at: String)

object Hosts {
    const val FRESH_MS = 15 * 60_000L
    const val SKEW_MS = 5 * 60_000L

    /** Owner or caregiver only (never a viewer); recent and not from the future; compared as instants. */
    fun select(candidates: List<HostCandidate>, self: String, nowMs: Long): String? {
        var best: Pair<String, Long>? = null
        for (c in candidates) {
            if (c.deviceId == self || !c.canHost) continue
            if (c.role != CircleRole.owner && c.role != CircleRole.caregiver) continue
            val t = runCatching { java.time.Instant.parse(c.at).toEpochMilli() }.getOrNull() ?: continue
            if (t > nowMs + SKEW_MS || nowMs - t > FRESH_MS) continue
            val b = best
            if (b == null || t > b.second || (t == b.second && c.deviceId > b.first)) best = c.deviceId to t
        }
        return best?.first
    }
}
