// The Kotlin records port against the web's output (packages/conformance/records, generated and
// byte-checked by apps/web/src/records/nativeFixtures.test.ts).
package app.inclusion.records

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

object Shared {
    val root: File by lazy {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val c = File(dir, "packages/conformance/records")
            if (c.isDirectory) return@lazy c
            dir = dir.parentFile
        }
        error("packages/conformance/records not found")
    }
    fun text(path: String) = File(root, path).readText()
    fun json(path: String): JsonElement = Json.parseToJsonElement(text(path))
    val drugs by lazy { DrugTable.parse(text("drugs.json")) }
}

/** Numbers compare by value (47 == 47.0), as JSON does. */
fun normalize(e: JsonElement): JsonElement = when (e) {
    is JsonObject -> JsonObject(e.mapValues { normalize(it.value) })
    is JsonArray -> JsonArray(e.map(::normalize))
    is JsonPrimitive -> if (!e.isString && e.content != "true" && e.content != "false") JsonPrimitive(e.content.toDouble()) else e
    JsonNull -> e
}

class RecordsConformanceTest {
    @Test
    fun `every sample patient maps to the web's candidates`() {
        for (id in Samples.IDS) {
            val sample = Samples.parse(Shared.text(Samples.asset(id)))
            val expected = Shared.json("expected/$id.json").jsonObject
            val now = expected.getValue("now").jsonPrimitive.content
            val imp = mapFhir(resourcesOf(sample.bundle), now, Shared.drugs)
            val want = expected.getValue("candidates").jsonArray
            val got = imp.candidates.map(RecordsJson::candidate)
            for (i in 0 until maxOf(want.size, got.size)) {
                assertEquals(want.getOrNull(i)?.let(::normalize), got.getOrNull(i)?.let(::normalize), "$id candidate $i")
            }
            val wantTimeline = expected.getValue("timeline").jsonObject
            assertEquals(wantTimeline["metastaticLines"]?.let { (it as? JsonPrimitive)?.content?.toIntOrNull() }, imp.timeline.metastaticLines, "$id lines")
            assertEquals(wantTimeline.getValue("regimens").jsonArray.size, imp.timeline.regimens.size, "$id regimens")
            assertEquals(expected.getValue("notes").jsonPrimitive.int, imp.notes.size, "$id notes")
        }
    }

    @Test
    fun `Pathology Lens rules read every shared note like the web`() {
        for (v in Shared.json("notes.json").jsonArray) {
            val n = v.jsonObject.getValue("note").jsonObject
            val doc = NoteDoc(n.getValue("text").jsonPrimitive.content, DocumentKind.valueOf(n.getValue("document").jsonPrimitive.content))
            assertEquals(normalize(v.jsonObject.getValue("candidates")), normalize(JsonArray(readNote(doc).map(RecordsJson::candidate))), doc.text)
        }
    }

    @Test
    fun `intake answers are catalog facts waiting for confirmation`() {
        val rosa = Samples.parse(Shared.text(Samples.asset("rosa")))
        val store = forge(emptyMap(), rosa.intake, "2026-11-15T10:00:00Z")
        assertEquals(FactStatus.EXTRACTED, store.getValue("pregnancy_status").status)
        assertEquals(true, store.getValue("conditions").candidate.complete)
    }

    @Test
    fun `drug lookup prefers the longest name, aliases and RxCUI`() {
        assertEquals("trastuzumab deruxtecan", Shared.drugs.find("Enhertu 5.4 mg/kg IV")?.name)
        assertEquals("trastuzumab deruxtecan", Shared.drugs.find("trastuzumab deruxtecan-nxki")?.name)
        assertEquals("carboplatin", Shared.drugs.find("", "40048")?.name)
        assertNull(Shared.drugs.find("vitamin d"))
    }

    @Test
    fun `ZIP centroids decode like the web`() {
        val zip = ZipIndex(Shared.text("zip-centroids.txt"))
        assertEquals(33791, zip.size)
        val c = assertNotNull(zip.lookup("43210"))
        assertEquals(40.0, c.lat, 0.1)
        assertEquals(-83.0, c.lon, 0.1)
        assertNull(zip.lookup("00000"))
        assertEquals("43210", normalizeZip(" 43210-1234 "))
    }
}
