// Engine types. They mirror apps/web/src/domain/engine/types.ts (criteria-program-1,
// predicates-1, facts-onc-1); the shared conformance vectors keep the TypeScript, Kotlin and
// Swift engines identical (ADR-02).
package app.inclusion.domain.engine

// ---------- Raw values ----------

/**
 * A JSON-shaped value as fact records and compiled programs carry it. The engine checks every
 * use against the catalog and the predicate language, and treats anything it cannot prove
 * usable as unknown (fail closed). Numbers compare by value (1 == 1.0); a number never equals
 * a string.
 */
sealed interface RawValue {
    data class Num(val value: Double) : RawValue
    data class Text(val value: String) : RawValue
    data class Bool(val value: Boolean) : RawValue
    data class Items(val items: List<RawValue>) : RawValue
    data class Fields(val fields: Map<String, RawValue>) : RawValue
    data object Null : RawValue

    companion object {
        fun of(n: Number): RawValue = Num(n.toDouble())
        fun of(s: String): RawValue = Text(s)
        fun of(b: Boolean): RawValue = Bool(b)
        fun strings(members: List<String>): RawValue = Items(members.map(::Text))
    }
}

// ---------- Facts (facts-onc-1) ----------

/**
 * One confirmed fact. Only CONFIRMED facts reach the engine (architecture §6.3); a fact that is
 * not known is simply absent. [observedAt] is required for facts with `maxAgeMonths`.
 */
data class FactInput(
    val value: RawValue,
    val observedAt: String? = null,
    /** Set facts: the patient confirmed the list is complete. */
    val complete: Boolean = false,
    /** One of the fact's closed-list qualifiers, shown in the de-identified summary. */
    val qualifier: String? = null,
)

typealias Facts = Map<String, FactInput>

// ---------- Predicates (predicates-1) ----------

/**
 * A predicate exactly as compiled. Leaves carry [fact] and [value]; `all` / `any` carry [args].
 * Shapes are not trusted: a malformed predicate evaluates to UNKNOWN (PREDICATE_INVALID).
 */
data class Predicate(
    val op: String,
    val fact: String? = null,
    val value: RawValue = RawValue.Null,
    val args: List<Predicate>? = null,
) {
    val isComposite: Boolean get() = op == "all" || op == "any"
}

// ---------- Criteria program (criteria-program-1) ----------

enum class CriterionKind { INCLUSION, EXCLUSION }

data class HardCriterion(
    val id: String,
    val kind: CriterionKind,
    /** Default true. */
    val key: Boolean = true,
    val span: String,
    val rescreened: Boolean = false,
    val predicate: Predicate,
)

data class SoftQuestion(
    val id: String,
    val kind: CriterionKind,
    /** Default true. */
    val key: Boolean = true,
    val span: String,
    val question: String,
    val plainQuestion: String,
    val facts: List<String>,
    val qhash: String,
)

enum class SiteStatus {
    RECRUITING,
    NOT_YET_RECRUITING,
    ACTIVE_NOT_RECRUITING,
    ENROLLING_BY_INVITATION,
    COMPLETED,
    SUSPENDED,
    TERMINATED,
    WITHDRAWN,
}

data class SiteContact(val name: String? = null, val phone: String? = null, val email: String? = null)

data class Site(
    val facility: String,
    val city: String,
    val state: String? = null,
    val zip: String? = null,
    val country: String,
    val lat: Double,
    val lon: Double,
    val status: SiteStatus,
    val contact: SiteContact? = null,
)

enum class Phase { EARLY_PHASE1, PHASE1, PHASE2, PHASE3, PHASE4, NA }

data class BurdenItem(val item: String, val value: String, val span: String)

enum class RuleChangeKind { ADDED, REMOVED, CHANGED }

/** One rule that changed between two published versions of a trial (Amendment Watch, TRI-06). */
data class RuleChange(
    val criterionId: String,
    val kind: RuleChangeKind,
    /** HARD or SOFT. */
    val rule: String? = null,
    /** Registry wording before the amendment (absent for ADDED). */
    val before: String? = null,
    /** Registry wording after the amendment (absent for REMOVED). */
    val after: String? = null,
)

/** How a program differs from the previous published version of the same trial (contract C2). */
data class ProgramDiff(
    val fromVersion: Int,
    val changed: List<String>,
    val changedOn: String? = null,
    val changes: List<RuleChange> = emptyList(),
    val sitesChanged: Int? = null,
)

/** Near-duplicate trials grouped by buildBundle (TRI-08, contract C3). */
data class TrialFamily(val id: String, val label: String? = null, val size: Int)

