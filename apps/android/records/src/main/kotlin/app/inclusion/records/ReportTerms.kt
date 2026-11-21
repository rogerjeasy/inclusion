// Report words for the plain-language glossary (RBC-04), port of
// apps/web/src/application/results/reportTerms.ts: radiology and pathology words added to the
// bundled trial glossary. Explanations come from the string catalog (resultsGlossary_terms_*).
// The patterns and splits are checked against packages/conformance/results/results.json.
package app.inclusion.records

private fun ci(p: String) = Regex(p, RegexOption.IGNORE_CASE)

val REPORT_TERMS: List<Pair<String, List<Regex>>> = listOf(
    "nodule" to listOf(ci("\\bnodules?\\b")),
    "lesion" to listOf(ci("\\blesions?\\b")),
    "mass" to listOf(ci("\\bmass(?:es)?\\b")),
    "lymphNode" to listOf(ci("\\blymph nodes?\\b"), ci("\\blymphadenopathy\\b")),
    "effusion" to listOf(ci("\\beffusions?\\b")),
    "sclerotic" to listOf(ci("\\bsclerotic\\b"), ci("\\bblastic\\b")),
    "lytic" to listOf(ci("\\blytic\\b")),
    "enhancing" to listOf(ci("\\benhanc(?:ing|ement)\\b")),
    "opacity" to listOf(ci("\\bopacit(?:y|ies)\\b"), ci("\\bground[- ]glass\\b")),
    "characterize" to listOf(ci("\\bcharacteri[sz]e\\b")),
    "impression" to listOf(ci("\\bimpression\\b")),
    "comparison" to listOf(ci("\\bcomparison\\b")),
    "intracranial" to listOf(ci("\\bintracranial\\b")),
    "lobe" to listOf(ci("\\b(?:upper|middle|lower) lobe\\b")),
)

/** A term in a report: from the trial glossary or from the report words. */
sealed interface ResultTerm {
    val id: String
    data class Glossary(override val id: String) : ResultTerm
    data class Report(override val id: String) : ResultTerm
}

data class TermSegment(val text: String, val term: ResultTerm? = null)

/** The trial glossary plus the report words; one splitter for report sentences. */
class ReportGlossary(glossary: app.inclusion.records.Glossary) {
    private val combined = Glossary(glossary.terms.map { "g:${it.first}" to it.second } + REPORT_TERMS.map { "r:${it.first}" to it.second })

    fun segments(text: String): List<TermSegment> = combined.segments(text).map { s ->
        val t = s.term
        TermSegment(
            s.text,
            when {
                t == null -> null
                t.startsWith("g:") -> ResultTerm.Glossary(t.removePrefix("g:"))
                else -> ResultTerm.Report(t.removePrefix("r:"))
            },
        )
    }

    /** The distinct terms several sentences mention, in order of first appearance. */
    fun termsIn(sentences: List<String>): List<ResultTerm> =
        sentences.flatMap { s -> segments(s).mapNotNull { it.term } }.distinct()
}
