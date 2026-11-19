package app.inclusion.infra

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertTrue

/** TRI-11: the shared vectors (packages/conformance/signing) verify identically on every platform. */
class SigningTest {
    private val dir: File by lazy {
        var d: File? = File(System.getProperty("user.dir")).absoluteFile
        while (d != null) {
            val c = File(d, "packages/conformance/signing")
            if (c.isDirectory) return@lazy c
            d = d.parentFile
        }
        error("packages/conformance/signing not found")
    }

    private fun text(name: String) = File(dir, name).readText()
    private val testKeys by lazy { parseTrustedKeys(text("test-keys.json")) }

    @Test
    fun `every vector verifies as expected`() {
        val verifier = ManifestVerifier(Result.success(testKeys), allowUnsigned = false)
        val vectors = Json.parseToJsonElement(text("vectors.json")).jsonObject.getValue("vectors").jsonArray
        assertTrue(vectors.size >= 8)
        for (v in vectors) {
            val o = v.jsonObject
            val name = o.getValue("name").jsonPrimitive.content
            val expect = o.getValue("expect").jsonPrimitive.content
            val got = verifier.check(o.getValue("manifest") as JsonObject)
            if (expect == "valid") assertEquals(ManifestCheck.Valid, got, name) else assertIs<ManifestCheck.Invalid>(got, name)
        }
    }

    @Test
    fun `the message covers every field in order, with no trailing newline`() {
        val valid = Json.parseToJsonElement(text("vectors.json")).jsonObject.getValue("vectors").jsonArray.first().jsonObject.getValue("manifest").jsonObject
        val m = manifestMessage(valid)!!
        assertEquals(
            listOf("inclusion-bundle-manifest-1", "oncology-us", "7", "/bundles/oncology-us-v7.bundle"),
            m.split("\n").take(4),
        )
        assertEquals(10, m.split("\n").size)
        assertTrue(!m.endsWith("\n"))
    }

    @Test
    fun `a build with keys rejects an unsigned manifest, and only a keyless debug build may fall back`() {
        val unsigned = buildMap { putAll(Json.parseToJsonElement(text("vectors.json")).jsonObject.getValue("vectors").jsonArray.first().jsonObject.getValue("manifest").jsonObject); remove("signature"); remove("keyId") }
        assertIs<ManifestCheck.Invalid>(ManifestVerifier(Result.success(testKeys), allowUnsigned = true).check(JsonObject(unsigned)))
        assertEquals(ManifestCheck.UnsignedAllowed, ManifestVerifier(Result.success(emptyList()), allowUnsigned = true).check(JsonObject(unsigned)))
        assertIs<ManifestCheck.Invalid>(ManifestVerifier(Result.success(emptyList()), allowUnsigned = false).check(JsonObject(unsigned)))
        // Keys that failed to load reject everything.
        assertIs<ManifestCheck.Invalid>(ManifestVerifier(Result.failure(KeysFileError("x")), allowUnsigned = true).check(JsonObject(unsigned)))
    }

    @Test
    fun `a key entry that fails to parse is an error, never dropped`() {
        assertEquals(1, testKeys.size)
        // The production keys parse, and the test key is never among them.
        val production = parseTrustedKeys(text("keys.json"))
        assertTrue(production.none { it.keyId == testKeys.single().keyId })
        assertTrue(production.all { it.key.algorithm == "EC" })
        assertFailsWith<KeysFileError> { parseTrustedKeys("""{"keys":[{"keyId":"k","alg":"ECDSA_P256_SHA256","spki":"bm90IGEga2V5"}]}""") }
        assertFailsWith<KeysFileError> { parseTrustedKeys("""{"keys":[{"keyId":"k","alg":"RSA","spki":"x"}]}""") }
        assertFailsWith<KeysFileError> { parseTrustedKeys("""{"keys":[{"alg":"ECDSA_P256_SHA256"}]}""") }
        assertFailsWith<KeysFileError> { parseTrustedKeys("""[]""") }
    }
}
