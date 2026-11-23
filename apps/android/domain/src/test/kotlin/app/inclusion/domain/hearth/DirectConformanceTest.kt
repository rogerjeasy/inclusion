// The direct link's pure rules against packages/conformance/hearth/direct.json (the web runs the
// same file, and iOS will).
package app.inclusion.domain.hearth

import app.inclusion.domain.engine.ConformanceFiles
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertNull

class DirectConformanceTest {
    private val v: JsonObject = Json.parseToJsonElement(File(ConformanceFiles.root, "hearth/direct.json").readText()).jsonObject

    @Test
    fun publicStunOnly() {
        assertEquals(v["stunUrls"]!!.jsonArray.map { it.jsonPrimitive.content }, Direct.PUBLIC_STUN_URLS)
        assertEquals(v["signalTtlMs"]!!.jsonPrimitive.int.toLong(), Direct.SIGNAL_TTL_MS)
    }

    @Test
    fun fingerprints() {
        for (c in v["fingerprints"]!!.jsonArray.map { it.jsonObject }) {
            val want = c["expect"]!!.let { if (it is JsonNull) null else it.jsonPrimitive.content }
            assertEquals(want, Direct.sdpFingerprint(c["sdp"]!!.jsonPrimitive.content), c["name"].toString())
        }
    }

    @Test
    fun signals() {
        for (c in v["signals"]!!.jsonArray.map { it.jsonObject }) {
            val got = Direct.parseSignal(c["input"])
            assertEquals(c["ok"]!!.jsonPrimitive.boolean, got != null, c["name"].toString())
            if (got != null) assertEquals(got, Direct.parseSignal(Direct.encodeSignal(got)))
        }
        for (pair in v["isSignal"]!!.jsonArray) {
            val (raw, want) = pair.jsonArray
            assertEquals(want.jsonPrimitive.boolean, Direct.isSignal(raw), raw.toString())
        }
    }

    @Test
    fun rolesFreshnessAndRoutes() {
        for (r in v["roles"]!!.jsonArray) {
            val (a, b, want) = r.jsonArray.map { it.jsonPrimitive.content }
            assertEquals(want, Direct.role(a, b))
        }
        val now = Instant.parse(v["now"]!!.jsonPrimitive.content).toEpochMilli()
        for (f in v["fresh"]!!.jsonArray) {
            val (at, want) = f.jsonArray
            assertEquals(want.jsonPrimitive.boolean, Direct.fresh(at.jsonPrimitive.content, now), at.toString())
        }
        for (c in v["routes"]!!.jsonArray.map { it.jsonObject }) {
            val i = c["input"]!!.jsonObject
            fun b(k: String) = i[k]!!.jsonPrimitive.boolean
            assertEquals(c["expect"]!!.jsonPrimitive.content, Direct.route(b("linkOpen"), b("fingerprintOk"), b("inRoster"), b("boxAllowed")).name, i.toString())
        }
    }

    @Test
    fun frames() {
        for (c in v["frames"]!!.jsonArray.map { it.jsonObject }) {
            val f = Direct.parseFrame(c["input"])
            assertEquals(c["ok"]!!.jsonPrimitive.boolean, f != null, c["name"].toString())
            if (f != null) assertEquals(f, Direct.parseFrame(Json.parseToJsonElement(Direct.encodeFrame(f))))
        }
    }

    @Test
    fun base64url() {
        for (pair in v["base64url"]!!.jsonArray) {
            val (bytes, text) = pair.jsonArray
            val b = bytes.jsonArray.map { it.jsonPrimitive.int.toByte() }.toByteArray()
            assertEquals(text.jsonPrimitive.content, Direct.toBase64Url(b))
            assertContentEquals(b, Direct.fromBase64Url(text.jsonPrimitive.content))
        }
        for (bad in v["base64urlInvalid"]!!.jsonArray) assertNull(Direct.fromBase64Url(bad.jsonPrimitive.content))
    }

    @Test
    fun scannedCodes() {
        val code = "K7Q29MXAB3ZD4WTC"
        assertEquals("https://x.web.app/circle/join#code=$code", Pairing.joinLink("https://x.web.app/", code))
        assertEquals(code, Pairing.codeFromScan(Pairing.joinLink("https://x.web.app", code)))
        assertEquals(code, Pairing.codeFromScan("k7q2 9mxa b3zd 4wtc"))
        assertNull(Pairing.codeFromScan("https://example.com/"))
    }
}
