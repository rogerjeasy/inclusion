// Pathology Lens, rules half (mirror apps/web/src/records/notes/patterns.ts, checked against
// packages/conformance/records/notes.json): high-precision patterns that find trial facts in
// free-text reports and quote the exact words they relied on. A pattern that is not sure says
// nothing; every value still needs the patient's confirmation.
package app.inclusion.records

import app.inclusion.domain.engine.RawValue

private data class Hit(val id: String, val value: RawValue, val quote: String, val qualifier: String? = null)

private typealias Rule = (String) -> List<Hit>

private fun re(pattern: String) = Regex(pattern, RegexOption.IGNORE_CASE)

private fun MatchResult.quote(): String = value.trim()

private fun MatchResult.g(i: Int): String? = groups[i]?.value

private val POS = re("""^(?:positive|pos|detected|present|amplified|mutated|mutation detected)""")

// HER2 by ASCO/CAP: IHC 0 negative, 1+ low, 2+ needs ISH (negative ⇒ low, positive ⇒ positive),
// 3+ positive. A bare 2+ without ISH stays unknown. An IHC score is a single digit with a "+", or
// a digit right after "IHC"/"score"; never a FISH ratio or copy number ("ratio 1.3", "3.1 signals").
private val NOT_IHC = re("""\b(?:ratio|copy|copies|CEP17|signals?|average)\b""")

/** A sentence gap that may cross the dot of a decimal number ("ratio 1.3") but not a full stop. */
private const val GAP = """(?:[^.\n]|\.(?=\d))"""

private val her2: Rule = { text ->
    val out = ArrayList<Hit>()
    val ihcPlus = re("""\bHER-?2(?:/neu)?\b([^.\n]{0,40}?)\b([0-3])\s*\+""")
    val ihcWord = re("""\bHER-?2(?:/neu)?\b([^.\n]{0,55}?)\b(?:IHC|immunohistochemistry)\b\)?(?:\s+score)?\s*[:=]?\s*([0-3])(?![\d+]|\.\d)""")
    val ish = re("""\b(?:ISH|FISH|SISH|in situ hybridi[sz]ation)\b$GAP{0,100}?\b(negative|not amplified|non-?amplified|positive|amplified)\b""")
    val scores = (ihcPlus.findAll(text) + ihcWord.findAll(text))
        .filterNot { NOT_IHC.containsMatchIn(it.g(1) ?: "") }
        .sortedBy { it.range.first }
    for (m in scores) {
        when (m.g(2)?.toInt()) {
            0 -> out += Hit("her2_status", V.text("NEGATIVE"), m.quote(), "IHC 0")
            1 -> out += Hit("her2_status", V.text("LOW"), m.quote(), "IHC 1+")
            3 -> out += Hit("her2_status", V.text("POSITIVE"), m.quote(), "IHC 3+")
            2 -> {
                val after = text.substring(m.range.first, minOf(text.length, m.range.first + 200))
                val i = ish.find(after)
                if (i != null) {
                    val positive = Regex("^(?:positive|amplified)$", RegexOption.IGNORE_CASE).matches(i.g(1) ?: "")
                    out += Hit(
                        "her2_status",
                        V.text(if (positive) "POSITIVE" else "LOW"),
                        after.substring(0, i.range.last + 1).trim(),
                        if (positive) "IHC 2+/ISH-positive" else "IHC 2+/ISH-negative",
                    )
                }
            }
        }
    }
    out
}

/** A receptor result: an optional comparator and a percent, or a word. */
private const val RECEPTOR_VALUE = """(?:(<=|>=|<|>|≤|≥)?\s*(\d{1,3})\s*%|(positive|negative|pos|neg)\b)"""

/**
 * "ER" and "PR" are also the emergency room and a partial response. After the bare abbreviation
 * only receptor words may stand before the result ("ER 85%", "PR: negative", "ER (SP1) 90%");
 * "PR, with a 40% decrease" or "the ER with dyspnea; SpO2 88%" are not receptor results.
 */
private val RECEPTOR_GAP =
    re("""^(?:[\s:=(),/-]|\b(?:status|expression|staining|nuclear|IHC|by|is|was|score|clone|SP1|1D5|6F11|EP1|PgR636|16)\b)*$""")

private class Receptor(val m: MatchResult, val comparator: String?, val pct: Int?, val word: String?)

private fun receptorMatches(names: String, abbreviations: Regex, text: String): List<Receptor> =
    re("""\b($names)\b([^.\n%<>≤≥]{0,30}?)$RECEPTOR_VALUE""").findAll(text)
        .filterNot { abbreviations.containsMatchIn(it.g(1) ?: "") && !RECEPTOR_GAP.containsMatchIn(it.g(2) ?: "") }
        .map { Receptor(it, it.g(3), it.g(4)?.toInt(), it.g(5)) }
        .toList()

