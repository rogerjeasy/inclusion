// The public test explainer's model (RBC-06, data-class map: "public, interactive"). Its own
// instances, constructed only here: PREFER_IN_CLOUD (public medicine reads best on the strong cloud
// model; the SDK falls back to the device offline) or, when the cloud is not allowed,
// ONLY_ON_DEVICE. The only input is a PublicTestPrompt, buildable from the public test table only.
@file:OptIn(PublicPreviewAPI::class)

package app.inclusion.infra.egress

import app.inclusion.application.InferenceSource
import app.inclusion.domain.results.PublicTestPrompt
import app.inclusion.infra.ExplainerBackend
import app.inclusion.infra.Generated
import app.inclusion.records.PublicDrugPrompt
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.generationConfig
import kotlinx.coroutines.withTimeout
import com.google.firebase.ai.InferenceSource as SdkSource

const val DEFAULT_EXPLAINER_MODEL = "gemini-3.5-flash-lite"

class ExplainerGateway(app: FirebaseApp) : ExplainerBackend {
    private val ai by lazy { Firebase.ai(app, GenerativeBackend.googleAI()) }
    private val models = HashMap<Boolean, GenerativeModel>()

    private fun model(cloud: Boolean): GenerativeModel = synchronized(models) {
        models.getOrPut(cloud) {
            ai.generativeModel(
                modelName = DEFAULT_EXPLAINER_MODEL,
                generationConfig = generationConfig { temperature = 0.2f; maxOutputTokens = 400 },
                onDeviceConfig = OnDeviceConfig(if (cloud) InferenceMode.PREFER_IN_CLOUD else InferenceMode.ONLY_ON_DEVICE),
            )
        }
    }

    override suspend fun explain(prompt: PublicTestPrompt, cloud: Boolean, timeoutMs: Long): Generated = generate(prompt.text, cloud, timeoutMs)

    /** Visit Loop's public drug explainer: the same instances, a PublicDrugPrompt only. */
    override suspend fun explain(prompt: PublicDrugPrompt, cloud: Boolean, timeoutMs: Long): Generated = generate(prompt.text, cloud, timeoutMs)

    private suspend fun generate(publicText: String, cloud: Boolean, timeoutMs: Long): Generated {
        val res = withTimeout(timeoutMs) { model(cloud).generateContent(publicText) }
        return Generated(res.text ?: "", if (res.inferenceSource == SdkSource.IN_CLOUD) InferenceSource.IN_CLOUD else InferenceSource.ON_DEVICE)
    }
}
