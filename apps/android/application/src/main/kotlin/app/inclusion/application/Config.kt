// Remote Config controls (OPS-05, contract C4). Every client reads the same keys, with in-code
// defaults identical to firebase/remoteconfig.template.json, and honours every one of them. A
// switched-off feature shows a plain "turned off for now" state, never an error.
package app.inclusion.application

/** Feature kill switches (C4). The rules always run; a switch only turns off the named part. */
enum class Feature(val key: String) {
    REPORT_SNAP("feature_report_snap"),
    LENS_MODEL("feature_lens_model"),
    INTERVIEW_MODEL("feature_interview_model"),
    TRIAL_QA("feature_trial_qa"),
    SHARE_LINK("feature_share_link"),
    PRESSURE_MAP("feature_pressure_map"),
    IMPACT_COUNTERS("feature_impact_counters"),
}

/** One read of every key, so a screen sees a consistent set. */
data class AppConfig(
    val cloudBackupEnabled: Boolean = true,
    val features: Map<Feature, Boolean> = Feature.entries.associateWith { true },
    /** Default for the "Share anonymous usage counts" toggle (PRV-13). */
    val telemetryEnabledDefault: Boolean = false,
    val shortlistSize: Int = 30,
    val judgeBatchSize: Int = 5,
    val judgeTimeoutMs: Long = 8_000,
    /** Prompt variant id, staged through a Remote Config percent condition. */
    val judgePromptVersion: String = JUDGE_PROMPT_VERSION,
    val minAppVersionAndroid: String = "0.0.0",
    /** The cloud model behind the private cloud backup (Remote Config `judge_cloud_model`). */
    val judgeCloudModel: String = DEFAULT_JUDGE_CLOUD_MODEL,
) {
    fun on(f: Feature): Boolean = features[f] ?: true
}

/** The judge's cloud model when Remote Config holds none (or an odd value), as the template states. */
const val DEFAULT_JUDGE_CLOUD_MODEL = "gemini-3.5-flash-lite"

/** A model id Remote Config may name: lower-case letters, digits, dots and dashes (as on the web). */
private val MODEL_ID = Regex("^[a-z0-9.-]{3,64}$")

/** The only judge prompt this build has; an unknown variant falls back to it. */
const val JUDGE_PROMPT_VERSION = "judge-1"

/** Bounds a client applies to whatever Remote Config returns (a bad value never breaks screening). */
fun AppConfig.bounded(): AppConfig = copy(
    shortlistSize = shortlistSize.takeIf { it in 1..200 } ?: 30,
    judgeBatchSize = judgeBatchSize.takeIf { it in 1..5 } ?: 5,
    judgeTimeoutMs = judgeTimeoutMs.takeIf { it in 1_000..60_000 } ?: 8_000,
    judgePromptVersion = judgePromptVersion.takeIf { it == JUDGE_PROMPT_VERSION } ?: JUDGE_PROMPT_VERSION,
    judgeCloudModel = judgeCloudModel.trim().takeIf { MODEL_ID.matches(it) } ?: DEFAULT_JUDGE_CLOUD_MODEL,
)

private fun parts(v: String): List<Int>? {
    val core = v.trim().substringBefore('-').substringBefore('+')
    val p = core.split('.')
    if (p.isEmpty() || p.size > 4) return null
    return p.map { it.toIntOrNull()?.takeIf { n -> n >= 0 } ?: return null }
}

/**
 * Whether [current] is older than [minimum] (dotted numbers; a pre-release suffix is ignored). A
 * malformed minimum never blocks anyone: the update screen is for real releases only.
 */
fun isBelowMinVersion(current: String, minimum: String): Boolean {
    val min = parts(minimum) ?: return false
    val cur = parts(current) ?: return false
    for (i in 0 until maxOf(min.size, cur.size)) {
        val a = cur.getOrElse(i) { 0 }
        val b = min.getOrElse(i) { 0 }
        if (a != b) return a < b
    }
    return false
}
