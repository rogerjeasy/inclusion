// Deterministic soft-question settler, ported from apps/web/src/domain/engine/settle.ts. The
// simplest soft questions (an ECOG range, a Karnofsky threshold read from ECOG, a lab value
// against a threshold, an age range) are answered by rules, so they never reach a model. It fails
// closed: a question is settled only when the WHOLE sentence matches a strict template, and only
// from confirmed, fresh facts the question lists; anything else returns null (the model decides).
// packages/conformance/vectors/settle-*.json keep the three engines identical.
//
// The regular expressions are the TypeScript ones with JavaScript semantics spelled out, so the
// JVM (tests) and Android's ICU engine read them alike: `\b` is an ASCII word-boundary lookaround,
// `\d` is [0-9], `\s` is the JS whitespace set, `.` excludes only JS line terminators, and `$` is
// `\z` (Java's `$` also matches before a final line terminator).
//
// Logic is three-valued (true, false, cannot tell): "A or B" is true when either side is true and
// false only when both are false; "A and B" is false when either is false and true only when both
// are true. A disjunct no template matches can only make the sentence true through the other side.
package app.inclusion.domain.engine

import kotlin.math.abs
import kotlin.math.max

private enum class Op(val symbol: String) {
    GE(">="),
    LE("<="),
    GT(">"),
    LT("<"),
    EQ("="),
    ;

    companion object {
        fun of(symbol: String): Op = entries.first { it.symbol == symbol }
    }
}

private sealed interface Expr {
    data class Cmp(val fact: String, val op: Op, val value: Double) : Expr

    data class In(val fact: String, val values: List<Double>) : Expr

    /** Karnofsky performance status, read from ECOG through [KPS_BANDS]. */
    data class Kps(val op: Op, val value: Double) : Expr

    data class All(val args: List<Expr>) : Expr

    data class AnyOf(val args: List<Expr>) : Expr

    /** "AST or ALT …", "AST/ALT …": read either way, so settled only when both sides agree. */
    data class Agree(val args: List<Expr>) : Expr

    /** A disjunct no template matches. */
    data object Open : Expr
}

/**
 * The Karnofsky scores each ECOG grade can correspond to: the union of the published conversion
 * tables (which disagree by one step), so a KPS question is settled only when the whole band agrees.
 */
val KPS_BANDS: List<Pair<Int, Int>> = listOf(90 to 100, 70 to 90, 50 to 70, 30 to 50, 10 to 30)

// ---------- JavaScript regex semantics ----------

/** `\b` before a word that starts with a word character. */
private const val B = "(?<![A-Za-z0-9_])"

/** `\b` after a word that ends with a word character. */
private const val E = "(?![A-Za-z0-9_])"

/** JS `.` without the s flag. */
private const val DOT = "[^\\n\\r\\u2028\\u2029]"

private const val D = "[0-9]"

private fun re(src: String): Regex = Regex(src)

// ---------- Evaluation ----------

private class Ctx(val facts: Facts, val allowed: Set<String>, val now: CivilDate)

/** A known numeric value of a fact the question lists, or null. */
private fun value(ctx: Ctx, fact: String): Double? {
    if (fact !in ctx.allowed) return null
    val r = resolveFact(ctx.facts, fact, ctx.now)
    return ((r as? Resolved.ScalarValue)?.value as? RawValue.Num)?.value
}

private fun compare(v: Double, op: Op, t: Double): Boolean {
    val eq = abs(v - t) <= 1e-9 * max(1.0, abs(t))
    return when (op) {
        Op.GE -> eq || v > t
        Op.LE -> eq || v < t
        Op.GT -> !eq && v > t
        Op.LT -> !eq && v < t
        Op.EQ -> eq
    }
}

