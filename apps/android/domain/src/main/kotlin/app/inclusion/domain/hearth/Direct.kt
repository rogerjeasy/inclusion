// Hearth direct link (format hearth-1): the WebRTC fast path between two circle members who are
// online at once. Mirrors apps/web/src/domain/hearth/direct.ts; packages/conformance/hearth/
// direct.json keeps the platforms identical.
//   - Signals (hello, offer, answer, bye) travel inside ordinary inbox ciphertexts, signed by the
//     writer and sealed to the recipient's roster key. ICE candidates ride inside the signed SDP.
//   - The signed offer or answer carries the sender's DTLS fingerprint; the SDP must state exactly
//     that one SHA-256 fingerprint, and the certificate seen on the wire must match it.
//   - Public STUN only, no TURN: with no direct path, the mailbox is used as before.
//   - Frames on the channel are mailbox items moved as they are (still sealed and signed).
package app.inclusion.domain.hearth

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant

enum class DirectRoute { DIRECT, MAILBOX }

enum class DirectStatus { DIRECT, CONNECTING, MAILBOX }

data class DirectSignal(
    val t: String,
    val sid: String,
    val from: String,
    val to: String,
    val at: String,
    val sdp: String? = null,
    val fp: String? = null,
)

data class DirectFrame(
    val circle: String,
    val box: String,
    val id: String,
    val ev: Int,
    val rk: String?,
    val ct: String,
    val iv: String,
)

object Direct {
    val PUBLIC_STUN_URLS = listOf("stun:stun.l.google.com:19302")
    const val STUN_HOST = "stun.l.google.com"
    const val DIRECT_HOST = "peer-to-peer (WebRTC)"
    const val SIGNAL_TTL_MS = 2 * 60_000L
    const val CONNECT_TIMEOUT_MS = 20_000L
    const val RETRY_MS = 2 * 60_000L
    const val MAX_SDP_CHARS = 16_000
    val BOXES = setOf("hearthDocs", "hearthInbox")
    val TYPES = setOf("rtc-hello", "rtc-offer", "rtc-answer", "rtc-bye")

    private val SID = Regex("^[A-Za-z0-9_-]{22}$")
    private val PUB = Regex("^[A-Za-z0-9_-]{87}$")
    private val DEVICE_ID = Regex("^[A-Za-z0-9_-]{11}$")
    private val FP = Regex("^sha-256 (?:[0-9A-F]{2}:){31}[0-9A-F]{2}$")
    private val FP_LINE = Regex("^a=fingerprint:(\\S+) (\\S+)\\s*$")
    private val B64 = Regex("^[A-Za-z0-9_-]*$")
    private val CIRCLE = Regex("^[A-Za-z0-9_-]{22}$")
    private val DOC_ID = Regex("^[A-Za-z0-9_-]{1,64}$")
    private const val MAX_CT_BYTES = 65_536
    private val MAX_CT_CHARS = (MAX_CT_BYTES * 4 + 2) / 3

    private fun str(e: JsonElement?) = Envelope.str(e)

    /** A decrypted message that is a direct-link signal (the relay reader leaves those alone). */
    fun isSignal(e: JsonElement?): Boolean = (e as? JsonObject)?.let { str(it["t"])?.startsWith("rtc-") } == true

    fun normalizeFingerprint(alg: String, hex: String): String? =
        "${alg.lowercase()} ${hex.uppercase()}".takeIf(FP::matches)

    /** The SDP's fingerprint only when it states exactly one, SHA-256; otherwise null (refused). */
    fun sdpFingerprint(sdp: String): String? {
        val found = mutableSetOf<String>()
        for (line in sdp.split(Regex("\\r?\\n"))) {
            val m = FP_LINE.matchEntire(line) ?: continue
            found += normalizeFingerprint(m.groupValues[1], m.groupValues[2]) ?: return null
        }
        return found.singleOrNull()
    }

    fun parseSignal(e: JsonElement?): DirectSignal? {
        val o = e as? JsonObject ?: return null
        if (!o.keys.all { it in setOf("t", "v", "sid", "from", "to", "at", "sdp", "fp") }) return null
        val t = str(o["t"])?.takeIf { it in TYPES } ?: return null
        if (Envelope.int(o["v"]) != Envelope.FORMAT) return null
        val sid = str(o["sid"])?.takeIf(SID::matches) ?: return null
        val from = str(o["from"])?.takeIf(PUB::matches) ?: return null
        val to = str(o["to"])?.takeIf(DEVICE_ID::matches) ?: return null
        if (!Envelope.isTime(o["at"])) return null
        val at = str(o["at"])!!
        val sdp = o["sdp"]
        val fp = o["fp"]
        if (t == "rtc-offer" || t == "rtc-answer") {
            val s = str(sdp)?.takeIf { it.isNotEmpty() && it.length <= MAX_SDP_CHARS } ?: return null
            val f = str(fp)?.takeIf(FP::matches) ?: return null
            if (sdpFingerprint(s) != f) return null
            return DirectSignal(t, sid, from, to, at, s, f)
        }
        if (sdp != null || fp != null) return null
        return DirectSignal(t, sid, from, to, at)
    }