private fun below(c: String?) = c == "<" || c == "<=" || c == "≤"
private fun above(c: String?) = c == ">" || c == ">=" || c == "≥"

// ER: <1% negative, 1–10% "ER-low positive" (ASCO/CAP 2020), >10% positive. A bound that
// straddles a cut-off ("<5%", ">=10%") says nothing.
private val er: Rule = { text ->
    val out = ArrayList<Hit>()
    val l = re("""\b(?:ER|estrogen receptor|oestrogen receptor)[- ]low(?:\s+positive)?\b(?:\s*\(\s*\d{1,2}\s*%\s*\))?""").find(text)
    if (l != null) out += Hit("er_status", V.text("LOW"), l.quote())
    for (r in receptorMatches("estrogen receptor|oestrogen receptor|ER", re("^ER$"), text)) {
        if (l != null && r.m.range.first in l.range) continue
        val pct = r.pct
        val value = when {
            pct != null && pct <= 100 -> when {
                below(r.comparator) -> if (pct <= 1) "NEGATIVE" else null
                // ">10%" is positive; ">=10%" or ">5%" straddles the 10% cut-off.
                above(r.comparator) -> if (pct > 10 || (pct == 10 && r.comparator == ">")) "POSITIVE" else null
                else -> if (pct < 1) "NEGATIVE" else if (pct <= 10) "LOW" else "POSITIVE"
            }
            r.word != null -> if (r.word.lowercase().startsWith("pos")) "POSITIVE" else "NEGATIVE"
            else -> null
        }
        if (value != null) out += Hit("er_status", V.text(value), r.m.quote())
    }
    out
}

// PR: <1% negative, 1% or more positive.
private val pr: Rule = { text ->
    receptorMatches("progesterone receptor|PR|PgR", re("^(?:PR|PgR)$"), text).mapNotNull { r ->
        val pct = r.pct
        val value = when {
            pct != null && pct <= 100 -> when {
                below(r.comparator) -> if (pct <= 1) "NEGATIVE" else null
                above(r.comparator) -> if (pct >= 1) "POSITIVE" else null
                else -> if (pct < 1) "NEGATIVE" else "POSITIVE"
            }
            r.word != null -> if (r.word.lowercase().startsWith("pos")) "POSITIVE" else "NEGATIVE"
            else -> null
        }
        value?.let { Hit("pr_status", V.text(it), r.m.quote()) }
    }
}

// PD-L1 TPS as a number. "<1%" is recorded as 0; any other bound ("TPS >=50%", "<50%") is not an
// exact value, so it says nothing.
private val pdl1: Rule = { text ->
    val r = re("""\bPD-?L1\b[^.\n]{0,40}?\b(?:TPS|tumou?r proportion score)\b[^.\n\d<>≤≥]{0,15}(<=|>=|<|>|≤|≥)?\s*(\d{1,3})\s*%""")
    r.findAll(text).mapNotNull { m ->
        val comparator = m.g(1)
        val n = m.g(2)?.toIntOrNull()
        val value = if (comparator == null) n else if (comparator == "<" && n == 1) 0 else null
        if (value != null && value in 0..100) Hit("pdl1_tps_percent", V.num(value), m.quote()) else null
    }.toList()
}

/** A gene with a positive or negative result written right after it. */
private fun geneResult(id: String, gene: String, positive: String, negative: String = "NOT_DETECTED"): Rule {
    val r = re("""\b$gene\b(?:\s+(?:gene|fusion|rearrangement|mutation|status|testing|analysis))*\s*[:\-–]?\s*((?:not\s+detected|negative|no\s+\w+\s+detected|wild[- ]type|absent|detected|positive|present|rearranged|mutated|mutation detected|amplified)\b)""")
    val negWord = re("""not|negative|wild|absent|^no\b""")
    val rearranged = re("rearranged")
    return { text ->
        r.findAll(text).mapNotNull { m ->
            val word = (m.g(1) ?: "").trim()
            val value = when {
                negWord.containsMatchIn(word) -> negative
                POS.containsMatchIn(word) || rearranged.containsMatchIn(word) -> positive
                else -> null
            }
            value?.let { Hit(id, V.text(it), m.quote()) }
        }.toList()
    }
}