private fun evaluate(e: Expr, ctx: Ctx): Boolean? =
    when (e) {
        is Expr.Cmp -> {
            val v = value(ctx, e.fact)
            when {
                v == null -> null
                // Completed years: someone who is 18 may be 18.0 or 18.9, so "older than 18" is
                // undecided at exactly 18.
                e.fact == "age_years" && e.op == Op.GT && v == e.value -> null
                else -> compare(v, e.op, e.value)
            }
        }
        is Expr.In -> value(ctx, e.fact)?.let { it in e.values }
        is Expr.Kps -> {
            val ecog = value(ctx, "ecog")
            val band = if (ecog != null && isInteger(ecog) && ecog >= 0 && ecog < KPS_BANDS.size) KPS_BANDS[ecog.toInt()] else null
            if (band == null || e.op == Op.EQ) {
                null
            } else {
                val lo = compare(band.first.toDouble(), e.op, e.value)
                val hi = compare(band.second.toDouble(), e.op, e.value)
                if (lo == hi) lo else null
            }
        }
        is Expr.All -> {
            val vs = e.args.map { evaluate(it, ctx) }
            if (false in vs) false else if (vs.all { it == true }) true else null
        }
        is Expr.AnyOf -> {
            val vs = e.args.map { evaluate(it, ctx) }
            if (true in vs) true else if (vs.all { it == false }) false else null
        }
        is Expr.Agree -> {
            val vs = e.args.map { evaluate(it, ctx) }
            if (vs.any { it == null }) null else if (vs.all { it == vs[0] }) vs[0] else null
        }
        Expr.Open -> null
    }

// ---------- Normalization ----------

private val COMPARATORS: List<Pair<Regex, String>> =
    listOf(
        re(
            "$B(?:greater than or equal to|more than or equal to|higher than or equal to|equal to or greater than|equal to or more than|equal to or higher than|not less than|no less than|at least|a minimum of|at or above)$E",
        ) to " >= ",
        re(
            "$B(?:less than or equal to|lower than or equal to|equal to or less than|equal to or lower than|not more than|no more than|not greater than|no greater than|not higher than|no higher than|not exceeding|not to exceed|at most|a maximum of|at or below)$E",
        ) to " <= ",
        re("$B(?:greater than|more than|higher than|in excess of|above|over)$E") to " > ",
        re("$B(?:less than|lower than|fewer than|below|under)$E") to " < ",
    )

private val N_SPACES = re("[\\u00a0\\u2009\\u202f]")
private val N_QUOTES = re("[\\u2018\\u2019]")
private val N_LE = re("[≤⩽]")
private val N_GE = re("[≥⩾]")
private val N_TIMES = re("[×✕]")
private val N_DASH = re("[\\u2010\\u2011\\u2013\\u2014\\u2212]")
private val N_MICRO = re("[\\u00b5\\u03bc]")
private val N_MCL = re("${B}mcl$E")
private val N_OPS = re("$JS_SPACE*(<=|>=|<|>)$JS_SPACE*")
private val N_TIMES_BEFORE = re("($D)x(?![a-z])")
private val N_TIMES_ULN = re("($D)x(?=uln)")
private val N_WS = re("$JS_SPACE+")
private val N_TRAILING_DOT = re("\\.\\z")

/** Lower case, one spelling per symbol, comparator words turned into symbols. */
private fun normalize(q: String): String {
    var s =
        q.replace(N_SPACES, " ")
            .replace(N_QUOTES, "'")
            .replace(N_LE, "<=")
            .replace(N_GE, ">=")
            .replace(N_TIMES, "x")
            .replace(N_DASH, "-")
            .replace(N_MICRO, "u")
            .replace("⁹", "^9")
            .replace("³", "^3")
            .replace("²", "2")
            .lowercase()
            .replace(N_MCL, "ul")
            .replace("=<", "<=")
            .replace("=>", ">=")
    for ((regex, sym) in COMPARATORS) s = s.replace(regex, sym)
    s =
        s.replace(N_OPS, " $1 ")
            .replace(N_TIMES_BEFORE, "$1 x")
            .replace(N_TIMES_ULN, "$1 x ")
            .replace(N_WS, " ")
            .replace("( ", "(")
            .replace(" )", ")")
    return jsTrim(s).replaceFirst(N_TRAILING_DOT, "")
}

// ---------- Lab thresholds ----------

private enum class UnitClass { COUNT, HGB, ULN, CRCL, EGFR, PCT }

/** A spelling of a unit and what to divide by to reach the catalog's unit. */
private class LabUnit(src: String, val div: Double) {
    val regex = re("^(?:$src)(?=\\z|[ )])")
}

