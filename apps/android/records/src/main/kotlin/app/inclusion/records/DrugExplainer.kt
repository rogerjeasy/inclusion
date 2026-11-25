// The public drug explainer's prompt ("What is capecitabine?", Visit Loop), mirroring
// apps/web/src/records/drugExplainer.ts. It runs on the same cloud-preferring model as the public
// test explainer, so the prompt is a class with a private constructor and exactly one factory, which
// accepts only a drug's canonical name from the bundled RxNorm table and a language code: a dose, a
// date or a note cannot become one. Conformance: packages/conformance/visits/drug-explainer.json.
package app.inclusion.records

class PublicDrugPrompt private constructor(
    /** The RxNorm ingredient name, lower case. */
    val drug: String,
    /** The most specific class, for the built-in glossary when no model answers. */
    val therapyClass: String,
    val language: String,
    val text: String,
) {
    companion object {
        private val NAMES = mapOf("en" to "English", "fr" to "French", "es" to "Spanish", "de" to "German", "it" to "Italian")

        /** The only way to build a drug explainer prompt. Null unless [name] is exactly a table name. */
        fun of(name: String, language: String, table: DrugTable): PublicDrugPrompt? {
            val e = table.entries.firstOrNull { it.name == name } ?: return null
            val lang = NAMES[language] ?: return null
            val text = listOf(
                "Explain what the medicine ${e.name} is, in $lang, for a person living with cancer.",
                "Use plain words at a grade 6 to 8 reading level, in at most 120 words.",
                "Say what kind of medicine it is and how it generally works. This is general, public information.",
                "Do not talk about any person’s treatment. Do not give doses, a prognosis or treatment advice.",
                "End by saying that the care team explains what a medicine means for each person.",
                "Public drug classes: ${e.classes.joinToString(", ")}." + (e.rxcui?.let { " RxNorm ingredient: $it." } ?: ""),
            ).joinToString("\n")
            return PublicDrugPrompt(e.name, e.primaryClass(), language, text)
        }
    }
}