data class ProgramReview(val status: String, val doubleCompileAgreement: Double? = null)

/** A compiled trial. There is no sponsor or funding field, so neither can reach the engine (I8). */
data class CriteriaProgram(
    val nctId: String,
    val schemaVersion: String = "facts-onc-1",
    val programVersion: String = "criteria-program-1",
    val compilerVersion: String,
    val sourceHash: String,
    val scope: List<String>,
    val phase: List<Phase>,
    val startDate: String? = null,
    val lastUpdated: String? = null,
    val title: String,
    val plainSummary: String,
    val sites: List<Site>,
    val hard: List<HardCriterion>,
    val soft: List<SoftQuestion>,
    val burden: List<BurdenItem>,
    val diff: ProgramDiff? = null,
    val family: TrialFamily? = null,
    val review: ProgramReview,
)

// ---------- Inputs ----------

enum class Verdict { APPLIES, DOES_NOT_APPLY, UNKNOWN }

/** Cached soft verdicts, keyed by `qhash`. */
typealias Verdicts = Map<String, Verdict>

/** Where the patient is willing to travel. Coordinates come from the bundled ZIP table (G9). */
data class LocationProfile(val lat: Double, val lon: Double, val radiusKm: Double)

data class EngineConfig(
    /** How many trials go to the soft-question judge per round (Remote Config `shortlist_size`). */
    val shortlistSize: Int = DEFAULT_SHORTLIST_SIZE,
)

const val DEFAULT_SHORTLIST_SIZE = 30

data class ScreenInput(
    val facts: Facts,
    val trials: List<CriteriaProgram>,
    /** null when the patient has not given a location: no distance filter or distance ranking. */
    val profile: LocationProfile?,
    val verdicts: Verdicts,
    val now: String,
    val config: EngineConfig = EngineConfig(),
)

// ---------- Outputs ----------

enum class Truth { TRUE, FALSE, UNKNOWN }

enum class Outcome { PASS, FAIL, OPEN }

enum class Group { POSSIBLE_MATCH, NEEDS_CONVERSATION, NOT_A_MATCH }

/** Why a criterion is unknown, declared in the canonical reporting order. */
enum class UnknownReason {
    FACT_MISSING,
    FACT_STALE,
    FACT_UNDATED,
    LIST_INCOMPLETE,
    FACT_INVALID,
    PREDICATE_INVALID,
    NOT_JUDGED,
    JUDGED_UNKNOWN,
}

enum class CriterionSource { HARD, SOFT }

data class CriterionResult(
    val id: String,
    val source: CriterionSource,
    val kind: CriterionKind,
    val key: Boolean,
    val rescreened: Boolean,
    val truth: Truth,
    val outcome: Outcome,
    /** Facts the criterion reads, for the Evidence Trail (MAT-05). */
    val facts: List<String>,
    /** Facts whose absence, age or incompleteness made it unknown. */
    val unknownFacts: List<String>,
    val unknownReasons: List<UnknownReason>,
    val span: String,
    /** Soft questions only. */
    val qhash: String? = null,
)

data class TrialResult(
    val nctId: String,
    val group: Group,
    val criteria: List<CriterionResult>,
    /** IDs of FAIL criteria: the stated reasons for Not a match. */
    val reasons: List<String>,
    /** IDs of OPEN key criteria. */
    val openKey: List<String>,
    /** IDs of OPEN criteria that are not key. */
    val openOther: List<String>,
    /** Distance to the nearest recruiting site within the radius, km (2 decimals); null without a location. */
    val distanceKm: Double?,
    val sitesInRadius: Int,
    /** Index into the program's `sites` of the nearest recruiting site in range. */
    val nearestSite: Int?,
    /** Some soft questions have never been judged: "Not yet checked closely" (G10). */
    val notYetChecked: Boolean,
)

enum class ExclusionReason { NO_RECRUITING_SITE, OUT_OF_AREA, OUT_OF_SCOPE }

data class ExcludedTrial(val nctId: String, val reason: ExclusionReason)

data class ScreeningResults(
    /** Possible match and Needs a conversation in ranked order, then Not a match by NCT ID. */
    val trials: List<TrialResult>,
    /** NCT IDs of Possible match and Needs a conversation, in ranked order. */
    val ranking: List<String>,
    /** Trials removed before evaluation (location, recruiting status, cancer type). */
    val excluded: List<ExcludedTrial>,
    /** The next trials to send to the judge: top of the ranking with unjudged soft questions. */
    val shortlist: List<String>,
)