private val egfr: Rule = { text ->
    listOf(
        re("""\bEGFR\b[^.\n]{0,40}?\bexon\s*19\s*(?:deletion|del)\b""") to "EXON19_DEL",
        re("""\bEGFR\b[^.\n]{0,40}?\bL858R\b""") to "L858R",
        re("""\bEGFR\b[^.\n]{0,40}?\bexon\s*20\s*(?:insertion|ins)\b""") to "EXON20_INS",
        re("""\b(?:no\s+EGFR\s+mutations?\s+(?:was\s+|were\s+)?detected|EGFR\b[^.\n]{0,20}?\b(?:not detected|negative|wild[- ]type))""") to "NOT_DETECTED",
    ).mapNotNull { (r, value) -> r.find(text)?.let { Hit("egfr_status", V.text(value), it.quote()) } }
}

private val kras: Rule = { text ->
    listOfNotNull(
        re("""\bKRAS\b[^.\n]{0,20}?\bG12C\b(?![^.\n]{0,20}\bnot detected)""").find(text)?.let { Hit("kras_g12c_status", V.text("DETECTED"), it.quote()) },
        re("""\bKRAS\b[^.\n]{0,30}?\b(?:not detected|negative|wild[- ]type)\b""").find(text)?.let { Hit("kras_g12c_status", V.text("NOT_DETECTED"), it.quote()) },
    )
}

private val braf: Rule = { text ->
    listOfNotNull(
        re("""\bBRAF\b[^.\n]{0,20}?\bV600E\b(?![^.\n]{0,20}\bnot detected)""").find(text)?.let { Hit("braf_v600e_status", V.text("DETECTED"), it.quote()) },
        re("""\bBRAF\b[^.\n]{0,30}?\b(?:not detected|negative|wild[- ]type)\b""").find(text)?.let { Hit("braf_v600e_status", V.text("NOT_DETECTED"), it.quote()) },
    )
}

private val met: Rule = { text ->
    val pos = re("""\bMET\b[^.\n]{0,20}?\bexon\s*14\s*(?:skipping)?(?:\s*(?:mutation|alteration))?\b(?![^.\n]{0,20}\bnot detected)""").find(text)
    val neg = re("""\bMET\b(?:\s+exon\s*14)?[^.\n]{0,20}?\b(?:not detected|negative)\b""").find(text)
    listOfNotNull(
        if (pos != null && neg == null) Hit("met_exon14_status", V.text("DETECTED"), pos.quote()) else null,
        neg?.let { Hit("met_exon14_status", V.text("NOT_DETECTED"), it.quote()) },
    )
}

private val brca: Rule = { text ->
    val out = ArrayList<Hit>()
    val pos = re("""\bgermline\b[^.\n]{0,40}?\b(BRCA[12])\b[^.\n]{0,30}?\b(?:pathogenic|mutation|variant)\b""").find(text)
    if (pos != null && !re("""\b(?:no|negative|not)\b""").containsMatchIn(pos.value)) {
        out += Hit("germline_brca", V.text((pos.g(1) ?: "").uppercase()), pos.quote())
    }
    val neg = re("""\bgermline\b[^.\n]{0,40}?\bBRCA(?:1/2|1 and 2)?\b[^.\n]{0,30}?\b(?:negative|no pathogenic|not detected)\b|\bno\s+(?:pathogenic\s+)?germline\s+BRCA[^.\n]{0,20}""").find(text)
    if (neg != null) out += Hit("germline_brca", V.text("NEGATIVE"), neg.quote())
    out
}

private val histology: Rule = { text ->
    val out = listOf(
        re("""\binvasive\s+(?:ductal|duct)\s+carcinoma\b|\binvasive\s+carcinoma\s+of\s+no\s+special\s+type\b""") to "DUCTAL",
        re("""\binvasive\s+lobular\s+carcinoma\b""") to "LOBULAR",
        re("""\b(?:lung\s+)?adenocarcinoma(?:\s+of\s+the\s+lung)?\b""") to "ADENOCARCINOMA",
        re("""\bsquamous\s+cell\s+carcinoma\b""") to "SQUAMOUS",
        re("""\blarge\s+cell\s+carcinoma\b""") to "LARGE_CELL",
    ).mapNotNull { (r, value) -> r.find(text)?.let { Hit("histology", V.text(value), it.quote()) } }
    // Two different histologies in one report is ambiguous: say nothing.
    if (out.map { it.value }.toSet().size == 1) out.take(1) else emptyList()
}

private val ecog: Rule = { text ->
    re("""\bECOG(?:\s+performance\s+status)?(?:\s+(?:score|PS))?\s*(?:of|is|was|[:=])?\s*([0-4])\b""")
        .findAll(text).map { Hit("ecog", V.num(it.g(1)!!.toInt()), it.quote()) }.toList()
}

