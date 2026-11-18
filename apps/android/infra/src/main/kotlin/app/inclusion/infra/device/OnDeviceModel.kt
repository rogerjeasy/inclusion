// The device-only model (ADR-06): Gemini Nano through Firebase AI Logic with ONLY_ON_DEVICE, the
// one inference mode this package may use (EgressSweepTest checks it). It reads Phi, the person's
// notes, report photos and own words, and can never fall back to the cloud: a reply the SDK says
// came from anywhere but this device is refused. AICore, the system service, downloads the model
// itself; the download is recorded in the privacy ledger.
@file:OptIn(PublicPreviewAPI::class)

package app.inclusion.infra.device

import android.graphics.Bitmap
import app.inclusion.application.DataClass
import app.inclusion.application.InferenceSource
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.ModelAvailability
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.Phi
import app.inclusion.infra.DeviceBackend
import app.inclusion.infra.Generated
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
import kotlinx.coroutines.withTimeout
import com.google.firebase.ai.InferenceSource as SdkSource

private const val THIS_DEVICE = "this device"

class OnDeviceModel(app: FirebaseApp, private val ledger: LedgerPort, modelName: String) : DeviceBackend {
    // The ONE place a device-only model is constructed.
    private val model: GenerativeModel by lazy {
        Firebase.ai(app, GenerativeBackend.googleAI()).generativeModel(modelName = modelName, onDeviceConfig = OnDeviceConfig(InferenceMode.ONLY_ON_DEVICE))
    }

    private suspend fun recordOnDevice() = ledger.append(NewLedgerEntry(THIS_DEVICE, LedgerPurpose.MODEL_ON_DEVICE, 0, 0, DataClass.NONE, false))

    override suspend fun status(): ModelAvailability = runCatching {
        when (model.onDeviceExtension?.checkStatus()) {
            OnDeviceModelStatus.AVAILABLE -> ModelAvailability.AVAILABLE
            OnDeviceModelStatus.DOWNLOADABLE -> ModelAvailability.DOWNLOADABLE
            OnDeviceModelStatus.DOWNLOADING -> ModelAvailability.DOWNLOADING
            else -> ModelAvailability.UNAVAILABLE
        }
    }.getOrDefault(ModelAvailability.UNAVAILABLE)

    override suspend fun download(onProgress: (Long) -> Unit) {
        ledger.append(NewLedgerEntry("AICore (model download)", LedgerPurpose.MODEL_DOWNLOAD, 0, 0, DataClass.PUBLIC, false))
        val ext = model.onDeviceExtension ?: return
        ext.download().collect { s -> if (s is DownloadStatus.DownloadInProgress) onProgress(s.totalBytesDownloaded) }
        ext.warmUp()
    }

    override suspend fun warmUp() {
        model.onDeviceExtension?.warmUp()
    }

    override suspend fun text(prompt: Phi<String>, timeoutMs: Long): Generated {
        val res = withTimeout(timeoutMs) { prompt.readOnDevice { p -> model.generateContent(p) } }
        check(res.inferenceSource == SdkSource.ON_DEVICE) { "not-on-device" }
        recordOnDevice()
        return Generated(res.text ?: "", InferenceSource.ON_DEVICE)
    }

    override suspend fun image(prompt: String, image: Phi<Any>, timeoutMs: Long): Generated {
        val res = withTimeout(timeoutMs) { image.readOnDevice { img -> model.generateContent(content { image(img as Bitmap); text(prompt) }) } }
        check(res.inferenceSource == SdkSource.ON_DEVICE) { "not-on-device" }
        recordOnDevice()
        return Generated(res.text ?: "", InferenceSource.ON_DEVICE)
    }
}
