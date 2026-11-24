// Remote Config controls (OPS-05, contract C4) with in-code defaults identical to
// firebase/remoteconfig.template.json. Reads are local and bounded; a missing or odd value falls
// back to its default, so a bad template can never break screening.
package app.inclusion.infra

import app.inclusion.application.AppConfig
import app.inclusion.application.ConfigPort
import app.inclusion.application.DEFAULT_JUDGE_CLOUD_MODEL
import app.inclusion.application.Feature
import app.inclusion.application.JUDGE_PROMPT_VERSION
import app.inclusion.application.bounded
import app.inclusion.infra.egress.RemoteValues

/** The C4 defaults, as the template states them. */
val CONFIG_DEFAULTS: Map<String, Any> = buildMap {
    put("cloud_backup_enabled", true)
    for (f in Feature.entries) put(f.key, true)
    put("telemetry_enabled_default", false)
    put("shortlist_size", 30L)
    put("judge_batch_size", 5L)
    put("judge_timeout_ms", 8000L)
    put("judge_prompt_version", JUDGE_PROMPT_VERSION)
    put("min_app_version_android", "0.0.0")
    put("judge_cloud_model", DEFAULT_JUDGE_CLOUD_MODEL)
}

/** Reads one AppConfig from raw values (pure, so tests can feed any template). */
fun configFrom(bool: (String) -> Boolean?, long: (String) -> Long?, string: (String) -> String?): AppConfig {
    val d = AppConfig()
    return AppConfig(
        cloudBackupEnabled = bool("cloud_backup_enabled") ?: d.cloudBackupEnabled,
        features = Feature.entries.associateWith { bool(it.key) ?: true },
        telemetryEnabledDefault = bool("telemetry_enabled_default") ?: d.telemetryEnabledDefault,
        shortlistSize = long("shortlist_size")?.toInt() ?: d.shortlistSize,
        judgeBatchSize = long("judge_batch_size")?.toInt() ?: d.judgeBatchSize,
        judgeTimeoutMs = long("judge_timeout_ms") ?: d.judgeTimeoutMs,
        judgePromptVersion = string("judge_prompt_version")?.takeIf { it.isNotBlank() } ?: d.judgePromptVersion,
        minAppVersionAndroid = string("min_app_version_android")?.takeIf { it.isNotBlank() } ?: d.minAppVersionAndroid,
        judgeCloudModel = string("judge_cloud_model")?.takeIf { it.isNotBlank() } ?: d.judgeCloudModel,
    ).bounded()
}

class RemoteConfigAdapter(private val remote: RemoteValues) : ConfigPort {
    init { remote.setDefaults(CONFIG_DEFAULTS) }

    override fun current(): AppConfig = configFrom(remote::bool, remote::long, remote::string)
    override fun cloudBackupEnabled() = current().cloudBackupEnabled
    override fun shortlistSize() = current().shortlistSize

    override suspend fun refresh() {
        runCatching { remote.fetch() }
    }
}
