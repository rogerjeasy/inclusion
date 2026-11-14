// Resolving a fact for evaluation: present, well-typed, within bounds and fresh, or unknown
// with a reason. Everything that is not provably usable is unknown (fail closed). See facts.ts.
package app.inclusion.domain.engine

import app.inclusion.domain.generated.FactDef
import app.inclusion.domain.generated.FactKind

sealed interface Resolved {
    val def: FactDef?

    /** An integer, number, enum or boolean fact: [value] is a Num, Text or Bool. */
    data class ScalarValue(override val def: FactDef, val value: RawValue) : Resolved

    data class DateValue(override val def: FactDef, val date: CivilDate) : Resolved

    data class SetValue(
        override val def: FactDef,
        /** Members after `implies` closure, in schema order. */
        val members: List<String>,
        val complete: Boolean,
    ) : Resolved

    data class Unknown(override val def: FactDef?, val reason: UnknownReason) : Resolved
}

private fun inBounds(def: FactDef, n: Double): Boolean {
    val min = def.minimum
    val max = def.maximum
    return (min == null || n >= min) && (max == null || n <= max)
}

/** Checks the value's type and domain against the catalog, without freshness. */
private fun typed(def: FactDef, input: FactInput): Resolved {
    val v = input.value
    val invalid = Resolved.Unknown(def, UnknownReason.FACT_INVALID)
    return when (def.kind) {
        FactKind.INTEGER ->
            if (v is RawValue.Num && isInteger(v.value) && inBounds(def, v.value)) Resolved.ScalarValue(def, v) else invalid
        FactKind.NUMBER ->
            if (v is RawValue.Num && v.value.isFinite() && inBounds(def, v.value)) Resolved.ScalarValue(def, v) else invalid
        FactKind.BOOLEAN -> if (v is RawValue.Bool) Resolved.ScalarValue(def, v) else invalid
        FactKind.ENUM -> if (v is RawValue.Text && v.value in def.domain) Resolved.ScalarValue(def, v) else invalid
        FactKind.DATE -> parseIsoDate((v as? RawValue.Text)?.value)?.let { Resolved.DateValue(def, it) } ?: invalid
        FactKind.SET -> {
            val members = setMembers(def, v) ?: return invalid
            Resolved.SetValue(def, expandSet(def.id, members), input.complete)
        }
    }
}

/** The members of a set value when every one is a string in the fact's domain. */
private fun setMembers(def: FactDef, v: RawValue): List<String>? {
    if (v !is RawValue.Items) return null
    return v.items.map { m -> (m as? RawValue.Text)?.value?.takeIf { it in def.domain } ?: return null }
}

/** The raw string members of a fact the caller has resolved as a set. */
internal fun rawMembers(facts: Facts, id: String): List<String> =
    (facts[id]?.value as? RawValue.Items)?.items?.mapNotNull { (it as? RawValue.Text)?.value }.orEmpty()

/** Resolves fact [id] as of [now]. */
fun resolveFact(facts: Facts, id: String, now: CivilDate): Resolved {
    val def = factDef(id) ?: return Resolved.Unknown(null, UnknownReason.PREDICATE_INVALID)
    val input = facts[id] ?: return Resolved.Unknown(def, UnknownReason.FACT_MISSING)
    val resolved = typed(def, input)
    val maxAge = def.maxAgeMonths
    if (resolved is Resolved.Unknown || maxAge == null) return resolved
    val observed = parseIsoDate(input.observedAt) ?: return Resolved.Unknown(def, UnknownReason.FACT_UNDATED)
    if (compareDates(observed, now) > 0) return Resolved.Unknown(def, UnknownReason.FACT_INVALID)
    if (compareDates(addMonths(observed, maxAge.toLong()), now) < 0) {
        return Resolved.Unknown(def, UnknownReason.FACT_STALE)
    }
    return resolved
}

/** True when the fact resolves to a usable value (a set counts only when confirmed complete). */
fun isKnown(facts: Facts, id: String, now: CivilDate): Boolean =
    when (val r = resolveFact(facts, id, now)) {
        is Resolved.ScalarValue, is Resolved.DateValue -> true
        is Resolved.SetValue -> r.complete
        is Resolved.Unknown -> false
    }

/** Orders fact IDs by their summary line number; unknown IDs sort last, by name. */
fun sortFactIds(ids: Iterable<String>): List<String> {
    val n = { id: String -> FACTS[id]?.n?.toLong() ?: Long.MAX_VALUE }
    return ids.distinct().sortedWith { a, b -> n(a).compareTo(n(b)).takeIf { it != 0 } ?: compareText(a, b) }
}