private val UNITS: Map<UnitClass, List<LabUnit>> =
    mapOf(
        // 10^9/L. Superscripts lost in copy ("x 109/L") are still 10^9/L: nothing else reads that way.
        UnitClass.COUNT to
            listOf(
                LabUnit("""x ?10 ?(?:\^|e|\*{1,2})? ?9 ?(?:cells ?)?\/ ?l""", 1.0),
                LabUnit("""(?:x ?10 ?(?:\^|e|\*{1,2})? ?3|k) ?(?:cells ?)?\/ ?(?:ul|mm\^?3|cumm|cu ?mm)""", 1.0),
                LabUnit("""(?:cells ?)?\/ ?(?:ul|mm\^?3|cumm|cu ?mm)""", 1000.0),
            ),
        UnitClass.HGB to listOf(LabUnit("""g ?\/ ?dl""", 1.0), LabUnit("""g ?\/ ?l""", 10.0)),
        UnitClass.ULN to
            listOf(
                LabUnit(
                    """(?:x|times) (?:the )?(?:institutional )?(?:uln|upper limits? of (?:the )?normal(?: range)?(?: \((?:uln|iuln)\))?)""",
                    1.0,
                ),
            ),
        UnitClass.CRCL to listOf(LabUnit("""ml ?\/ ?min(?:ute)?(?! ?(?:\/|per) ?1\.73)""", 1.0)),
        UnitClass.EGFR to listOf(LabUnit("""ml ?\/ ?min(?:ute)? ?(?:\/|per) ?1\.73 ?m\^?2""", 1.0)),
        UnitClass.PCT to listOf(LabUnit("%|percent", 1.0)),
    )

/** A lab the sentence may name; matched only exactly at a position (the TypeScript sticky flag). */
private class Subject(val fact: String, val cls: UnitClass, src: String) {
    val regex = re("(?:serum |plasma )?(?:$src)(?![a-z0-9])")
}

private val SUBJECTS: List<Subject> =
    listOf(
        Subject("anc", UnitClass.COUNT, """(?:absolute neutrophil count|absolute neutrophils|neutrophil count|neutrophils|anc)(?: \(anc\))?"""),
        Subject("platelets", UnitClass.COUNT, """(?:platelet count|platelets|plt)(?: \(plt\))?"""),
        Subject("hemoglobin", UnitClass.HGB, """(?:hemoglobin|haemoglobin|hgb|hb)(?: \((?:hgb|hb)\))?"""),
        Subject("bilirubin_x_uln", UnitClass.ULN, """(?:total serum bilirubin|total bilirubin|bilirubin)(?: \((?:total|tbili|tbil|bili)\))?"""),
        Subject("ast_x_uln", UnitClass.ULN, """(?:aspartate aminotransferase|aspartate transaminase|ast|sgot)(?: \((?:ast|sgot)\))?"""),
        Subject("alt_x_uln", UnitClass.ULN, """(?:alanine aminotransferase|alanine transaminase|alt|sgpt)(?: \((?:alt|sgpt)\))?"""),
        Subject("creatinine_clearance", UnitClass.CRCL, """(?:(?:calculated |estimated )?creatinine clearance|crcl)(?: \(crcl\))?"""),
        Subject("estimated_gfr", UnitClass.EGFR, """(?:estimated glomerular filtration rate|estimated gfr|egfr)(?: \(egfr\))?"""),
        Subject("lvef_percent", UnitClass.PCT, """(?:left ventricular ejection fraction|lvef)(?: \(lvef\))?"""),
    )

private const val NUM = "($D{1,3}(?:,$D{3})+|$D+(?:\\.$D+)?|\\.$D+)"

private fun num(s: String): Double = s.replace(",", "").toDouble()

private val T_PRE = re("^(<=|>=|<|>) $NUM ?")
private val T_BARE = re("^$NUM ?")
private val T_POST = re("^ ?or (more|greater|higher|>|less|lower|fewer|<)(?![a-z])")
private val T_RESTATED = re("^\\($NUM ?($DOT*)\\)\\z")
private val LESS_WORDS = setOf("less", "lower", "fewer", "<")

/** A unit of [cls] at the start of [s]: its divisor and length. */
private fun matchUnit(s: String, cls: UnitClass): Pair<Double, Int>? {
    for (u in UNITS.getValue(cls)) {
        val m = u.regex.find(s) ?: continue
        return u.div to m.value.length
    }
    return null
}

