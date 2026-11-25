// Hearth's pure parts against the shared vectors in packages/conformance/hearth (the web and iOS
// run the same files).
package app.inclusion.domain.hearth

import app.inclusion.domain.engine.ConformanceFiles
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class HearthConformanceTest {
    private fun load(name: String): JsonObject =
        Json.parseToJsonElement(File(ConformanceFiles.root, "hearth/$name.json").readText()).jsonObject

    @Test
    fun ladder() {
        val cases = load("ladder")["cases"]!!.jsonArray
        assertEquals(32, cases.size)
        for (c in cases) {
            val i = c.jsonObject["input"]!!.jsonObject
            fun b(k: String) = i[k]!!.jsonPrimitive.boolean
            val got = Ladder.choose(LadderInput(b("deviceReady"), b("familyAllowed"), b("familyHostReady"), b("cloudConsent"), b("cloudAllowed")))
            val want = c.jsonObject["expect"]!!.jsonObject
            assertEquals(want["rung"]!!.jsonPrimitive.content, got.rung.name, i.toString())
            val skipped = want["skipped"]!!.jsonArray.map { it.jsonObject["rung"]!!.jsonPrimitive.content to it.jsonObject["reason"]!!.jsonPrimitive.content }
            assertEquals(skipped, got.skipped.map { it.first.name to it.second.name }, i.toString())
        }
    }

    @Test
    fun hosts() {
        val v = load("hosts")
        val now = java.time.Instant.parse(v["now"]!!.jsonPrimitive.content).toEpochMilli()
        for (c in v["cases"]!!.jsonArray.map { it.jsonObject }) {
            val cands = c["candidates"]!!.jsonArray.map { it.jsonObject }.map {
                HostCandidate(it["deviceId"]!!.jsonPrimitive.content, CircleRole.valueOf(it["role"]!!.jsonPrimitive.content),
                    it["canHost"]!!.jsonPrimitive.boolean, it["at"]!!.jsonPrimitive.content)
            }
            val want = c["expect"]!!.let { if (it is kotlinx.serialization.json.JsonNull) null else it.jsonPrimitive.content }
            assertEquals(want, Hosts.select(cands, v["self"]!!.jsonPrimitive.content, now), c["name"].toString())
        }
    }

    @Test
    fun relayAuditLabels() {
        val cases = load("envelope")["auditLabels"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }
        assertTrue(cases.isNotEmpty())
        for (c in cases) {
            val want = c["labels"]!!.jsonArray.map { it.jsonPrimitive.content }
            assertEquals(want, Envelope.relayAuditLabels(c["text"]!!.jsonPrimitive.content), c["name"].toString())
        }
    }

    @Test
    fun envelope() {
        val v = load("envelope")
        for (c in v["cases"]!!.jsonArray.map { it.jsonObject }) {
            val input = c["input"]
            val name = c["name"]!!.jsonPrimitive.content
            val out: Any? = when (c["parser"]!!.jsonPrimitive.content) {
                "doc" -> Envelope.parseCircleDoc(input)
                "alert" -> Envelope.parseAlert(input).takeIf { it }
                "offer" -> Envelope.parseOffer(input)
                "answer" -> Envelope.parseAnswer(input)
                "welcome" -> Envelope.parseWelcome(input)
                "rekey" -> Envelope.parseRekey(input)
                "request" -> Envelope.parseRequest(input)
                "response" -> Envelope.parseResponse(input)
                "signed" -> Envelope.parseSigned(input)
                else -> error("unknown parser")
            }
            assertEquals(c["valid"]!!.jsonPrimitive.boolean, out != null, name)
            c["fields"]?.let { f ->
                val want = f.jsonArray.map { it.jsonPrimitive.content }.sorted()
                assertEquals(want, (out as Envelope.CircleDoc).fields.keys.sorted(), name)
            }
        }
        val aad = v["aad"]!!.jsonObject
        val doc = aad["doc"]!!.jsonArray
        assertEquals(doc[3].jsonPrimitive.content, Envelope.docAad(doc[0].jsonPrimitive.content, doc[1].jsonPrimitive.content, doc[2].jsonPrimitive.int))
        val inbox = aad["inbox"]!!.jsonArray
        assertEquals(inbox[2].jsonPrimitive.content, Envelope.inboxAad(inbox[0].jsonPrimitive.content, inbox[1].jsonPrimitive.content))
        val keys = aad["keys"]!!.jsonArray
        assertEquals(keys[2].jsonPrimitive.content, Envelope.keysAad(keys[0].jsonPrimitive.content, keys[1].jsonPrimitive.content))
        val pair = aad["pair"]!!.jsonArray
        assertEquals(pair[2].jsonPrimitive.content, Envelope.pairAad(pair[0].jsonPrimitive.content, pair[1].jsonPrimitive.content))
        val label = aad["docLabel"]!!.jsonArray
        assertEquals(label[2].jsonPrimitive.content, Envelope.docLabel(DocKind.valueOf(label[0].jsonPrimitive.content), label[1].jsonPrimitive.content))
    }

    @Test
    fun lww() {
        for (c in load("lww")["cases"]!!.jsonArray.map { it.jsonObject }) {
            val maps = c["maps"]!!.jsonArray.map { m ->
                m.jsonObject.mapValues { (_, f) ->
                    val o = f.jsonObject
                    Envelope.Field(o["v"]!!, o["at"]!!.jsonPrimitive.content, o["by"]!!.jsonPrimitive.content)
                }
            }
            val want = c["expect"]!!.jsonObject.toMap()
            assertEquals(want, Lww.values(Lww.merge(maps)), c["name"].toString())
            assertEquals(want, Lww.values(Lww.merge(maps.reversed())), c["name"].toString())
        }
    }

    @Test
    fun pairing() {
        val v = load("pairing")
        for (p in v["normalize"]!!.jsonArray) {
            val (raw, want) = p.jsonArray.map { it.jsonPrimitive.content }
            assertEquals(want, Pairing.normalize(raw) ?: "")
        }
        for (p in v["display"]!!.jsonArray) {
            val (code, want) = p.jsonArray.map { it.jsonPrimitive.content }
            assertEquals(want, Pairing.format(code))
        }
        for (p in v["sasFromDigest"]!!.jsonArray) {
            val bytes = p.jsonArray[0].jsonArray.map { it.jsonPrimitive.int.toByte() }.toByteArray()
            assertEquals(p.jsonArray[1].jsonPrimitive.content, Pairing.sasFromDigest(bytes))
        }
        val crypto = load("crypto")
        val pc = crypto["pairCode"]!!.jsonObject
        val bytes = pc["bytes"]!!.jsonArray.map { it.jsonPrimitive.int.toByte() }.toByteArray()
        assertEquals(pc["code"]!!.jsonPrimitive.content, Pairing.codeFromBytes(bytes))
        val si = crypto["signingInput"]!!.jsonObject
        assertEquals(si["text"]!!.jsonPrimitive.content, Envelope.signingInput(si["aad"]!!.jsonPrimitive.content, si["m"]!!.jsonPrimitive.content))
        assertTrue(Ladder.ORDER.first() == JudgeRung.THIS_DEVICE)
    }
}
