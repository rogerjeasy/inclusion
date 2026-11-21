// Simulators (architecture §9.5). Each one re-runs the engine on a modified copy of the facts or
// the date, so they share the engine's semantics and its conformance vectors. None calls a model.
// See simulators.ts.
package app.inclusion.domain.engine

import app.inclusion.domain.generated.FactDef
import app.inclusion.domain.generated.FactKind

private fun programsOf(input: ScreenInput): Map<String, CriteriaProgram> = indexTrials(input.trials)

/** Drops cached verdicts for soft questions that read any of the changed facts. */
internal fun invalidateVerdicts(trials: List<CriteriaProgram>, verdicts: Verdicts, changed: Set<String>): Verdicts {
    val stale = HashSet<String>()
    for (t in trials) for (q in t.soft) if (q.facts.any { it in changed }) stale += q.qhash
    return verdicts.filterKeys { it !in stale }
}

// ---------- Door Check (MAT-08) ----------

data class TreatmentPlan(
    /** A prior_therapy_classes member, for example ADC_TOPO1. */
    val therapyClass: String,
    /** A new regimen in the metastatic setting: adds a line and resets the last-therapy dates. */
    val newMetastaticLine: Boolean,
)

data class DoorChange(
    val nctId: String,
    val from: Group,
    val to: Group,
    /** The criteria responsible: newly failing for a closed door, no longer failing for an opened one. */
    val criteria: List<String>,
)

data class DoorCheckResult(
    val plan: TreatmentPlan,
    /** Possible or Needs a conversation today, Not a match after the treatment. */
    val closes: List<DoorChange>,
    /** Not a match today, Possible or Needs a conversation after the treatment. */
    val opens: List<DoorChange>,
    /** Moves between Possible match and Needs a conversation. */
    val shifts: List<DoorChange>,
)

data class PlannedFacts(val facts: Facts, val changed: Set<String>)

/** The patient's facts as they would be after starting the planned treatment. */
fun applyPlan(facts: Facts, plan: TreatmentPlan, nowIso: String): PlannedFacts {
    val now = requireDate(nowIso)
    val classes = factDef("prior_therapy_classes")
    if (classes == null || plan.therapyClass !in classes.domain) {
        throw EngineInputError("unknown therapy class: ${plan.therapyClass}")
    }
    val next = LinkedHashMap(facts)
    val changed = linkedSetOf("prior_therapy_classes")
    val current = resolveFact(facts, "prior_therapy_classes", now)
    val members = if (current is Resolved.SetValue) rawMembers(facts, "prior_therapy_classes") else emptyList()
    next["prior_therapy_classes"] =
        FactInput(
            value = RawValue.strings(if (plan.therapyClass in members) members else members + plan.therapyClass),
            complete = current is Resolved.SetValue && current.complete,
        )
    if (plan.newMetastaticLine) {
        val lines = resolveFact(facts, "prior_lines_metastatic", now)
        if (lines is Resolved.ScalarValue) {
            next["prior_lines_metastatic"] = FactInput(RawValue.Num((lines.value as RawValue.Num).value + 1))
            changed += "prior_lines_metastatic"
        }
        next["last_systemic_therapy_date"] = FactInput(RawValue.Text(nowIso))
        changed += "last_systemic_therapy_date"
        if (isChemotherapyClass(plan.therapyClass)) {
            next["last_chemotherapy_date"] = FactInput(RawValue.Text(nowIso))
            changed += "last_chemotherapy_date"
        }
    }
    return PlannedFacts(next, changed)
}

