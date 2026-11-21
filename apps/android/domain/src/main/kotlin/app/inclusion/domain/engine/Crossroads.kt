// Crossroads (GRAND-PRIZE §4.4): applies each hypothetical path to a copy of the confirmed facts
// (Door Check's applyPlan), re-runs the engine on the day the path would stop working, and asks the
// Eligibility Calendar which doors then open on a date. No model, no ranking, no recommendation.
// See crossroads.ts; the shared `crossroadsPaths` vectors keep the platforms identical.
package app.inclusion.domain.engine

enum class CrossroadsPathKind { THERAPY, TRIAL, TRIAL_ON_DATE, WATCH }

enum class CrossroadsStatus { OK, UNKNOWN_CLASS, UNKNOWN_TRIAL, NO_DATE }

enum class CrossroadsEventKind { TODAY, START, STOP, OPENS }

data class CrossroadsPath(
    val id: String,
    val kind: CrossroadsPathKind,
    /** THERAPY: required. TRIAL kinds: the study drug's class if known, else INVESTIGATIONAL. */
    val therapyClass: String? = null,
    /** TRIAL kinds only. */
    val nctId: String? = null,
)

data class CrossroadsDoor(val nctId: String, val criteria: List<String>)

data class CrossroadsDate(val nctId: String, val date: String)

data class CrossroadsTravel(
    val km: Double,
    val roundTripMinutes: Int,
    /** Study visits per month in tenths (14 = 1.4); null when the listing has no schedule. */
    val visitsPerMonthTenths: Int?,
    val monthlyMinutes: Int?,
)

data class CrossroadsEvent(val kind: CrossroadsEventKind, val date: String, val day: Long, val nctId: String? = null)

data class CrossroadsOutcome(
    val pathId: String,
    val kind: CrossroadsPathKind,
    val status: CrossroadsStatus,
    val therapyClass: String?,
    val nctId: String?,
    val startDate: String?,
    val stopDate: String?,
    val ownGroup: Group?,
    val openNow: List<String>,
    val closed: List<CrossroadsDoor>,
    val stillOpen: List<String>,
    val opened: List<CrossroadsDoor>,
    val opensOn: List<CrossroadsDate>,
    val travel: CrossroadsTravel?,
    val timeline: List<CrossroadsEvent>,
)

data class CrossroadsResult(
    val now: String,
    val stopAfterMonths: Int,
    val openNow: List<String>,
    val paths: List<CrossroadsOutcome>,
)

/** Planning speed for travel time from straight-line distance (an estimate, said on screen). */
const val TRAVEL_KMH = 60
const val MIN_STOP_MONTHS = 1
const val MAX_STOP_MONTHS = 24
const val INVESTIGATIONAL_CLASS = "INVESTIGATIONAL"

/** Whole months in [MIN_STOP_MONTHS, MAX_STOP_MONTHS]; anything that is not a number → 6. */
fun stopMonths(n: Double): Int {
    if (!n.isFinite()) return 6
    val whole = if (n < 0) kotlin.math.ceil(n) else kotlin.math.floor(n)
    return whole.coerceIn(MIN_STOP_MONTHS.toDouble(), MAX_STOP_MONTHS.toDouble()).toInt()
}

private fun Group.isOpen(): Boolean = this != Group.NOT_A_MATCH

/** Study visits per 30 days as a fraction: EVERY_N_WEEKS → 30 / 7N, WEEKLY → 30 / 7, MONTHLY → 1. */
fun visitRate(program: CriteriaProgram): Pair<Int, Int>? {
    val v = program.burden.firstOrNull { it.item == "VISIT_FREQUENCY" }?.value ?: return null
    if (v == "WEEKLY") return 30 to 7
    if (v == "MONTHLY") return 1 to 1
    val w = Regex("^EVERY_(\\d+)_WEEKS$").find(v)?.groupValues?.get(1)?.toIntOrNull() ?: return null
    return if (w > 0) 30 to 7 * w else null
}

/** Travel to the nearest recruiting site in range, from site coordinates, on the device. */
fun travelTo(program: CriteriaProgram, input: ScreenInput): CrossroadsTravel? {
    if (input.profile == null) return null
    val km = reach(program, input.profile).distanceKm ?: return null
    val roundTrip = jsRound((km * 2 * 60) / TRAVEL_KMH).toInt()
    val rate = visitRate(program)
    return CrossroadsTravel(
        km = km,
        roundTripMinutes = roundTrip,
        visitsPerMonthTenths = rate?.let { jsRound((it.first * 10).toDouble() / it.second).toInt() },
        monthlyMinutes = rate?.let { jsRound((roundTrip.toDouble() * it.first) / it.second).toInt() },
    )
}

private fun openIds(r: ScreeningResults, skip: String?): List<String> =
    r.trials.filter { it.group.isOpen() && it.nctId != skip }.map { it.nctId }

private fun days(from: CivilDate, to: CivilDate): Long = toEpochDay(to) - toEpochDay(from)

private fun failed(input: ScreenInput, path: CrossroadsPath, status: CrossroadsStatus, openNow: List<String>) =
    CrossroadsOutcome(
        pathId = path.id,
        kind = path.kind,
        status = status,
        therapyClass = null,
        nctId = path.nctId,
        startDate = null,
        stopDate = null,
        ownGroup = null,
        openNow = openNow,
        closed = emptyList(),
        stillOpen = emptyList(),
        opened = emptyList(),
        opensOn = emptyList(),
        travel = null,
        timeline = listOf(CrossroadsEvent(CrossroadsEventKind.TODAY, input.now, 0)),
    )

