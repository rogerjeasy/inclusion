// The de-identified facts summary (architecture §5.3): the only patient-derived input the judge
// ever sees. One line per facts-onc-1 fact in fixed order, `F{n} {name}={value}`, with an
// optional qualifier from a closed list. No names, identifiers, free text, calendar dates,
// ZIP, radius, facility names or trial IDs: dates become whole months since the date.
// See summary.ts.
package app.inclusion.domain.engine

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.SummaryLine
import java.math.BigDecimal
import java.math.MathContext
import java.math.RoundingMode
import kotlin.math.abs

const val UNKNOWN_VALUE = "UNKNOWN"

/** Target for any realistic patient (§5.3), by the conservative estimate below. */
const val SUMMARY_TOKEN_BUDGET = 600

/** Hard ceiling for the theoretical maximum (every fact known, every list full). */
const val SUMMARY_TOKEN_CEILING = 800

/** JS String(n) for an integral double. */
private fun integerToString(n: Double): String {
    if (abs(n) <= MAX_SAFE_INTEGER) return n.toLong().toString() // exact; -0 prints "0"
    // ECMAScript Number::toString: the shortest digits that round-trip, padded or in exponent form.
    val exact = BigDecimal(n)
    val shortest =
        (1..17).asSequence()
            .map { exact.round(MathContext(it, RoundingMode.HALF_EVEN)) }
            .first { it.toDouble() == n }
            .stripTrailingZeros()
    val digits = shortest.unscaledValue().abs().toString()
    val exponent = digits.length - shortest.scale() // the position of the decimal point
    val sign = if (n < 0) "-" else ""
    if (exponent <= 21) return sign + digits + "0".repeat(exponent - digits.length)
    val mantissa = if (digits.length == 1) digits else digits[0] + "." + digits.substring(1)
    return "$sign${mantissa}e+${exponent - 1}"
}

/** Decimal with at most 4 fractional digits, trailing zeros removed; identical on every platform. */
fun formatNumber(n: Double): String {
    if (isInteger(n)) return integerToString(n)
    // JS toFixed(4): the exact binary value, ties to the larger magnitude.
    val fixed = BigDecimal(n).setScale(4, RoundingMode.HALF_UP).toPlainString().trimEnd('0').removeSuffix(".")
    return if (fixed == "-0") "0" else fixed
}

/** Conservative token estimate: about 3 bytes per token for identifier-heavy text. */
fun estimateTokens(text: String): Int = (utf8Length(text) + 2) / 3

private fun plural(n: Long, unit: String): String = "$n $unit${if (n == 1L) "" else "s"}"

private fun scalarText(v: RawValue): String =
    when (v) {
        is RawValue.Bool -> if (v.value) "YES" else "NO"
        is RawValue.Num -> formatNumber(v.value)
        is RawValue.Text -> v.value
        else -> UNKNOWN_VALUE // unreachable: a resolved scalar is a Bool, Num or Text
    }

/**
 * Builds the summary from confirmed facts. The returned value is the only way to obtain a
 * [DeidentifiedSummary]; the text is byte-for-byte what the privacy preview shows (PRV-02).
 */
fun summarize(facts: Facts, nowIso: String): DeidentifiedSummary {
    val now = requireDate(nowIso)
    val lines = ArrayList<SummaryLine>()
    for (def in FACTS.values) {
        val label = "F${def.n}"
        val name = def.deidName ?: def.id
        val input = facts[def.id]
        var value: String? = null
        val notes = ArrayList<String>()

        when (val r = resolveFact(facts, def.id, now)) {
            is Resolved.ScalarValue -> {
                value = scalarText(r.value)
                input?.qualifier?.takeIf { it in def.qualifiers }?.let(notes::add)
                val observedAt = input?.observedAt
                if (def.maxAgeMonths != null && !observedAt.isNullOrEmpty()) {
                    val age = wholeMonthsBetween(requireDate(observedAt), now)
                    if (age >= 1) notes += "${plural(age, "month")} old"
                }
            }
            is Resolved.DateValue -> {
                val months = wholeMonthsBetween(r.date, now)
                value = if (months >= 0) months.toString() else null
            }
            is Resolved.SetValue -> {
                if (r.members.isNotEmpty()) {
                    value = r.members.joinToString(",")
                    if (!r.complete) notes += "incomplete list"
                } else if (r.complete) {
                    value = "NONE"
                }
            }
            is Resolved.Unknown -> Unit
        }

        val shown = value ?: UNKNOWN_VALUE
        val suffix = if (value != null && notes.isNotEmpty()) " (${notes.joinToString("; ")})" else ""
        lines += SummaryLine(label, def.id, value == null, "$label $name=$shown$suffix")
    }
    return DeidentifiedSummary(lines.joinToString("\n") { it.text }, lines)
}