fun doorCheck(input: ScreenInput, plan: TreatmentPlan): DoorCheckResult {
    val before = screen(input)
    val (facts, changed) = applyPlan(input.facts, plan, input.now)
    val after = screen(input.copy(facts = facts, verdicts = invalidateVerdicts(input.trials, input.verdicts, changed)))
    val afterById = after.trials.associateBy { it.nctId }
    val closes = ArrayList<DoorChange>()
    val opens = ArrayList<DoorChange>()
    val shifts = ArrayList<DoorChange>()
    for (b in before.trials) {
        val a = afterById[b.nctId] ?: continue
        if (a.group == b.group) continue
        when {
            a.group == Group.NOT_A_MATCH ->
                closes += DoorChange(b.nctId, b.group, a.group, a.reasons.filter { it !in b.reasons })
            b.group == Group.NOT_A_MATCH ->
                opens += DoorChange(b.nctId, b.group, a.group, b.reasons.filter { it !in a.reasons })
            else -> {
                val moved = if (a.group == Group.NEEDS_CONVERSATION) a.openKey.filter { it !in b.openKey } else b.openKey
                shifts += DoorChange(b.nctId, b.group, a.group, moved)
            }
        }
    }
    val byId = Comparator<DoorChange> { x, y -> compareText(x.nctId, y.nctId) }
    return DoorCheckResult(plan, closes.sortedWith(byId), opens.sortedWith(byId), shifts.sortedWith(byId))
}

// ---------- Eligibility Calendar (MAT-07) ----------

data class CalendarEntry(
    val nctId: String,
    /** Earliest possible date, per the patient's records. The site confirms. */
    val date: String,
    /** The time-window criteria that hold the trial back until then. */
    val criteria: List<String>,
    /** The group the trial would be in on that date. */
    val groupOnDate: Group,
)

/**
 * For trials that are Not a match today only because of `elapsedAtLeast` windows, the earliest
 * date when every window is satisfied, confirmed by re-screening the trial on that date.
 */
fun eligibilityCalendar(input: ScreenInput, results: ScreeningResults = screen(input)): List<CalendarEntry> {
    val now = requireDate(input.now)
    val programs = programsOf(input)
    val entries = ArrayList<CalendarEntry>()
    for (t in results.trials) {
        if (t.group != Group.NOT_A_MATCH) continue
        val trial = programs[t.nctId] ?: continue
        val failing = trial.hard.filter { it.id in t.reasons }
        if (failing.size != t.reasons.size || !failing.all { it.predicate.op == "elapsedAtLeast" }) continue
        var earliest: CivilDate? = null
        for (c in failing) {
            val r = resolveFact(input.facts, c.predicate.fact ?: "", now)
            // A failing elapsedAtLeast leaf always has a valid window.
            val window = windowOf(c.predicate.value)
            if (r !is Resolved.DateValue || window == null) {
                earliest = null
                break
            }
            val opensOn = addWindow(r.date, window)
            if (earliest == null || compareDates(opensOn, earliest) > 0) earliest = opensOn
        }
        if (earliest == null || compareDates(earliest, now) <= 0) continue
        val later = screenTrial(trial, input.facts, input.verdicts, input.profile, earliest)
        if (later.group == Group.NOT_A_MATCH) continue // something else closes by then
        entries += CalendarEntry(t.nctId, formatIsoDate(earliest), failing.map { it.id }, later.group)
    }
    return entries.sortedWith { a, b -> compareText(a.date, b.date).takeIf { it != 0 } ?: compareText(a.nctId, b.nctId) }
}

// ---------- One Fact Away (MAT-06) ----------

data class FactImpact(
    val fact: String,
    /** Trials that leave Needs a conversation whatever the value turns out to be. */
    val settles: Int,
    /** settles weighted by 1 / (1 + distanceKm / 50), rounded to 4 decimals. */
    val score: Double,
    val trials: List<String>,
)

private fun collectPredicates(p: Predicate, fact: String, out: MutableList<Predicate>) {
    if (p.isComposite) {
        for (a in p.args.orEmpty()) collectPredicates(a, fact, out)
    } else if (p.fact == fact) {
        out += p
    }
}