private class Threshold(val op: Op, val value: Double)

/** `<op> <number> <unit>` or `<number> <unit> or more|less`, then an optional equal restatement. */
private fun threshold(s: String, cls: UnitClass): Threshold? {
    val op: Op
    val n: Double
    val rest: String
    val pre = T_PRE.find(s)
    if (pre != null) {
        op = Op.of(pre.groupValues[1])
        val (div, len) = matchUnit(s.substring(pre.value.length), cls) ?: return null
        n = num(pre.groupValues[2]) / div
        rest = jsTrim(s.substring(pre.value.length + len))
    } else {
        val bare = T_BARE.find(s) ?: return null
        val (div, len) = matchUnit(s.substring(bare.value.length), cls) ?: return null
        n = num(bare.groupValues[1]) / div
        val post = T_POST.find(s.substring(bare.value.length + len)) ?: return null
        op = if (post.groupValues[1] in LESS_WORDS) Op.LE else Op.GE
        rest = jsTrim(s.substring(bare.value.length + len + post.value.length))
    }
    if (rest.isEmpty()) return Threshold(op, n)
    // "100,000/mm3 (100 x 10^9/L)": a restatement in another unit, accepted only when it is equal.
    val restated = T_RESTATED.find(rest) ?: return null
    val unitText = restated.groupValues[2]
    val (div, len) = matchUnit(unitText, cls) ?: return null
    if (len != unitText.length) return null
    return if (compare(num(restated.groupValues[1]) / div, Op.EQ, n)) Threshold(op, n) else null
}

private val L_CONN = re("(,? and |,? or |, | ?\\/ ?| & )")
private val L_OR = re("or|\\/")
private val L_AND = re("and|&")
private val L_NOUN = re("^ (?:liver enzyme levels?|liver enzymes|levels?|counts?|values?|concentrations?)(?![a-z])")
private val L_VERB = re("^ (?:are both|is both|are each|both|each|are|is|must be|of|:)(?![a-z])")

private fun subjectAt(s: String, pos: Int): Pair<Subject, Int>? {
    if (pos > s.length) return null
    for (x in SUBJECTS) {
        val m = x.regex.matchAt(s, pos) ?: continue
        return x to m.range.last + 1
    }
    return null
}

/** "ast and alt <= 3 x uln", "both alt and ast are <= 2.5 x institutional uln", "lvef >= 50%". */
private fun lab(s: String, both: Boolean): Expr? {
    val found = ArrayList<Subject>()
    val conns = HashSet<String>()
    var pos = 0
    while (true) {
        val (subj, end) = subjectAt(s, pos) ?: break
        found += subj
        pos = end
        val c = (if (pos <= s.length) L_CONN.matchAt(s, pos) else null) ?: break
        if (subjectAt(s, pos + c.value.length) == null) break
        conns += if (L_OR.containsMatchIn(c.value)) "or" else if (L_AND.containsMatchIn(c.value)) "and" else ","
        pos += c.value.length
    }
    if (found.isEmpty()) return null
    if ("and" in conns && "or" in conns) return null
    if ("," in conns && "and" !in conns && "or" !in conns) return null
    if (both && (found.size < 2 || "and" !in conns)) return null
    val cls = found[0].cls
    if (found.any { it.cls != cls }) return null
    val rest = s.substring(pos).replaceFirst(L_NOUN, "").replaceFirst(L_VERB, "")
    if (!rest.startsWith(" ")) return null
    val t = threshold(rest.substring(1), cls) ?: return null
    val args: List<Expr> = found.map { it.fact }.distinct().map { Expr.Cmp(it, t.op, t.value) }
    if (args.size == 1) return args[0]
    return if ("or" in conns) Expr.Agree(args) else Expr.All(args)
}

// ---------- Performance status ----------

private val ECOG_RE =
    re(
        """^(?:eastern cooperative oncology group \(ecog\)|ecog ?\/ ?who|who ?\/ ?ecog|ecog|zubrod)(?: performance status| performance score| ps)?(?: \((?:ecog |who )?ps\))?(?: score| grade)?(?: (?:of|is|=|:))? ($DOT+)\z""",
    )