    fun encodeSignal(s: DirectSignal): JsonObject = buildJsonObject {
        put("t", s.t); put("v", Envelope.FORMAT); put("sid", s.sid); put("from", s.from); put("to", s.to); put("at", s.at)
        s.sdp?.let { put("sdp", it) }
        s.fp?.let { put("fp", it) }
    }

    /** The smaller device id offers, so two devices never offer at once. */
    fun role(self: String, peer: String) = if (self < peer) "OFFER" else "ANSWER"

    fun fresh(at: String, nowMs: Long): Boolean {
        val t = runCatching { Instant.parse(at).toEpochMilli() }.getOrNull() ?: return false
        return kotlin.math.abs(nowMs - t) <= SIGNAL_TTL_MS
    }

    fun route(linkOpen: Boolean, fingerprintOk: Boolean, inRoster: Boolean, boxAllowed: Boolean) =
        if (linkOpen && fingerprintOk && inRoster && boxAllowed) DirectRoute.DIRECT else DirectRoute.MAILBOX

    fun parseFrame(e: JsonElement?): DirectFrame? {
        val o = e as? JsonObject ?: return null
        if (!o.keys.all { it in setOf("t", "v", "circle", "box", "id", "ev", "rk", "ct", "iv") }) return null
        if (str(o["t"]) != "frame" || Envelope.int(o["v"]) != Envelope.FORMAT) return null
        val circle = str(o["circle"])?.takeIf(CIRCLE::matches) ?: return null
        val box = str(o["box"])?.takeIf { it in BOXES } ?: return null
        val id = str(o["id"])?.takeIf(DOC_ID::matches) ?: return null
        val ev = Envelope.int(o["ev"])?.takeIf { it in 1..1_000_000 } ?: return null
        val rkEl = o["rk"]
        val rk = if (rkEl == null) null else (str(rkEl)?.takeIf(DEVICE_ID::matches) ?: return null)
        val ct = str(o["ct"])?.takeIf { B64.matches(it) && it.isNotEmpty() && it.length <= MAX_CT_CHARS } ?: return null
        val iv = str(o["iv"])?.takeIf { B64.matches(it) && it.length == 16 } ?: return null
        return DirectFrame(circle, box, id, ev, rk, ct, iv)
    }

    fun encodeFrame(f: DirectFrame): String = buildJsonObject {
        put("t", "frame"); put("v", Envelope.FORMAT); put("circle", f.circle); put("box", f.box); put("id", f.id); put("ev", f.ev)
        f.rk?.let { put("rk", it) }
        put("ct", f.ct); put("iv", f.iv)
    }.toString()

    // ---------- base64url (canonical, no padding) ----------

    private const val ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

    fun toBase64Url(bytes: ByteArray): String = buildString {
        var i = 0
        while (i < bytes.size) {
            val b0 = bytes[i].toInt() and 0xff
            val b1 = if (i + 1 < bytes.size) bytes[i + 1].toInt() and 0xff else 0
            val b2 = if (i + 2 < bytes.size) bytes[i + 2].toInt() and 0xff else 0
            val n = (b0 shl 16) or (b1 shl 8) or b2
            append(ALPHA[(n shr 18) and 63]); append(ALPHA[(n shr 12) and 63])
            if (i + 1 < bytes.size) append(ALPHA[(n shr 6) and 63])
            if (i + 2 < bytes.size) append(ALPHA[n and 63])
            i += 3
        }
    }

    fun fromBase64Url(s: String): ByteArray? {
        if (!B64.matches(s) || s.length % 4 == 1) return null
        val out = ByteArray(s.length * 3 / 4)
        var bits = 0
        var acc = 0
        var j = 0
        for (ch in s) {
            acc = (acc shl 6) or ALPHA.indexOf(ch)
            bits += 6
            if (bits >= 8) {
                bits -= 8
                out[j++] = ((acc shr bits) and 255).toByte()
            }
            acc = acc and ((1 shl bits) - 1)
        }
        if (acc != 0) return null
        return out
    }
}