private fun clampTo(def: FactDef, n: Double): Double? {
    if (!n.isFinite()) return null
    val min = def.minimum
    val max = def.maximum
    if (min != null && n < min) return null
    if (max != null && n > max) return null
    // + 0.0 turns -0 into 0, so the candidate set dedupes like a JS Set (SameValueZero).
    return if (def.kind == FactKind.INTEGER) n.takeIf(::isInteger)?.let { it + 0.0 } else jsRound(n * 1e6) / 1e6 + 0.0
}

/** The window a time predicate probes around. Only whole-number windows are meaningful. */
private fun probeWindow(p: Predicate): Window? {
    val v = p.value
    return when (p.op) {
        "withinMonths" -> safeLong(v)?.let(Window::Months)
        "elapsedAtLeast", "elapsedAtMost" -> {
            val fields = (v as? RawValue.Fields)?.fields ?: return null
            if ("days" in fields) {
                safeLong(fields.getValue("days"))?.let(Window::Days)
            } else {
                fields["months"]?.let(::safeLong)?.let(Window::Months)
            }
        }
        else -> null
    }
}

private val EPOCH = CivilDate(1970, 1, 1)

/** The candidate values of an unknown fact: its domain, or thresholds ± one unit (§9.5). */
private fun candidates(
    def: FactDef,
    preds: List<Predicate>,
    facts: Facts,
    now: CivilDate,
    nowIso: String,
): List<FactInput> {
    fun dated(input: FactInput): FactInput = if (def.maxAgeMonths != null) input.copy(observedAt = nowIso) else input
    return when (def.kind) {
        FactKind.ENUM -> def.domain.map { dated(FactInput(RawValue.Text(it))) }
        FactKind.BOOLEAN -> listOf(dated(FactInput(RawValue.Bool(true))), dated(FactInput(RawValue.Bool(false))))
        FactKind.INTEGER, FactKind.NUMBER -> {
            val points = LinkedHashSet<Double>()
            fun around(t: Double) {
                for (x in doubleArrayOf(t - def.step, t, t + def.step)) clampTo(def, x)?.let(points::add)
            }
            fun aroundNum(v: RawValue?) {
                if (v is RawValue.Num) around(v.value)
            }
            for (p in preds) {
                when (p.op) {
                    "gte", "lte", "eq" -> aroundNum(p.value)
                    "between" -> (p.value as? RawValue.Fields)?.let {
                        aroundNum(it.fields["min"])
                        aroundNum(it.fields["max"])
                    }
                    "in", "notIn" -> (p.value as? RawValue.Items)?.items?.forEach(::aroundNum)
                }
            }
            if (points.isEmpty()) points += def.minimum ?: 0.0
            points.sortedWith { a, b -> signOf(a - b) }.map { dated(FactInput(RawValue.Num(it))) }
        }
        FactKind.DATE -> {
            val dates = HashMap<Long, CivilDate>()
            fun add(d: CivilDate) {
                if (compareDates(d, now) <= 0) dates[compareDates(d, EPOCH)] = d
            }
            for (p in preds) {
                val w = probeWindow(p) ?: continue
                val boundary = addWindow(now, w, -1)
                add(boundary)
                add(addDays(boundary, if (p.op == "elapsedAtLeast") 1 else -1))
            }
            if (dates.isEmpty()) add(now)
            dates.entries.sortedBy { it.key }.map { FactInput(RawValue.Text(formatIsoDate(it.value))) }
        }
        FactKind.SET -> {
            val r = resolveFact(facts, def.id, now)
            val base = if (r is Resolved.SetValue) rawMembers(facts, def.id) else emptyList()
            val referenced = HashSet<String>()
            for (p in preds) {
                if (p.op == "exists" || p.op == "absent") {
                    (p.value as? RawValue.Items)?.items?.forEach { if (it is RawValue.Text) referenced += it.value }
                }
            }
            listOf(FactInput(RawValue.strings(base), complete = true)) +
                def.domain.filter { it in referenced && it !in base }
                    .map { FactInput(RawValue.strings(base + it), complete = true) }
        }
    }
}