private val lvef: Rule = { text ->
    re("""\b(?:LVEF|left ventricular ejection fraction|ejection fraction)\b[^.\n\d]{0,20}(\d{2})(?:\s*[-–]\s*\d{2})?\s*%""")
        .findAll(text).map { it to it.g(1)!!.toInt() }.filter { it.second in 10..90 }
        .map { (m, v) -> Hit("lvef_percent", V.num(v), m.quote()) }.toList()
}

/** Stage written as I…IV with an optional A/B/C, reduced to facts-onc-1's values. */
internal fun stageValue(raw: String): String {
    val r = raw.uppercase().replace(Regex("\\s"), "")
    return when {
        r.startsWith("IV") -> "IV"
        r.startsWith("III") -> r
        r.startsWith("II") -> "II"
        else -> "I"
    }
}

private val stage: Rule = { text ->
    re("""\b(?:clinical\s+|pathologic(?:al)?\s+)?stage\s*[:]?\s*(IV[ABC]?|III[ABC]|II[AB]?|I[AB]?)\b""")
        .findAll(text).mapNotNull { m ->
            val value = stageValue(m.g(1) ?: "")
            if (value == "III") null else Hit("stage", V.text(value), m.quote())
        }.toList()
}

private val brain: Rule = brain@{ text ->
    val none = re("""\bno\s+(?:evidence\s+of\s+)?(?:intracranial|brain)\s+metasta(?:sis|ses|tic disease)\b""").find(text)
    if (none != null) return@brain listOf(Hit("brain_mets_status", V.text("NONE"), none.quote()))
    val active = re("""\b(?:new|enlarging|progressing|untreated)\b[^.\n]{0,30}?\b(?:intracranial|brain|cerebral)\s+(?:metasta\w*|lesions?)\b""").find(text)
    val noNew = re("""\bno new (?:intracranial )?lesions?\b""").containsMatchIn(text)
    if (active != null && !re("""\bno\s+new\b""").containsMatchIn(active.value) && !noNew) {
        return@brain listOf(Hit("brain_mets_status", V.text("ACTIVE"), active.quote()))
    }
    val stable = re("""\btreated\b[^.\n]{0,40}?\bmetasta\w*[^.\n]{0,40}?\bstable\b""").find(text)
    listOfNotNull(stable?.let { Hit("brain_mets_status", V.text("TREATED_STABLE"), it.quote()) })
}

private val measurable: Rule = measurable@{ text ->
    val no = re("""\b(?:no|non-?)\s*measurable\s+disease\b|\bnon-?measurable\b|\bevaluable(?:,| but) not measurable\b""").find(text)
    if (no != null) return@measurable listOf(Hit("measurable_disease", V.bool(false), no.quote()))
    val yes = re("""\bmeasurable disease\b(?:\s+(?:per|by)\s+RECIST(?:\s*(?:v(?:ersion)?\s*)?1\.1)?)?|\btarget lesions?\b(?:\s+per\s+RECIST(?:\s*1\.1)?)?""").find(text)
    listOfNotNull(yes?.let { Hit("measurable_disease", V.bool(true), it.quote()) })
}

private val RULES: List<Rule> = listOf(
    measurable, her2, er, pr, pdl1, egfr,
    geneResult("alk_status", "ALK", "REARRANGED"),
    geneResult("ros1_status", "ROS1", "REARRANGED"),
    geneResult("ret_status", "RET", "REARRANGED"),
    geneResult("ntrk_status", "NTRK[123]?", "REARRANGED"),
    geneResult("esr1_status", "ESR1", "MUTATED"),
    geneResult("pik3ca_status", "PIK3CA", "MUTATED"),
    kras, braf, met, brca, histology, ecog, lvef, stage, brain,
)

/** Facts with a freshness limit need the date they were measured. */
private fun isLabLike(id: String) = id == "ecog" || id == "lvef_percent"

/**
 * Reads one document with the rules. When two passages give one fact different values, both are
 * returned: the forge keeps the newest and shows the other as a contradiction.
 */
fun readNote(doc: NoteDoc): List<Candidate> {
    val seen = HashSet<String>()
    val out = ArrayList<Candidate>()
    for (rule in RULES) {
        for (h in rule(doc.text)) {
            if (!doc.text.contains(h.quote)) continue // the quote is always verbatim
            if (!seen.add("${h.id}=${RecordsJson.raw(h.value)}")) continue
            out += Candidate(
                id = h.id,
                value = h.value,
                method = FactMethod.DETERMINISTIC,
                source = FactSource(doc.document, title = doc.title, date = doc.date, quote = h.quote, ref = doc.ref),
                qualifier = h.qualifier,
                observedAt = if (doc.date != null && isLabLike(h.id)) doc.date else null,
            )
        }
    }
    return out
}