private val ECOG_RANGE = re("""^(?:from )?([0-5]) ?(?:-|to|through) ?([0-5])(?: \(inclusive\))?\z""")
private val ECOG_BETWEEN = re("""^between ([0-5]) and ([0-5])(?: \(inclusive\))?\z""")
private val ECOG_LIST = re("""^[0-5](?:, [0-5])*,? (?:or|and) [0-5]\z""")
private val ECOG_SLASH = re("""^[0-5] ?\/ ?[0-5]\z""")
private val ECOG_DIGIT = re("[0-5]")
private val ECOG_CMP = re("""^(<=|>=|<|>) ([0-5])\z""")
private val ECOG_OR = re("""^([0-5]) or (less|lower|better|<|more|greater|higher|worse|>)\z""")
private val ECOG_ONE = re("""^([0-5])\z""")
private val ECOG_LESS = setOf("less", "lower", "better", "<")

/** "0-2", "0 to 2", "0, 1, or 2", "<= 1", "2 or less", "1". */
private fun ecog(s: String): Expr? {
    val v = ECOG_RE.find(s)?.groupValues?.get(1) ?: return null
    val range = ECOG_RANGE.find(v) ?: ECOG_BETWEEN.find(v)
    if (range != null) {
        val lo = range.groupValues[1].toInt()
        val hi = range.groupValues[2].toInt()
        if (lo > hi) return null
        return Expr.In("ecog", (lo..hi).map { it.toDouble() })
    }
    if (ECOG_LIST.containsMatchIn(v) || ECOG_SLASH.containsMatchIn(v)) {
        return Expr.In("ecog", ECOG_DIGIT.findAll(v).map { it.value.toDouble() }.toList())
    }
    ECOG_CMP.find(v)?.let { return Expr.Cmp("ecog", Op.of(it.groupValues[1]), it.groupValues[2].toDouble()) }
    ECOG_OR.find(v)?.let {
        val op = if (it.groupValues[2] in ECOG_LESS) Op.LE else Op.GE
        return Expr.Cmp("ecog", op, it.groupValues[1].toDouble())
    }
    ECOG_ONE.find(v)?.let { return Expr.In("ecog", listOf(it.groupValues[1].toDouble())) }
    return null
}

private val KPS_RE =
    re(
        """^(?:karnofsky performance status|karnofsky performance score|karnofsky performance scale|karnofsky score|karnofsky index|karnofsky|kps)(?: \(kps\))?(?: score)?(?: (?:of|is|:))? ($DOT+)\z""",
    )
private val KPS_CMP = re("""^(<=|>=|<|>) ($D{1,3}) ?(?:%|percent)?\z""")
private val KPS_OR = re("""^($D{1,3}) ?(?:%|percent)? or (more|greater|higher|better|>)\z""")

/** "kps >= 70%", "karnofsky performance status of 70 or higher". Lansky is never mapped. */
private fun kps(s: String): Expr? {
    val v = KPS_RE.find(s)?.groupValues?.get(1) ?: return null
    val op: Op
    val n: Double
    val cmp = KPS_CMP.find(v)
    if (cmp != null) {
        op = Op.of(cmp.groupValues[1])
        n = cmp.groupValues[2].toDouble()
    } else {
        val or = KPS_OR.find(v) ?: return null
        op = Op.GE
        n = or.groupValues[1].toDouble()
    }
    return if (n <= 100) Expr.Kps(op, n) else null
}

// ---------- Age ----------

private const val YEARS = "years?(?: old| of age)?"
private val A_LEAD = re("^age (?:is )?")
private val A_OLDER = re("${B}older than$E")
private val A_YOUNGER = re("${B}younger than$E")
private val A_CMP = re("^(?:aged )?(<=|>=|<|>) ?($D{1,3}) $YEARS\\z")
private val A_OR_OLDER = re("^(?:aged )?($D{1,3}) $YEARS or (older|more|greater|>)\\z")
private val A_OR_YOUNGER = re("^(?:aged )?($D{1,3}) $YEARS or (younger|less|<)\\z")
private val A_RANGE = re("^(?:aged )?($D{1,3}) ?(?:-|to) ?($D{1,3}) $YEARS\\z")
private val A_BETWEEN = re("^(?:aged )?between ($D{1,3}) and ($D{1,3}) $YEARS\\z")
private val A_AGES = re("^between the ages of ($D{1,3}) and ($D{1,3})(?: $YEARS)?\\z")