/** Unknown facts, ranked by how many Needs-a-conversation trials they would settle. */
fun oneFactAway(input: ScreenInput, results: ScreeningResults = screen(input)): List<FactImpact> {
    val now = requireDate(input.now)
    val programs = programsOf(input)
    val needs = results.trials.filter { it.group == Group.NEEDS_CONVERSATION }

    // Facts named by an OPEN key criterion in a Needs-a-conversation trial.
    val named = LinkedHashMap<String, MutableList<TrialResult>>()
    for (t in needs) {
        val factIds = t.criteria.filter { it.outcome == Outcome.OPEN && it.key }.flatMap { it.unknownFacts }.distinct()
        for (f in factIds) if (!isKnown(input.facts, f, now)) named.getOrPut(f, ::ArrayList) += t
    }

    val impacts = ArrayList<FactImpact>()
    for (fact in sortFactIds(named.keys)) {
        val def = factDef(fact) ?: continue
        val trials = named[fact] ?: continue
        val preds = ArrayList<Predicate>()
        for (t in trials) for (c in programs[t.nctId]?.hard.orEmpty()) collectPredicates(c.predicate, fact, preds)
        val values = candidates(def, preds, input.facts, now, input.now)
        val settled = trials.filter { t ->
            val trial = programs[t.nctId] ?: return@filter false
            values.all { v ->
                val facts = input.facts + (fact to v)
                // A soft question counts as settled only when every fact it lists becomes known.
                val override: SoftOverride = override@{ q ->
                    val cached = input.verdicts[q.qhash]
                    if (cached != null && cached != Verdict.UNKNOWN) return@override null
                    if (fact !in q.facts || !q.facts.all { isKnown(facts, it, now) }) return@override null
                    if (q.kind == CriterionKind.INCLUSION) Truth.TRUE else Truth.FALSE
                }
                evaluateTrial(trial, facts, input.verdicts, now, override).group != Group.NEEDS_CONVERSATION
            }
        }
        if (settled.isEmpty()) continue
        val score = settled.fold(0.0) { s, t -> s + 1 / (1 + (t.distanceKm ?: 0.0) / 50) }
        impacts +=
            FactImpact(fact, settled.size, jsRound(score * 1e4) / 1e4, settled.map { it.nctId }.sortedWith(::compareText))
    }
    val n = { f: String -> factDef(f)?.n ?: 0 }
    return impacts.sortedWith { a, b ->
        signOf(b.score - a.score).takeIf { it != 0 }
            ?: (b.settles - a.settles).takeIf { it != 0 }
            ?: (n(a.fact) - n(b.fact))
    }
}

// ---------- Near misses (MAT-09) ----------

enum class NearMissReason { RESCREENED, TIME_WINDOW }

data class NearMiss(
    val nctId: String,
    val criterion: String,
    val reason: NearMissReason,
    val facts: List<String>,
)

private val TIME_OPS = setOf("elapsedAtLeast", "elapsedAtMost", "withinMonths")

/** Trials that fail on exactly one criterion that may change: a re-measured lab or a time window. */
fun nearMisses(input: ScreenInput, results: ScreeningResults = screen(input)): List<NearMiss> {
    val programs = programsOf(input)
    val out = ArrayList<NearMiss>()
    for (t in results.trials) {
        if (t.group != Group.NOT_A_MATCH || t.reasons.size != 1) continue
        val c = programs[t.nctId]?.hard?.firstOrNull { it.id == t.reasons[0] } ?: continue
        val reason =
            when {
                c.rescreened -> NearMissReason.RESCREENED
                c.predicate.op in TIME_OPS -> NearMissReason.TIME_WINDOW
                else -> null
            }
        if (reason != null) out += NearMiss(t.nctId, c.id, reason, factsOf(c.predicate))
    }
    return out.sortedWith { a, b -> compareText(a.nctId, b.nctId) }
}