/** Simulates one path against today's screening. */
fun simulatePath(
    input: ScreenInput,
    path: CrossroadsPath,
    stopAfterMonths: Double,
    before: ScreeningResults = screen(input),
): CrossroadsOutcome {
    val now = requireDate(input.now)
    val months = stopMonths(stopAfterMonths)
    val programs = indexTrials(input.trials)
    val isTrial = path.kind == CrossroadsPathKind.TRIAL || path.kind == CrossroadsPathKind.TRIAL_ON_DATE
    val own = if (isTrial) path.nctId else null
    val openNow = openIds(before, own)

    val classes = factDef("prior_therapy_classes")?.domain.orEmpty()
    val therapyClass =
        when (path.kind) {
            CrossroadsPathKind.WATCH -> null
            CrossroadsPathKind.THERAPY -> path.therapyClass ?: ""
            else -> path.therapyClass ?: INVESTIGATIONAL_CLASS
        }
    if (therapyClass != null && therapyClass !in classes) return failed(input, path, CrossroadsStatus.UNKNOWN_CLASS, openNow)
    val program = own?.let { programs[it] }
    if (isTrial && program == null) return failed(input, path, CrossroadsStatus.UNKNOWN_TRIAL, openNow)

    var start: CivilDate? = if (path.kind == CrossroadsPathKind.WATCH) null else now
    var ownGroup: Group? = null
    if (program != null && path.kind == CrossroadsPathKind.TRIAL) {
        ownGroup = screenTrial(program, input.facts, input.verdicts, input.profile, now).group
    } else if (program != null && path.kind == CrossroadsPathKind.TRIAL_ON_DATE) {
        val entry =
            eligibilityCalendar(input, before).firstOrNull { it.nctId == program.nctId }
                ?: return failed(input, path, CrossroadsStatus.NO_DATE, openNow)
        start = requireDate(entry.date)
        ownGroup = entry.groupOnDate
    }
    val stop = addMonths(start ?: now, months.toLong())
    val stopIso = formatIsoDate(stop)

    var facts = input.facts
    var changed: Set<String> = emptySet()
    if (therapyClass != null) {
        val planned = applyPlan(input.facts, TreatmentPlan(therapyClass, newMetastaticLine = true), stopIso)
        facts = planned.facts
        changed = planned.changed
    }
    val afterInput =
        input.copy(facts = facts, now = stopIso, verdicts = invalidateVerdicts(input.trials, input.verdicts, changed))
    val after = screen(afterInput)
    val calendar = eligibilityCalendar(afterInput, after).filter { it.nctId != own }
    val dated = calendar.map { it.nctId }.toSet()
    val afterById = after.trials.associateBy { it.nctId }

    val closed = ArrayList<CrossroadsDoor>()
    val stillOpen = ArrayList<String>()
    for (id in openNow) {
        val a = afterById[id]
        if (a != null && a.group.isOpen()) {
            stillOpen += id
        } else if (id !in dated) {
            closed += CrossroadsDoor(id, a?.reasons ?: emptyList())
        }
    }
    // A door "opens" only when every reason it was closed is a deterministic rule.
    val opened = ArrayList<CrossroadsDoor>()
    for (b in before.trials) {
        if (b.group.isOpen() || b.nctId == own) continue
        val a = afterById[b.nctId] ?: continue
        if (!a.group.isOpen()) continue
        val hard = programs[b.nctId]?.hard.orEmpty().map { it.id }.toSet()
        if (b.reasons.isEmpty() || !b.reasons.all { it in hard }) continue
        opened += CrossroadsDoor(b.nctId, b.reasons.filter { it !in a.reasons })
    }
    val opensOn = calendar.map { CrossroadsDate(it.nctId, it.date) }

    val timeline = arrayListOf(CrossroadsEvent(CrossroadsEventKind.TODAY, input.now, 0))
    if (start != null && compareDates(start, now) > 0) {
        timeline += CrossroadsEvent(CrossroadsEventKind.START, formatIsoDate(start), days(now, start))
    } else if (start != null) {
        timeline += CrossroadsEvent(CrossroadsEventKind.START, input.now, 0)
    }
    timeline += CrossroadsEvent(CrossroadsEventKind.STOP, stopIso, days(now, stop))
    for (e in opensOn) timeline += CrossroadsEvent(CrossroadsEventKind.OPENS, e.date, days(now, requireDate(e.date)), e.nctId)

    val byId = Comparator<CrossroadsDoor> { x, y -> compareText(x.nctId, y.nctId) }
    return CrossroadsOutcome(
        pathId = path.id,
        kind = path.kind,
        status = CrossroadsStatus.OK,
        therapyClass = therapyClass,
        nctId = own,
        startDate = start?.let(::formatIsoDate),
        stopDate = stopIso,
        ownGroup = ownGroup,
        openNow = openNow,
        closed = closed.sortedWith(byId),
        stillOpen = stillOpen.sortedWith(::compareText),
        opened = opened.sortedWith(byId),
        opensOn = opensOn,
        travel = program?.let { travelTo(it, input) },
        timeline = timeline,
    )
}

/** Every path against the same screening of today. Never ranks or picks one. */
fun crossroads(input: ScreenInput, paths: List<CrossroadsPath>, stopAfterMonths: Double): CrossroadsResult {
    val before = screen(input)
    return CrossroadsResult(
        now = input.now,
        stopAfterMonths = stopMonths(stopAfterMonths),
        openNow = openIds(before, null),
        paths = paths.map { simulatePath(input, it, stopAfterMonths, before) },
    )
}
