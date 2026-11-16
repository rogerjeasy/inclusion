// The Kotlin glossary must split the shared example texts exactly like the web
// (packages/conformance/records/glossary.json).
package app.inclusion.records

import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class GlossaryConformanceTest {
    private val glossary by lazy { Glossary.parse(Shared.text("glossary.json")) }

    @Test
    fun splitsEveryExampleLikeTheWeb() {
        val examples = Shared.json("glossary.json").jsonObject.getValue("examples").jsonArray
        assertTrue(examples.isNotEmpty())
        for (e in examples) {
            val o = e.jsonObject
            val text = o.getValue("text").jsonPrimitive.content
            val expected = o.getValue("segments").jsonArray.map { s ->
                val so = s.jsonObject
                GlossarySegment(so.getValue("text").jsonPrimitive.content, so["term"]?.jsonPrimitive?.content)
            }
            assertEquals(expected, glossary.segments(text), text)
        }
    }

    @Test
    fun knowsEveryTermOnce() {
        assertEquals(glossary.ids.size, glossary.ids.toSet().size)
        assertTrue("washout" in glossary.ids)
    }
}
