// Three-valued predicate evaluation (architecture §9.1, MAT-01). See predicates.ts.
// The rule that protects patients: an unknown fact can never make an inclusion criterion FALSE
// or an exclusion criterion TRUE. Every leaf therefore returns UNKNOWN unless its fact resolves
// to a usable value, and composition follows Kleene logic.
package app.inclusion.domain.engine

import app.inclusion.domain.generated.FactKind

data class Evaluation(
    val truth: Truth,
    /** Every fact the predicate reads, in summary order. */
    val facts: List<String>,
    /** Facts that made it UNKNOWN (empty unless truth is UNKNOWN). */
    val unknownFacts: List<String>,
    val reasons: List<UnknownReason>,
)

/** Distinct reasons in the canonical order (the declaration order of [UnknownReason]). */
fun sortReasons(reasons: Iterable<UnknownReason>): List<UnknownReason> {
    val set = reasons.toSet()
    return UnknownReason.entries.filter { it in set }
}

private fun known(truth: Boolean, fact: String): Evaluation =
    Evaluation(if (truth) Truth.TRUE else Truth.FALSE, listOf(fact), emptyList(), emptyList())

private fun unknownLeaf(fact: String, reason: UnknownReason): Evaluation =
    Evaluation(
        Truth.UNKNOWN,
        listOf(fact),
        if (reason == UnknownReason.PREDICATE_INVALID) emptyList() else listOf(fact),
        listOf(reason),
    )

/** Why a usable-looking leaf is unknown: the fact's own reason, or a type mismatch. */
private fun reasonOf(r: Resolved): UnknownReason =
    if (r is Resolved.Unknown) r.reason else UnknownReason.FACT_INVALID

private fun isScalar(v: RawValue): Boolean =
    v is RawValue.Text || v is RawValue.Bool || (v is RawValue.Num && v.value.isFinite())

private fun finiteNumber(v: RawValue?): Double? = (v as? RawValue.Num)?.value?.takeIf { it.isFinite() }

/** Scalar equality as JS `===` on scalars: numbers by value (0 == -0), strings by content. */
internal fun sameScalar(a: RawValue, b: RawValue): Boolean =
    when {
        a is RawValue.Num && b is RawValue.Num -> a.value == b.value
        a is RawValue.Text && b is RawValue.Text -> a.value == b.value
        a is RawValue.Bool && b is RawValue.Bool -> a.value == b.value
        else -> false
    }

/** A non-negative whole number of days or months: an object with exactly one such key. */
internal fun windowOf(v: RawValue): Window? {
    if (v !is RawValue.Fields || v.fields.size != 1) return null
    val (key, raw) = v.fields.entries.first()
    val n = safeLong(raw)?.takeIf { it >= 0 } ?: return null
    return when (key) {
        "days" -> Window.Days(n)
        "months" -> Window.Months(n)
        else -> null
    }
}

private val SCALAR_KINDS = setOf(FactKind.INTEGER, FactKind.NUMBER, FactKind.ENUM, FactKind.BOOLEAN)

