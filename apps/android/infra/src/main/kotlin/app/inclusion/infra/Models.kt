// Model routing (mirror apps/web/src/infra/model/aiLogic.ts, ADR-06). Pure decisions over a
// ModelBackend: the Privacy Dial picks the judge's inference mode, the Remote Config kill switch
// wins, and the device port is device-only whatever the dial says. The SDK calls live in the
// egress module (the judge) and infra/device (device-only); tests drive this router with fakes.
package app.inclusion.infra

import app.inclusion.application.ConfigPort
import app.inclusion.application.DeviceModelPort
import app.inclusion.application.InferenceSource
import app.inclusion.application.JudgePort
import app.inclusion.application.JudgeResult
import app.inclusion.application.ModelAvailability
import app.inclusion.application.ModelFault
import app.inclusion.application.Phi
import app.inclusion.application.PrivacyMode
import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeQuestion
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.infra.egress.JudgePrompt
import kotlinx.coroutines.TimeoutCancellationException
import kotlin.coroutines.cancellation.CancellationException

/**
 * The SDK inference mode for one call; NONE: no model may answer (rules only). ONLY_IN_CLOUD is the
 * hybrid retry only: with the cloud backup on, a question the device answered badly.
 */
enum class Route { ONLY_ON_DEVICE, PREFER_ON_DEVICE, ONLY_IN_CLOUD, NONE }

data class Generated(val text: String, val source: InferenceSource)

/** The judge model (egress/AiLogicGateway.kt): may reach the cloud, takes only a JudgePrompt. */
interface JudgeBackend {
    suspend fun judge(prompt: JudgePrompt, route: Route, expectCloud: Boolean, timeoutMs: Long): Generated

    /** The on-device audit: ONLY_ON_DEVICE always; throws when the reply did not come from this device. */
    suspend fun audit(prompt: JudgePrompt, timeoutMs: Long): Generated
}

/** The device-only model (device/OnDeviceModel.kt): reads Phi, never leaves the device. */
interface DeviceBackend {
    suspend fun status(): ModelAvailability
    suspend fun download(onProgress: (Long) -> Unit)
    suspend fun warmUp()
    suspend fun text(prompt: Phi<String>, timeoutMs: Long): Generated
    suspend fun image(prompt: String, image: Phi<Any>, timeoutMs: Long): Generated
}

/** On-device calls can be slow on the first prompt (warm-up). */
const val DEVICE_TIMEOUT_MS = 60_000L

/**
 * The judge's route (PRV-01): Device only → ONLY_ON_DEVICE (or nothing when this device has no
 * model); private cloud backup → PREFER_ON_DEVICE, but only while the Remote Config switch is on.
 */
fun judgeRoute(mode: PrivacyMode, cloudBackupEnabled: Boolean, device: ModelAvailability): Route {
    val cloud = mode == PrivacyMode.CLOUD_BACKUP && cloudBackupEnabled
    return when {
        cloud -> Route.PREFER_ON_DEVICE
        device == ModelAvailability.AVAILABLE -> Route.ONLY_ON_DEVICE
        else -> Route.NONE
    }
}

/** Maps an SDK or AICore error to a fault, without keeping its message (it can echo the prompt). */
fun faultOf(e: Throwable): ModelFault {
    val text = "${e::class.simpleName} ${e.message}"
    fun has(p: String) = Regex(p, RegexOption.IGNORE_CASE).containsMatchIn(text)
    return when {
        e is TimeoutCancellationException || has("timeout|timed out|deadline|\\b504\\b") -> ModelFault.TIMEOUT
        has("background") -> ModelFault.BACKGROUND
        has("battery") -> ModelFault.BATTERY
        has("\\b429\\b|RESOURCE_EXHAUSTED|quota") -> ModelFault.QUOTA
        has("not[ _]available|not[ _]supported|unsupported|not[ _]found|needs[ _]system[ _]update") -> ModelFault.UNAVAILABLE
        has("busy|\\b503\\b|unavailable|too many") -> ModelFault.BUSY
        else -> ModelFault.ERROR
    }
}

/** The engine's error code for a fault (the validator turns every one into Unknown). */
fun ModelFault.judgeError(): JudgeError = when (this) {
    ModelFault.TIMEOUT -> JudgeError.TIMEOUT
    ModelFault.BUSY -> JudgeError.BUSY
    ModelFault.QUOTA, ModelFault.BATTERY, ModelFault.BACKGROUND -> JudgeError.QUOTA
    ModelFault.UNAVAILABLE, ModelFault.ERROR -> JudgeError.SDK
}

