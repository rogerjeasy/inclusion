// Model adapters over Firebase AI Logic hybrid inference (mirror apps/web/src/infra/model/aiLogic.ts,
// ADR-06). Two kinds of instance, deliberately:
//   - the device model is built with ONLY_ON_DEVICE in exactly one place (deviceModel) and reads
//     private text and report photos; it can never fall back to the cloud;
//   - the judge gets ONLY_ON_DEVICE or, with the patient's explicit opt-in and the Remote Config
//     switch on, PREFER_ON_DEVICE; its prompt can only be built from the de-identified summary.
// Every call is written to the privacy ledger with the inference source the SDK reports.
@file:OptIn(PublicPreviewAPI::class)

package app.inclusion.infra

import android.graphics.Bitmap
import app.inclusion.application.ConfigPort
import app.inclusion.application.DataClass
import app.inclusion.application.DeviceModelPort
import app.inclusion.application.InferenceSource
import app.inclusion.application.JudgePort
import app.inclusion.application.JudgeResult
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.ModelAvailability
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.PrivacyMode
import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.domain.engine.buildJudgePrompt
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout
import com.google.firebase.ai.InferenceSource as SdkSource

const val DEFAULT_JUDGE_CLOUD_MODEL = "gemini-3.5-flash-lite"
private const val CLOUD_HOST = "firebasevertexai.googleapis.com"
private const val CLOUD_TIMEOUT_MS = 8_000L
/** On-device calls can be slow on the first prompt (warm-up). */
private const val DEVICE_TIMEOUT_MS = 60_000L

/** Maps an SDK error to a code without keeping its message (which can echo the prompt). */
internal fun errorCode(e: Throwable): JudgeError {
    val text = "${e::class.simpleName} ${e.message}"
    return when {
        e is TimeoutCancellationException || Regex("timeout|deadline|\\b504\\b", RegexOption.IGNORE_CASE).containsMatchIn(text) -> JudgeError.TIMEOUT
        Regex("\\b429\\b|RESOURCE_EXHAUSTED|quota", RegexOption.IGNORE_CASE).containsMatchIn(text) -> JudgeError.QUOTA
        Regex("busy|\\b503\\b|unavailable", RegexOption.IGNORE_CASE).containsMatchIn(text) -> JudgeError.BUSY
        else -> JudgeError.SDK
    }
}

class AiLogicModels(app: FirebaseApp, private val ledger: LedgerPort, private val config: ConfigPort) {
    private val ai by lazy { Firebase.ai(app, GenerativeBackend.googleAI()) }

    private suspend fun onDevice() = ledger.append(NewLedgerEntry("this device", LedgerPurpose.MODEL_ON_DEVICE, 0, 0, DataClass.NONE, false))

    // The ONE place a device-only model is constructed.
    private val deviceModel: GenerativeModel by lazy {
        ai.generativeModel(
            modelName = DEFAULT_JUDGE_CLOUD_MODEL,
            onDeviceConfig = OnDeviceConfig(InferenceMode.ONLY_ON_DEVICE),
        )
    }

    private val judges = HashMap<PrivacyMode, GenerativeModel>()
    private fun judgeModel(mode: PrivacyMode): GenerativeModel = judges.getOrPut(mode) {
        ai.generativeModel(
            modelName = DEFAULT_JUDGE_CLOUD_MODEL,
            generationConfig = generationConfig { temperature = 0f; responseMimeType = "application/json" },
            onDeviceConfig = OnDeviceConfig(if (mode == PrivacyMode.CLOUD_BACKUP) InferenceMode.PREFER_ON_DEVICE else InferenceMode.ONLY_ON_DEVICE),
        )
    }

    private suspend fun status(): ModelAvailability = runCatching {
        when (deviceModel.onDeviceExtension?.checkStatus()) {
            OnDeviceModelStatus.AVAILABLE -> ModelAvailability.AVAILABLE
            OnDeviceModelStatus.DOWNLOADABLE -> ModelAvailability.DOWNLOADABLE
            OnDeviceModelStatus.DOWNLOADING -> ModelAvailability.DOWNLOADING
            else -> ModelAvailability.UNAVAILABLE
        }
    }.getOrDefault(ModelAvailability.UNAVAILABLE)

    val judge = object : JudgePort {
        override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
            // Turning the backup off takes effect immediately, and the Remote Config kill switch wins.
            val effective = if (mode == PrivacyMode.CLOUD_BACKUP && config.cloudBackupEnabled()) PrivacyMode.CLOUD_BACKUP else PrivacyMode.DEVICE_ONLY
            val device = status()
            if (effective == PrivacyMode.DEVICE_ONLY && device != ModelAvailability.AVAILABLE) return JudgeResult(JudgeReply.Error(JudgeError.SDK), null)
            val prompt = buildJudgePrompt(summary, batch)
            val expectCloud = device != ModelAvailability.AVAILABLE
            return try {
                val res = withTimeout(if (expectCloud) CLOUD_TIMEOUT_MS else DEVICE_TIMEOUT_MS) { judgeModel(effective).generateContent(prompt) }
                val text = res.text ?: ""
                if (res.inferenceSource == SdkSource.IN_CLOUD) {
                    ledger.append(NewLedgerEntry(CLOUD_HOST, LedgerPurpose.MODEL_CLOUD_BACKUP, prompt.toByteArray().size.toLong(), text.toByteArray().size.toLong(), DataClass.DEIDENTIFIED, true))
                    JudgeResult(JudgeReply.Text(text), InferenceSource.IN_CLOUD)
                } else {
                    onDevice()
                    JudgeResult(JudgeReply.Text(text), InferenceSource.ON_DEVICE)
                }
            } catch (e: Exception) {
                if (expectCloud) {
                    // The request may have left before it failed: record it, honestly, as de-identified.
                    ledger.append(NewLedgerEntry(CLOUD_HOST, LedgerPurpose.MODEL_CLOUD_BACKUP, prompt.toByteArray().size.toLong(), 0, DataClass.DEIDENTIFIED, true))
                }
                JudgeResult(JudgeReply.Error(errorCode(e)), null)
            }
        }
    }

    val device = object : DeviceModelPort {
        override suspend fun availability() = status()

        override suspend fun download(onProgress: (Long) -> Unit): ModelAvailability {
            ledger.append(NewLedgerEntry("AICore (model download)", LedgerPurpose.MODEL_DOWNLOAD, 0, 0, DataClass.PUBLIC, false))
            runCatching {
                val ext = deviceModel.onDeviceExtension ?: return@runCatching
                ext.download().collect { s ->
                    if (s is DownloadStatus.DownloadInProgress) onProgress(s.totalBytesDownloaded)
                }
                ext.warmUp()
            }
            return status()
        }

        override suspend fun readText(prompt: String): String {
            check(status() == ModelAvailability.AVAILABLE) { "device-model-unavailable" }
            val res = withTimeout(DEVICE_TIMEOUT_MS) { deviceModel.generateContent(prompt) }
            check(res.inferenceSource == SdkSource.ON_DEVICE) { "not-on-device" }
            onDevice()
            return res.text ?: ""
        }

        override suspend fun readImage(prompt: String, image: Any): String {
            check(status() == ModelAvailability.AVAILABLE) { "device-model-unavailable" }
            val bitmap = image as Bitmap
            val res = withTimeout(DEVICE_TIMEOUT_MS) { deviceModel.generateContent(content { image(bitmap); text(prompt) }) }
            check(res.inferenceSource == SdkSource.ON_DEVICE) { "not-on-device" }
            onDevice()
            return res.text ?: ""
        }
    }
}
