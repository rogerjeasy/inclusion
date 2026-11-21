// The public test explainer's prompt (RBC-06), mirroring apps/web/src/domain/results/explainer.ts.
// It runs on a model instance that PREFERS THE CLOUD, so the prompt is a class with a private
// constructor and exactly one factory, which accepts only an id from the public test table and a
// language code: no patient value, date or report text can be passed in.
package app.inclusion.domain.results

class PublicTestPrompt private constructor(val testId: String, val language: String, val text: String) {
    companion object {
        val LANGUAGES = listOf("en", "fr", "es", "de", "it")
        private val NAMES = mapOf("en" to "English", "fr" to "French", "es" to "Spanish", "de" to "German", "it" to "Italian")

        /** The only way to build an explainer prompt. Null for anything outside the public table. */
        fun of(testId: String, language: String): PublicTestPrompt? {
            val test = publicTest(testId) ?: return null
            val lang = NAMES[language] ?: return null
            val text = listOf(
                "Explain what a ${test.name} test is, in $lang, for a person living with cancer.",
                "Use plain words at a grade 6 to 8 reading level, in at most 120 words.",
                "Say what it measures and why care teams order it. This is general, public information.",
                "Do not talk about any person’s results. Do not give a prognosis, a diagnosis or treatment advice.",
                "End by saying that the care team explains what a result means for each person.",
                "Public test code: ${test.loinc.firstOrNull() ?: test.id}.",
            ).joinToString("\n")
            return PublicTestPrompt(test.id, language, text)
        }
    }
}

const val MAX_EXPLANATION_CHARS = 900

private val FENCE = Regex("```[a-z]*\\n?|```", RegexOption.IGNORE_CASE)
private val MARKS = Regex("[*#_`]+")
private val TRAILING = Regex("\\s+\\n")

/** A model's explanation, cleaned: plain text, trimmed, bounded. Null when nothing usable is left. */
fun cleanExplanation(reply: String): String? {
    val t = reply.replace(FENCE, "").replace(MARKS, "").replace(TRAILING, "\n").trim()
    if (t.length < 20) return null
    return if (t.length > MAX_EXPLANATION_CHARS) t.substring(0, MAX_EXPLANATION_CHARS).trimEnd() + "…" else t
}
