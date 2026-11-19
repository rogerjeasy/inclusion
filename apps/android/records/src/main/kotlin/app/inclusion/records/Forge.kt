// Fact Forge (mirror apps/web/src/records/facts.ts): one fact per facts-onc-1 ID with its value,
// status, method and source. Only CONFIRMED facts reach the engine. The patient is the authority:
// a value they entered or confirmed is never overwritten by a record, only flagged.
package app.inclusion.records

import app.inclusion.domain.engine.FACTS
import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.Facts
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.expandSet
import app.inclusion.domain.engine.factDef
import app.inclusion.domain.generated.FactKind

private val AUTHORITATIVE = setOf(FactMethod.PATIENT, FactMethod.CARE_TEAM)

private fun isSetFact(id: String) = factDef(id)?.kind == FactKind.SET

/** A comparable form of a value, so equal sets in any order compare equal. */
fun valueKey(id: String, value: RawValue): String =
    if (value is RawValue.Items) RecordsJson.raw(V.set(expandSet(id, value.members()))).toString()
    else RecordsJson.raw(value).toString()

private fun sameValue(id: String, a: Candidate, b: Candidate) =
    valueKey(id, a.value) == valueKey(id, b.value) && (a.qualifier ?: "") == (b.qualifier ?: "")

private fun dateOf(c: Candidate) = c.observedAt ?: c.source.date ?: ""

/** Newest first; a value the patient or care team gave beats a record of the same date. */
private val newestFirst = Comparator<Candidate> { a, b ->
    val d = dateOf(b).compareTo(dateOf(a))
    if (d != 0) d else (if (b.method in AUTHORITATIVE) 1 else 0) - (if (a.method in AUTHORITATIVE) 1 else 0)
}

/** Set facts from records are unions: each record lists what it knows. */
private fun mergeSet(id: String, cands: List<Candidate>): Candidate {
    val sorted = cands.sortedWith(newestFirst)
    val members = sorted.flatMap { it.value.members() }.toSet()
    val domain = factDef(id)?.domain.orEmpty()
    return sorted.first().copy(
        value = V.set(domain.filter { it in members }),
        complete = sorted.any { it.complete == true },
    )
}

/**
 * Merges new candidates into the store. For each fact the newest candidate wins; candidates that
 * disagree with the winner are kept as conflicts. A CONFIRMED value from the patient or care team
 * is kept as it is, and disagreeing records are attached as conflicts for them to review.
 */
fun forge(store: FactStore, candidates: List<Candidate>, at: String): FactStore {
    val byId = LinkedHashMap<String, MutableList<Candidate>>()
    for (c in candidates) if (c.id in FACTS) byId.getOrPut(c.id) { ArrayList() } += c
    val next = LinkedHashMap(store)
    for ((id, cands) in byId) {
        val existing = store[id]
        val proposed = if (isSetFact(id)) listOf(mergeSet(id, cands)) else cands.sortedWith(newestFirst)
        val winner = proposed.first()
        fun disagreeing(base: Candidate, kept: List<Candidate> = emptyList()): List<Candidate> {
            val all = (cands + kept + existing?.conflicts.orEmpty()).filter { !sameValue(id, it, base) }.sortedWith(newestFirst)
            return all.filterIndexed { i, c -> all.indexOfFirst { sameValue(id, it, c) } == i }
        }
        if (existing != null && existing.status == FactStatus.CONFIRMED && existing.method in AUTHORITATIVE) {
            next[id] = existing.copy(conflicts = disagreeing(existing.candidate).ifEmpty { existing.conflicts })
            continue
        }
        if (existing != null && existing.status == FactStatus.CONFIRMED && sameValue(id, existing.candidate, winner)) {
            next[id] = existing.copy(candidate = existing.candidate.copy(source = winner.source), updatedAt = at)
            continue
        }
        // A value the patient confirmed from a record is never dropped silently: a newer record that
        // disagrees leaves the confirmed value as a conflict, for the patient to choose.
        val kept = if (existing != null && existing.status == FactStatus.CONFIRMED) listOf(existing.candidate) else emptyList()
        next[id] = ForgedFact(winner, FactStatus.EXTRACTED, disagreeing(winner, kept), at)
    }
    return next
}

/** The patient confirms a fact as it is. */
fun confirmFact(store: FactStore, id: String, at: String): FactStore {
    val f = store[id] ?: return store
    if (f.status == FactStatus.CONFIRMED) return store
    return store + (id to f.copy(status = FactStatus.CONFIRMED, updatedAt = at))
}

/** The patient confirms every fact they have reviewed. Facts with open conflicts are skipped. */
fun confirmAll(store: FactStore, at: String): FactStore =
    store.mapValues { (_, f) ->
        if (f.status == FactStatus.CONFIRMED || f.conflicts.isNotEmpty()) f else f.copy(status = FactStatus.CONFIRMED, updatedAt = at)
    }

/** The patient (or, after their approval, the care team) sets a value: CONFIRMED at once. */
fun setFact(store: FactStore, id: String, input: FactInput, by: FactMethod, at: String, source: FactSource? = null): FactStore {
    if (id !in FACTS) return store
    val fact = ForgedFact(
        candidate = Candidate(
            id = id,
            value = input.value,
            method = by,
            source = source ?: FactSource(if (by == FactMethod.PATIENT) DocumentKind.MANUAL else DocumentKind.CARE_TEAM, date = at.take(10)),
            observedAt = input.observedAt,
            complete = if (isSetFact(id)) input.complete else null,
            qualifier = input.qualifier,
        ),
        status = FactStatus.CONFIRMED,
        updatedAt = at,
    )
    return store + (id to fact)
}

/** Picks one of a fact's conflicting values: it becomes the confirmed value. */
fun resolveConflict(store: FactStore, id: String, choice: Candidate, at: String): FactStore {
    if (id !in store) return store
    return store + (id to ForgedFact(choice, FactStatus.CONFIRMED, emptyList(), at))
}

/** The patient says this fact is unknown, or wrong without a replacement. */
fun removeFact(store: FactStore, id: String): FactStore = store - id

/** The engine's input: confirmed facts only. */
fun engineFacts(store: FactStore): Facts =
    store.filterValues { it.status == FactStatus.CONFIRMED }.mapValues { (_, f) ->
        FactInput(f.value, f.candidate.observedAt, f.candidate.complete == true, f.candidate.qualifier)
    }

data class FactCounts(val confirmed: Int, val toReview: Int, val conflicts: Int, val total: Int)

fun countFacts(store: FactStore): FactCounts = FactCounts(
    confirmed = store.values.count { it.status == FactStatus.CONFIRMED },
    toReview = store.values.count { it.status == FactStatus.EXTRACTED },
    conflicts = store.values.count { it.conflicts.isNotEmpty() },
    total = store.size,
)

/** Every fact ID in summary-line order, grouped by the schema's area. */
fun factAreas(): List<Pair<String, List<String>>> =
    FACTS.values.groupBy { it.area }.map { (area, defs) -> area to defs.map { it.id } }
