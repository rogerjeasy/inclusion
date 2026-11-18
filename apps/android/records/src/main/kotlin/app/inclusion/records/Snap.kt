// Report Snap grounding (REC-08). On-device text recognition gives the page's lines and where
// they are on the photo; each fact the on-device model proposes must quote words that are really
// on the page, and those words are what the app highlights. A quote that can't be found on the
// photo is dropped (fail closed), so every highlight points at the source phrase.
package app.inclusion.records

/** A rectangle on the photo, in its pixels. */
data class Box(val left: Int, val top: Int, val right: Int, val bottom: Int)

data class OcrLine(val text: String, val box: Box?)

data class OcrPage(val width: Int, val height: Int, val lines: List<OcrLine>) {
    val text: String get() = lines.joinToString("\n") { it.text }
}

/** Case, spacing and punctuation aside: what is compared between a quote and the page. */
internal fun normalizeForMatch(s: String): String =
    s.lowercase().replace('’', '\'').filter { it.isLetterOrDigit() || it == '+' || it == '%' }

/**
 * Where [quote] is on the page: the boxes of every line it spans (it may wrap). Empty when the
 * quote isn't on the page.
 */
fun locateQuote(page: OcrPage, quote: String): List<Box> {
    val needle = normalizeForMatch(quote)
    if (needle.length < 2) return emptyList()
    val hay = StringBuilder()
    val lineOf = ArrayList<Int>()
    page.lines.forEachIndexed { i, l ->
        for (ch in normalizeForMatch(l.text)) { hay.append(ch); lineOf += i }
    }
    val at = hay.indexOf(needle)
    if (at < 0) return emptyList()
    val lines = (at until at + needle.length).map { lineOf[it] }.distinct()
    return lines.mapNotNull { page.lines[it].box }
}

data class SnapFinding(val candidate: Candidate, val boxes: List<Box>)

/** Keeps only the model's facts whose quote is on the page, with where it is. */
fun groundOnPage(candidates: List<Candidate>, page: OcrPage): List<SnapFinding> = candidates.mapNotNull { c ->
    val q = c.source.quote ?: return@mapNotNull null
    val needle = normalizeForMatch(q)
    if (needle.length < 2 || !normalizeForMatch(page.text).contains(needle)) return@mapNotNull null
    // On the page; the recognizer may still have given no box for it: kept, shown unmarked.
    SnapFinding(c, locateQuote(page, q))
}
