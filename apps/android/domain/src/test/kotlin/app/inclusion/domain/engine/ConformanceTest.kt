// Runs every shared conformance vector (OPS-04): one test per vector and expectation key, like
// apps/web/src/domain/engine/conformance.test.ts. The TypeScript and Swift engines run the same files.
package app.inclusion.domain.engine

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertTrue
import kotlin.test.fail

@RunWith(Parameterized::class)
class ConformanceTest(private val id: String, private val key: String) {
    companion object {
        private val vectors: Map<String, JsonObject> by lazy {
            ConformanceFiles.vectors().associateBy { it.getValue("id").jsonPrimitive.content }
        }
        private val outputs = HashMap<String, Map<String, JsonElement>>()

        @JvmStatic
        @Parameterized.Parameters(name = "{0}: {1}")
        fun cases(): List<Array<Any>> {
            check(vectors.isNotEmpty()) { "no conformance vectors to run" }
            return vectors.flatMap { (id, v) -> v.getValue("expect").jsonObject.keys.map { arrayOf<Any>(id, it) } }
        }

        @Synchronized
        private fun outputsOf(id: String): Map<String, JsonElement> =
            outputs.getOrPut(id) { Conformance.runVector(vectors.getValue(id)) }
    }

    @Test
    fun matchesExpectation() {
        val expected = vectors.getValue(id).getValue("expect").jsonObject.getValue(key)
        val actual = outputsOf(id)
        when (key) {
            "summaryMaxTokens" -> {
                val tokens = actual.getValue("summaryTokens").jsonPrimitive.int
                assertTrue(tokens <= expected.jsonPrimitive.int, "summary is $tokens tokens, over $expected")
            }
            in Conformance.SUBSET_KEYS ->
                if (!Conformance.matchesSubset(expected, actual[key])) fail("$id $key\nexpected (subset): $expected\nactual: ${actual[key]}")
            else ->
                if (!Conformance.deepEquals(expected, actual[key])) fail("$id $key\nexpected: $expected\nactual:   ${actual[key]}")
        }
    }
}
