// Hybrid routing, made visible (mirror the web's RouteSummary and the trial page's AnsweredBy): how
// many answers each rung of the ladder gave in a screening, and where one soft answer came from.
package app.inclusion.application

import app.inclusion.domain.engine.Verdicts

/** One rung of the results routing summary. */
enum class RouteRung { RULES, PREPARED, DEVICE, FAMILY, CLOUD, OPEN }

data class RouteRow(val rung: RouteRung, val count: Int)

/**
 * The routing summary after a screening: rules, prepared in advance (a demo only), this device, a
 * family device (only when it answered something), the cloud, and what is still open.
 */
fun routeRows(stats: ScreeningStats, isDemo: Boolean): List<RouteRow> = buildList {
    add(RouteRow(RouteRung.RULES, stats.settledByRules))
    if (isDemo) add(RouteRow(RouteRung.PREPARED, stats.prepared ?: 0))
    add(RouteRow(RouteRung.DEVICE, stats.judgedOnDevice))
    if (stats.judgedOnFamily > 0) add(RouteRow(RouteRung.FAMILY, stats.judgedOnFamily))
    add(RouteRow(RouteRung.CLOUD, stats.judgedInCloud))
    add(RouteRow(RouteRung.OPEN, stats.unknown))
}

/** What the evidence trail says about one soft question's answer. */
sealed interface AnswerLabel {
    /** Where it came from, with the model's name for PREPARED. */
    data class From(val source: VerdictSource, val model: String) : AnswerLabel

    /** Answered, but by a record older than per-answer sources: the generic "Checked by AI". */
    data object Generic : AnswerLabel
}

/** Null when the question has no answer yet (nothing to label). */
fun answerLabel(qhash: String, verdicts: Verdicts, verdictBy: VerdictSources, preparedBy: String?): AnswerLabel? {
    if (qhash !in verdicts) return null
    val by = verdictBy[qhash] ?: return AnswerLabel.Generic
    return AnswerLabel.From(by, preparedBy ?: "AI")
}