/** Kept for callers that only need the engine's code. */
internal fun errorCode(e: Throwable): JudgeError = faultOf(e).judgeError()

class ModelRouter(private val judgeModel: JudgeBackend, private val backend: DeviceBackend, private val config: ConfigPort) {
    val judge = object : JudgePort {
        override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
            val cfg = config.current()
            val device = backend.status()
            val route = judgeRoute(mode, cfg.cloudBackupEnabled, device)
            if (route == Route.NONE) return JudgeResult(JudgeReply.Error(JudgeError.SDK), null, ModelFault.UNAVAILABLE)
            val expectCloud = route == Route.PREFER_ON_DEVICE && device != ModelAvailability.AVAILABLE
            return call(summary, batch, route, expectCloud, if (expectCloud) cfg.judgeTimeoutMs else DEVICE_TIMEOUT_MS)
        }

        override suspend fun judgeInCloud(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
            // A retry in the cloud is only ever a cloud-backup call: the dial, then the kill switch.
            val cfg = config.current()
            if (mode != PrivacyMode.CLOUD_BACKUP || !cfg.cloudBackupEnabled) {
                return JudgeResult(JudgeReply.Error(JudgeError.SDK), null, ModelFault.UNAVAILABLE)
            }
            return call(summary, batch, Route.ONLY_IN_CLOUD, true, cfg.judgeTimeoutMs)
        }

        private suspend fun call(summary: DeidentifiedSummary, batch: JudgeBatch, route: Route, expectCloud: Boolean, timeoutMs: Long): JudgeResult =
            try {
                val g = judgeModel.judge(JudgePrompt.of(summary, batch), route, expectCloud, timeoutMs)
                JudgeResult(JudgeReply.Text(g.text), g.source)
            } catch (e: TimeoutCancellationException) {
                JudgeResult(JudgeReply.Error(JudgeError.TIMEOUT), null, ModelFault.TIMEOUT)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val f = faultOf(e)
                JudgeResult(JudgeReply.Error(f.judgeError()), null, f)
            }

        // The audit is a second reading by this device's model, ONLY_ON_DEVICE whatever the dial
        // says; without an on-device model there is nothing to audit with, and the answer fails closed.
        override suspend fun audit(summary: DeidentifiedSummary, question: JudgeQuestion): JudgeResult {
            if (backend.status() != ModelAvailability.AVAILABLE) return JudgeResult(JudgeReply.Error(JudgeError.SDK), null, ModelFault.UNAVAILABLE)
            return try {
                val g = judgeModel.audit(JudgePrompt.audit(summary, question), DEVICE_TIMEOUT_MS)
                if (g.source != InferenceSource.ON_DEVICE) JudgeResult(JudgeReply.Error(JudgeError.SDK), null, ModelFault.UNAVAILABLE)
                else JudgeResult(JudgeReply.Text(g.text), InferenceSource.ON_DEVICE)
            } catch (e: TimeoutCancellationException) {
                JudgeResult(JudgeReply.Error(JudgeError.TIMEOUT), null, ModelFault.TIMEOUT)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val f = faultOf(e)
                JudgeResult(JudgeReply.Error(f.judgeError()), null, f)
            }
        }

        override suspend fun warmUp() {
            if (backend.status() == ModelAvailability.AVAILABLE) runCatching { backend.warmUp() }
        }
    }

    val device = object : DeviceModelPort {
        override suspend fun availability() = backend.status()

        override suspend fun download(onProgress: (Long) -> Unit): ModelAvailability {
            runCatching { backend.download(onProgress) }
            return backend.status()
        }

        override suspend fun readText(prompt: Phi<String>): String {
            check(backend.status() == ModelAvailability.AVAILABLE) { "device-model-unavailable" }
            val g = backend.text(prompt, DEVICE_TIMEOUT_MS)
            check(g.source == InferenceSource.ON_DEVICE) { "not-on-device" }
            return g.text
        }

        override suspend fun readImage(prompt: String, image: Phi<Any>): String {
            check(backend.status() == ModelAvailability.AVAILABLE) { "device-model-unavailable" }
            val g = backend.image(prompt, image, DEVICE_TIMEOUT_MS)
            check(g.source == InferenceSource.ON_DEVICE) { "not-on-device" }
            return g.text
        }
    }
}