/** "at least 18 years old", "18 years of age or older", "between 18 and 75 years of age". */
private fun age(s: String): Expr? {
    val v = s.replaceFirst(A_LEAD, "").replace(A_OLDER, ">").replace(A_YOUNGER, "<").replace(N_WS, " ")
    fun cmp(op: Op, n: String): Expr = Expr.Cmp("age_years", op, n.toDouble())
    A_CMP.find(v)?.let { return cmp(Op.of(it.groupValues[1]), it.groupValues[2]) }
    A_OR_OLDER.find(v)?.let { return cmp(Op.GE, it.groupValues[1]) }
    A_OR_YOUNGER.find(v)?.let { return cmp(Op.LE, it.groupValues[1]) }
    val r = A_RANGE.find(v) ?: A_BETWEEN.find(v) ?: A_AGES.find(v) ?: return null
    if (r.groupValues[1].toDouble() > r.groupValues[2].toDouble()) return null
    return Expr.All(listOf(cmp(Op.GE, r.groupValues[1]), cmp(Op.LE, r.groupValues[2])))
}

// ---------- Sentences ----------

private val C_POSSESSIVE = re("^(?:the )?patient's ")
private val C_LEAD = re("^(?:(?:the )?patient )?(has|have|is) ")
private val C_ARTICLE = re("^(?:an?|the) ")
private val C_AGE = re("^(?:aged|age) ")

/** One clause: an optional "the patient has/is/'s" lead, then one template. */
private fun clause(s: String, ageContext: Boolean): Expr? {
    var b = s.replaceFirst(C_POSSESSIVE, "")
    var ageOk = ageContext
    C_LEAD.find(b)?.let { lead ->
        if (lead.groupValues[1] == "is") ageOk = true
        b = b.substring(lead.value.length)
    }
    b = b.replaceFirst(C_ARTICLE, "")
    if (b.startsWith("both ")) return lab(b.substring("both ".length), true)
    return ecog(b) ?: kps(b) ?: lab(b, false) ?: if (ageOk || C_AGE.containsMatchIn(b)) age(b) else null
}

/** [pieces]: clauses joined by "and" at sentence level (not "AST and ALT"). */
private class Parsed(val expr: Expr, val pieces: Int)

private val AND_SPLIT = re(",? and ")
private val OR_SPLIT = re("(,?) or ")

/** Clauses joined by "and", every one matching a template. */
private fun conj(s: String, ageContext: Boolean, depth: Int = 0): Parsed? {
    clause(s, ageContext)?.let { return Parsed(it, 1) }
    if (depth > 3) return null
    for (m in AND_SPLIT.findAll(s)) {
        val at = m.range.first
        val left = conj(s.substring(0, at), ageContext, depth + 1) ?: continue
        val right = conj(s.substring(at + m.value.length), ageContext, depth + 1) ?: continue
        return Parsed(Expr.All(listOf(left.expr, right.expr)), left.pieces + right.pieces)
    }
    return null
}

/**
 * Words that may widen a disjunct's scope to the whole sentence, make it stricter than it reads
 * ("or at least 20 where required locally", "or meets the arm-specific modification"), or negate.
 */
private val SCOPE =
    re(
        "$B(?:where|required|requirements?|locally|local|countr[A-Za-z0-9_]*|japan|korea|taiwan|china|region[A-Za-z0-9_]*|regulat[A-Za-z0-9_]*|laws?|jurisdictions?|arms?|cohorts?|parts?|modif[A-Za-z0-9_]*|specific|protocol|amend[A-Za-z0-9_]*|no|not|non|without|never|neither|nor|none|unless|except|excluding|absence|absent|lack[A-Za-z0-9_]*)$E",
    )
private val O_PUNCT = re("[;:?]")
private val O_PARENS = re("[()]")
private val O_PARENS_COMMA = re("[(),]")
private val O_AND = re(" and ")

