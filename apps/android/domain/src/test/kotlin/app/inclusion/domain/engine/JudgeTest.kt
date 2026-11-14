package app.inclusion.domain.engine

import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class JudgeTest {
    private val base = ConformanceFiles.fixture("NCT99000001.json")
    private val facts: Facts =
        mapOf("age_years" to FactInput(RawValue.of(54)), "ecog" to FactInput(RawValue.of(1), observedAt = "2026-11-01"))
    private val summary = summarize(facts, "2026-11-20")

    private fun trialWith(nctId: String, soft: List<SoftQuestion>) = base.copy(nctId = nctId, hard = emptyList(), soft = soft)

    private fun q(id: String, qhash: String, factsList: List<String>, question: String = "Question $id?") =
        SoftQuestion(id, CriterionKind.INCLUSION, true, "x", question, question, factsList, qhash)

    private fun screenAll(trials: List<CriteriaProgram>) = screen(ScreenInput(facts, trials, null, emptyMap(), "2026-11-20"))

    // ---------- planJudging ----------

    @Test
    fun judgesASharedQuestionOnceWithTheUnionOfItsFacts() {
        val trials =
            listOf(
                trialWith("NCT99100001", listOf(q("s1", "sha256:aaaaaaaa", listOf("lvef_percent")))),
                trialWith("NCT99100002", listOf(q("s1", "sha256:aaaaaaaa", listOf("conditions")))),
            )
        val batches = planJudging(screenAll(trials), trials, emptyMap())
        assertEquals(
            listOf(JudgeBatch(listOf(JudgeQuestion("q1", "sha256:aaaaaaaa", "Question s1?", listOf("lvef_percent", "conditions"))))),
            batches,
        )
    }

    @Test
    fun capsBatchesSkipsCachedVerdictsAndOverLongQuestions() {
        val soft = (0 until 8).map { q("s${it + 1}", "sha256:0000000$it", listOf("ecog")) } + q("s9", "sha256:99999999", listOf("ecog"), "x".repeat(301))
        val trials = listOf(trialWith("NCT99100003", soft))
        val results = screenAll(trials)
        val batches = planJudging(results, trials, mapOf("sha256:00000000" to Verdict.APPLIES))
        assertEquals(listOf(5, 2), batches.map { it.questions.size })
        val planned = batches.flatMap { b -> b.questions.map { it.qhash } }
        assertFalse("sha256:00000000" in planned)
        assertFalse("sha256:99999999" in planned)
        assertEquals(listOf(3, 3, 2), planJudging(results, trials, emptyMap(), batchSize = 3).map { it.questions.size })
        assertEquals(listOf("q1", "q2", "q3"), planJudging(results, trials, emptyMap(), batchSize = 3)[1].questions.map { it.label })
    }

    @Test
    fun sortsByFactSignatureThenQhash() {
        val trials =
            listOf(
                trialWith(
                    "NCT99100004",
                    listOf(
                        q("s1", "sha256:b", listOf("conditions")), // 043
                        q("s2", "sha256:c", listOf("ecog", "age_years")), // 001,033
                        q("s3", "sha256:a", listOf("conditions")), // 043
                        q("s4", "sha256:d", listOf("not_a_fact")), // empty signature
                    ),
                ),
            )
        val order = planJudging(screenAll(trials), trials, emptyMap()).single().questions.map { it.qhash }
        assertEquals(listOf("sha256:d", "sha256:c", "sha256:a", "sha256:b"), order)
    }

    // ---------- buildJudgePrompt ----------

    @Test
    fun promptContainsTheSummaryAndCitableFactsAndStaysInBudget() {
        val prompt = buildJudgePrompt(summary, JudgeBatch(listOf(JudgeQuestion("q1", "sha256:x", "Is ECOG 0 or 1?", listOf("ecog")))))
        assertTrue(summary.text in prompt)
        assertTrue("q1 Is ECOG 0 or 1? [facts: F33]" in prompt)
        assertTrue(prompt.endsWith("\"facts\":[\"F\u2026\"]}]"))
        val five = JudgeBatch((0 until 5).map { JudgeQuestion("q${it + 1}", "h$it", "y".repeat(300), listOf("ecog")) })
        assertTrue(estimateTokens(buildJudgePrompt(summary, five)) <= 1100)
    }

    // ---------- validateJudgeReply ----------

    private val batch =
        JudgeBatch(
            listOf(
                JudgeQuestion("q1", "h1", "Is ECOG 0 or 1?", listOf("ecog")),
                JudgeQuestion("q2", "h2", "Adequate heart function?", listOf("lvef_percent")),
            ),
        )

    private fun run(text: String) = validateJudgeReply(JudgeReply.Text(text), batch, summary).map { it.verdict to it.reason }

    @Test
    fun acceptsACitedVerdictAndNeverUpgradesAnUnknown() {
        assertEquals(
            listOf(Verdict.APPLIES to ValidationReason.ACCEPTED, Verdict.UNKNOWN to ValidationReason.MODEL_UNKNOWN),
            run("""[{"id":"q1","verdict":"APPLIES","facts":["F33"]},{"id":"q2","verdict":"UNKNOWN","facts":[]}]"""),
        )
        val accepted = validateJudgeReply(JudgeReply.Text("""{"verdicts":[{"id":"q1","verdict":"DOES_NOT_APPLY","facts":["F33"]}]}"""), batch, summary)
        assertEquals(listOf("ecog"), accepted[0].facts)
        assertEquals(ValidationReason.MISSING, accepted[1].reason)
    }

    @Test
    fun checksEachQuestionInTheSameOrderAsTheReference() {
        val u = Verdict.UNKNOWN
        assertEquals(u to ValidationReason.CITED_UNAVAILABLE_FACT, run("""[{"id":"q2","verdict":"APPLIES","facts":["F34"]}]""")[1])
        assertEquals(u to ValidationReason.CITED_UNAVAILABLE_FACT, run("""[{"id":"q1","verdict":"APPLIES","facts":["F99"]}]""")[0])
        assertEquals(u to ValidationReason.CITED_FACT_NOT_IN_QUESTION, run("""[{"id":"q1","verdict":"APPLIES","facts":["F1"]}]""")[0])
        assertEquals(u to ValidationReason.CITED_UNAVAILABLE_FACT, run("""[{"id":"q1","verdict":"APPLIES","facts":["ecog"]}]""")[0])
        assertEquals(u to ValidationReason.CITED_UNAVAILABLE_FACT, run("""[{"id":"q1","verdict":"APPLIES","facts":["F33","F34"]}]""")[0])
        assertEquals(u to ValidationReason.INVALID_VERDICT, run("""[{"id":"q1","verdict":"applies","facts":[]}]""")[0])
        assertEquals(u to ValidationReason.UNCITED, run("""[{"id":"q1","verdict":"APPLIES","facts":[]}]""")[0])
        // Duplicates are checked before the verdict itself.
        assertEquals(u to ValidationReason.DUPLICATE, run("""[{"id":"q1","verdict":"X","facts":[]},{"id":"q1","verdict":"X","facts":[]}]""")[0])
        // The first bad citation decides the reason.
        assertEquals(u to ValidationReason.CITED_FACT_NOT_IN_QUESTION, run("""[{"id":"q1","verdict":"APPLIES","facts":["F1","F34"]}]""")[0])
    }

    @Test
    fun failsTheWholeBatchOnNonJsonAndWrongShapes() {
        val malformed = listOf("", "Sure! [{\"id\":\"q1\"}]", "[abc]", "[01]", "[{\"id\":\"q1\",}]", "```json\n[1]\n```x")
        val mismatched =
            listOf(
                """{"id":"q1"}""",
                """[{"id":1,"verdict":"APPLIES","facts":[]}]""",
                """[{"id":"q1","verdict":"APPLIES","facts":"F33"}]""",
                """[{"id":"q1","verdict":"APPLIES","facts":[33]}]""",
                """[{"id":"q1","verdict":"APPLIES","facts":["F33"],"reason":"x"}]""",
                """[{"id":"q1","facts":["F33"]}]""",
                """{"verdicts":[],"extra":1}""",
                """{"answers":[]}""",
                "null",
                "[null]",
                "\"[]\"",
            )
        for (text in malformed) assertEquals(setOf(ValidationReason.MALFORMED), run(text).map { it.second }.toSet(), text)
        for (text in mismatched) assertEquals(setOf(ValidationReason.SCHEMA_MISMATCH), run(text).map { it.second }.toSet(), text)
        // A duplicate key keeps the last value, as JSON.parse does.
        assertEquals(ValidationReason.ACCEPTED, run("""{"verdicts":[],"verdicts":[{"id":"q1","verdict":"APPLIES","facts":["F33"]}]}""")[0].second)
    }

    @Test
    fun acceptsToolArgumentsWithTheSameShapeRules() {
        val args = Json.parseToJsonElement("""{"verdicts":[{"id":"q1","verdict":"DOES_NOT_APPLY","facts":["F33"]}]}""")
        assertEquals(ValidationReason.ACCEPTED, validateJudgeReply(JudgeReply.Tool(args), batch, summary)[0].reason)
        val wrong = Json.parseToJsonElement("""{"answers":[]}""")
        assertTrue(validateJudgeReply(JudgeReply.Tool(wrong), batch, summary).all { it.reason == ValidationReason.SCHEMA_MISMATCH && !it.cacheable })
    }

    @Test
    fun treatsEverySdkFailureAsUnknownAndKeepsItOutOfTheCache() {
        for (error in JudgeError.entries) {
            val v = validateJudgeReply(JudgeReply.Error(error), batch, summary)
            assertTrue(v.all { it.verdict == Verdict.UNKNOWN && it.reason == ValidationReason.MODEL_ERROR && !it.cacheable })
            assertEquals(emptyMap(), mergeVerdicts(emptyMap(), v))
        }
    }

    @Test
    fun cachesAcceptedAndDefinitiveUnknownVerdictsButNotTransientFailures() {
        val v = validateJudgeReply(JudgeReply.Text("""[{"id":"q1","verdict":"DOES_NOT_APPLY","facts":["F33"]}]"""), batch, summary)
        assertEquals(mapOf("old" to Verdict.APPLIES, "h1" to Verdict.DOES_NOT_APPLY), mergeVerdicts(mapOf("old" to Verdict.APPLIES), v))
        val unknown = validateJudgeReply(JudgeReply.Text("""[{"id":"q1","verdict":"UNKNOWN","facts":[]},{"id":"q2","verdict":"APPLIES","facts":[]}]"""), batch, summary)
        assertEquals(mapOf("h1" to Verdict.UNKNOWN, "h2" to Verdict.UNKNOWN), mergeVerdicts(emptyMap(), unknown))
    }

    @Test
    fun recognizesExactlyWhatJsonParseAccepts() {
        for ((text, accepted) in jsonParseVerdicts) {
            assertEquals(accepted, isStrictJson(text), "JSON.parse(${Json.encodeToString(text)})")
            if (accepted) Json.parseToJsonElement(text) // kotlinx must parse everything JSON.parse does
        }
        assertFalse(isStrictJson("[".repeat(100_000))) // deep nesting cannot overflow the stack
    }

    @Test
    fun stripsOneFenceExactlyLikeTheReference() {
        for ((text, expected) in unfenceResults) assertEquals(expected, unfence(text), Json.encodeToString(text))
    }

    /** JSON.parse verdicts recorded with Node on each input. */
    private val jsonParseVerdicts = listOf(
        "[]" to true,
        "{}" to true,
        " [1] " to true,
        "[1,]" to false,
        "[01]" to false,
        "[1.]" to false,
        "[.5]" to false,
        "[-0]" to true,
        "[-]" to false,
        "[+1]" to false,
        "[1e5]" to true,
        "[1E+5]" to true,
        "[1e]" to false,
        "[0x10]" to false,
        "[NaN]" to false,
        "[Infinity]" to false,
        "[abc]" to false,
        "[true]" to true,
        "[True]" to false,
        "[nul]" to false,
        "[null]" to true,
        "['a']" to false,
        "[\"a\\x\"]" to false,
        "[\"\\u00e9\"]" to true,
        "[\"\\u00g9\"]" to false,
        "[\"a\tb\"]" to false,
        "[\"a\u2028b\"]" to true,
        "[1] x" to false,
        "[1]\n" to true,
        "{\"a\":1,}" to false,
        "{a:1}" to false,
        "{\"a\" 1}" to false,
        "{\"a\":1 \"b\":2}" to false,
        "[[[]]]" to true,
        "[[]" to false,
        "\"x\"" to true,
        "1" to true,
        "null" to true,
        "" to false,
        " " to false,
        "\uFEFF[]" to false,
        "[1,\n2]" to true,
        "{\"verdicts\":[],\"verdicts\":[1]}" to true,
        "[1]//c" to false,
        "[1 2]" to false,
        "[\"\\/\"]" to true,
        "[1e400]" to true,
        "[-1.5e-3]" to true,
        "{\"\":0}" to true,
        "[\u00A0]" to false,
        "[\u000B1]" to false,
    )

    /** unfence() outputs recorded with Node from judge.ts's regex. */
    private val unfenceResults = listOf(
        "```json\n[1]\n```" to "[1]",
        "```\n[1]\n```" to "[1]",
        "```json[1]```" to "[1]",
        "  ```json\n[1]\n```\n" to "[1]",
        "```JSON\n[1]\n```" to "JSON\n[1]",
        "```json\n[1]\n```\n```" to "[1]\n```",
        "\uFEFF```json\n[1]\n```\u00A0" to "[1]",
        "```json\u2028[1]\u2029```" to "[1]",
        "```json\n[1]\n```x" to "```json\n[1]\n```x",
        "\u001C[1]" to "\u001C[1]",
        "``` json \n [1] \n```" to "json \n [1]",
        "```\n```" to "",
        "[1]\n```" to "[1]\n```",
    )
}
