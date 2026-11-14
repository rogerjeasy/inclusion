// The facts-onc-1 catalog, from the generated FactsOnc1 (the shared JSON Schema is the single
// source of truth, G8). See catalog.ts.
package app.inclusion.domain.engine

import app.inclusion.domain.generated.FactDef
import app.inclusion.domain.generated.FactsOnc1

/** All facts of facts-onc-1, keyed by ID, iterated in summary-line order. */
val FACTS: Map<String, FactDef> = FactsOnc1.facts.sortedBy { it.n }.associateBy { it.id }

fun factDef(id: String): FactDef? = FACTS[id]

/** Therapy classes whose start also resets the last-chemotherapy date (Door Check). */
fun isChemotherapyClass(member: String): Boolean =
    "CHEMOTHERAPY" in expandSet("prior_therapy_classes", listOf(member))

/** The closure of a set fact's members under `implies`, in schema order. */
fun expandSet(id: String, members: List<String>): List<String> {
    val def = FACTS[id] ?: return members
    val out = HashSet<String>()
    val stack = ArrayDeque(members)
    while (stack.isNotEmpty()) {
        val m = stack.removeLast()
        if (!out.add(m)) continue
        stack.addAll(def.implies[m].orEmpty())
    }
    return def.domain.filter { it in out }
}