/** Whether text no template matches may stand as one side of "or". */
private fun openOk(t: String, parenthesized: Boolean): Boolean {
    if (t.isEmpty() || t.length > 200 || O_PUNCT.containsMatchIn(t) || SCOPE.containsMatchIn(t)) return false
    if (parenthesized) return !O_PARENS.containsMatchIn(t)
    return !O_PARENS_COMMA.containsMatchIn(t) && !O_AND.containsMatchIn(t)
}

private fun anyOf(a: Expr, b: Expr): Expr = Expr.AnyOf(listOf(a, b))

private val S_AGE_CONTEXT = re("^(?:the )?patient is ")
private val S_PAREN_OR = re("^($DOT+) \\(or ([^()]+)\\)\\z")

private fun sentence(q: String): Expr? {
    val s = normalize(q)
    if (s.isEmpty() || s.length > 300) return null
    val ageContext = S_AGE_CONTEXT.containsMatchIn(s)
    conj(s, ageContext)?.let { return it.expr }

    // "A (or B)": the parenthesis bounds B.
    S_PAREN_OR.find(s)?.let { p ->
        val a = conj(p.groupValues[1], ageContext) ?: return null
        val b = if (a.pieces == 1) conj(p.groupValues[2], ageContext) else null
        if (b != null && b.pieces == 1) return anyOf(a.expr, b.expr)
        return if (openOk(p.groupValues[2], true)) anyOf(a.expr, Expr.Open) else null
    }

    // "A, or B" / "A or B". Either side may be text no template matches, but only after a comma
    // ("ECOG of 0 or 1 with no decline" must not read as "ECOG 0, or 1 with no decline"), or when
    // the other side matches a template completely.
    for (m in OR_SPLIT.findAll(s)) {
        val comma = m.groupValues[1] == ","
        val at = m.range.first
        val leftText = s.substring(0, at)
        val rightText = s.substring(at + m.value.length)
        val a = conj(leftText, ageContext)
        val b = conj(rightText, ageContext)
        if (a != null && b != null) {
            if (a.pieces == 1 && b.pieces == 1) return anyOf(a.expr, b.expr)
            continue
        }
        if (a != null && comma && openOk(rightText, false)) return anyOf(a.expr, Expr.Open)
        if (b != null && b.pieces == 1 && openOk(leftText, false)) return anyOf(Expr.Open, b.expr)
    }
    return null
}

// ---------- API ----------

/**
 * Settles one soft question by rules: APPLIES or DOES_NOT_APPLY when the sentence matches a strict
 * template and the facts decide it, otherwise null ("leave it to the model"). [factIds] are the
 * facts the question lists; no other fact is ever read.
 */
fun settleSoftQuestion(question: String, factIds: List<String>, facts: Facts, now: String): Verdict? {
    val day = parseIsoDate(now) ?: return null
    val expr = sentence(question) ?: return null
    return when (evaluate(expr, Ctx(facts, factIds.toSet(), day))) {
        true -> Verdict.APPLIES
        false -> Verdict.DOES_NOT_APPLY
        null -> null
    }
}

/**
 * The verdicts rules can settle for questions with no verdict or an Unknown one (a model that could
 * not tell), keyed by qhash. A question shared by several trials reads the union of the facts they
 * list (as the judge does). A real APPLIES / DOES_NOT_APPLY is never replaced.
 */
fun settleQuestions(trials: List<CriteriaProgram>, facts: Facts, verdicts: Verdicts, now: String): Map<String, Verdict> {
    val pending = LinkedHashMap<String, Pair<String, LinkedHashSet<String>>>()
    for (trial in trials) {
        for (q in trial.soft) {
            val cached = verdicts[q.qhash]
            if (cached != null && cached != Verdict.UNKNOWN) continue
            val entry = pending[q.qhash]
            if (entry != null) entry.second += q.facts else pending[q.qhash] = q.question to LinkedHashSet(q.facts)
        }
    }
    val out = LinkedHashMap<String, Verdict>()
    for ((qhash, e) in pending) {
        settleSoftQuestion(e.first, e.second.toList(), facts, now)?.let { out[qhash] = it }
    }
    return out
}

/** [verdicts] plus every verdict rules can settle; only an Unknown verdict is ever replaced. */
fun settleVerdicts(trials: List<CriteriaProgram>, facts: Facts, verdicts: Verdicts, now: String): Verdicts =
    verdicts + settleQuestions(trials, facts, verdicts, now)