private fun evaluateLeaf(p: Predicate, facts: Facts, now: CivilDate): Evaluation {
    val fact = p.fact ?: ""
    val r = resolveFact(facts, fact, now)
    if (r is Resolved.Unknown && r.reason == UnknownReason.PREDICATE_INVALID) return unknownLeaf(fact, r.reason)
    val invalid = unknownLeaf(fact, UnknownReason.PREDICATE_INVALID)
    val def = r.def
    val kind = def?.kind

    when (p.op) {
        "eq", "in", "notIn" -> {
            if (def == null || kind !in SCALAR_KINDS) return invalid
            val values = if (p.op == "eq") listOf(p.value) else (p.value as? RawValue.Items)?.items
            val fits = { v: RawValue ->
                isScalar(v) &&
                    when (kind) {
                        FactKind.BOOLEAN -> v is RawValue.Bool
                        FactKind.ENUM -> v is RawValue.Text && v.value in def.domain
                        else -> v is RawValue.Num
                    }
            }
            if (values == null || values.isEmpty() || !values.all(fits)) return invalid
            if (r !is Resolved.ScalarValue) return unknownLeaf(fact, reasonOf(r))
            val hit = values.any { sameScalar(it, r.value) }
            return known(if (p.op == "notIn") !hit else hit, fact)
        }
        "gte", "lte", "between" -> {
            if (kind != FactKind.INTEGER && kind != FactKind.NUMBER) return invalid
            val bounds: Pair<Double, Double>
            if (p.op == "between") {
                val b = p.value as? RawValue.Fields ?: return invalid
                val min = finiteNumber(b.fields["min"]) ?: return invalid
                val max = finiteNumber(b.fields["max"]) ?: return invalid
                bounds = min to max
            } else {
                val t = finiteNumber(p.value) ?: return invalid
                bounds = t to t
            }
            if (r !is Resolved.ScalarValue) return unknownLeaf(fact, reasonOf(r))
            val x = (r.value as RawValue.Num).value
            return when (p.op) {
                "gte" -> known(x >= bounds.first, fact)
                "lte" -> known(x <= bounds.second, fact)
                else -> known(x >= bounds.first && x <= bounds.second, fact)
            }
        }
        "exists", "absent" -> {
            if (def == null || kind != FactKind.SET) return invalid
            val values = (p.value as? RawValue.Items)?.items
            if (values == null || values.isEmpty() || !values.all { it is RawValue.Text && it.value in def.domain }) {
                return invalid
            }
            if (r !is Resolved.SetValue) return unknownLeaf(fact, reasonOf(r))
            val present = values.any { (it as RawValue.Text).value in r.members }
            // A present member settles both operators. Absence is only provable on a complete list.
            if (present) return known(p.op == "exists", fact)
            if (!r.complete) return unknownLeaf(fact, UnknownReason.LIST_INCOMPLETE)
            return known(p.op == "absent", fact)
        }
        "elapsedAtLeast", "elapsedAtMost", "withinMonths" -> {
            if (kind != FactKind.DATE) return invalid
            val window =
                if (p.op == "withinMonths") {
                    Window.Months(safeLong(p.value)?.takeIf { it >= 0 } ?: return invalid)
                } else {
                    windowOf(p.value) ?: return invalid
                }
            if (r !is Resolved.DateValue) return unknownLeaf(fact, reasonOf(r))
            val boundary = addWindow(r.date, window)
            val elapsed = compareDates(now, boundary)
            return known(if (p.op == "elapsedAtLeast") elapsed >= 0 else elapsed <= 0, fact)
        }
        else -> return invalid
    }
}

/** Evaluates a predicate in three-valued logic. Malformed predicates are UNKNOWN, never FALSE. */
fun evaluate(p: Predicate, facts: Facts, now: CivilDate): Evaluation {
    if (!p.isComposite) return evaluateLeaf(p, facts, now)
    val args = p.args
    if (args.isNullOrEmpty()) {
        return Evaluation(Truth.UNKNOWN, emptyList(), emptyList(), listOf(UnknownReason.PREDICATE_INVALID))
    }
    val children = args.map { evaluate(it, facts, now) }
    val decisive = if (p.op == "all") Truth.FALSE else Truth.TRUE
    val factsRead = sortFactIds(children.flatMap { it.facts })
    if (children.any { it.truth == decisive }) return Evaluation(decisive, factsRead, emptyList(), emptyList())
    val unknowns = children.filter { it.truth == Truth.UNKNOWN }
    if (unknowns.isNotEmpty()) {
        return Evaluation(
            Truth.UNKNOWN,
            factsRead,
            sortFactIds(unknowns.flatMap { it.unknownFacts }),
            sortReasons(unknowns.flatMap { it.reasons }),
        )
    }
    return Evaluation(if (decisive == Truth.FALSE) Truth.TRUE else Truth.FALSE, factsRead, emptyList(), emptyList())
}

/** Every fact a predicate reads, in summary order. */
fun factsOf(p: Predicate): List<String> =
    if (p.isComposite) sortFactIds(p.args.orEmpty().flatMap(::factsOf)) else listOfNotNull(p.fact)
