// Firebase AI Logic for the shortlist judge (MAT-02, ADR-06). The judge is built per route:
// ONLY_ON_DEVICE, or PREFER_ON_DEVICE when the patient opted in and the kill switch is on, so it
// may reach the cloud (and ONLY_IN_CLOUD for the hybrid retry, under the same two conditions). The
// cloud model is the Remote Config `judge_cloud_model`. Its prompt is a JudgePrompt, which only the de-identified summary and
// public questions can produce. Every call is recorded with the inference source the SDK reports.
// (Notes, photos and the person's own words go to infra/device instead: device-only, never here.)
@file:OptIn(PublicPreviewAPI::class)

package app.inclusion.infra.egress

import app.inclusion.application.DEFAULT_JUDGE_CLOUD_MODEL
import app.inclusion.application.DataClass
import app.inclusion.application.InferenceSource
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeQuestion
import app.inclusion.domain.engine.buildAuditPrompt
import app.inclusion.domain.engine.buildJudgePrompt
import app.inclusion.infra.Generated
import app.inclusion.infra.JudgeBackend
import app.inclusion.infra.Route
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

/** The judge's prompt: buildable only from the de-identified summary and public questions. */
class JudgePrompt private constructor(val text: String) {
    companion object {
        fun of(summary: DeidentifiedSummary, batch: JudgeBatch) = JudgePrompt(buildJudgePrompt(summary, batch))

        /** The on-device audit's prompt for one question (Audit.kt): the same two inputs only. */
        fun audit(summary: DeidentifiedSummary, question: JudgeQuestion) = JudgePrompt(buildAuditPrompt(summary, question))
    }
}

class AiLogicGateway(
    app: FirebaseApp,
    private val ledger: LedgerPort,
    /** The cloud model's id, read at each call (Remote Config `judge_cloud_model`, already bounded). */
    private val cloudModel: () -> String = { DEFAULT_JUDGE_CLOUD_MODEL },
) : JudgeBackend {
    private val ai by lazy { Firebase.ai(app, GenerativeBackend.googleAI()) }

    private val judges = HashMap<Pair<Route, String>, GenerativeModel>()
    private fun judgeModel(route: Route): GenerativeModel = synchronized(judges) {
        val name = cloudModel()
        judges.getOrPut(route to name) {
            ai.generativeModel(
                modelName = name,
                generationConfig = generationConfig { temperature = 0f; responseMimeType = "application/json" },
                onDeviceConfig = OnDeviceConfig(inferenceMode(route)),
            )
        }
    }

    override suspend fun judge(prompt: JudgePrompt, route: Route, expectCloud: Boolean, timeoutMs: Long): Generated {
        check(route != Route.NONE) { "no-route" }
        val bytesOut = prompt.text.toByteArray().size.toLong()
        // When the device can't answer, the request goes to the cloud: record it before it leaves.
        if (expectCloud) ledger.record(NewLedgerEntry(Hosts.AI_LOGIC, LedgerPurpose.MODEL_CLOUD_BACKUP, bytesOut, 0, DataClass.DEIDENTIFIED, true))
        val res = withTimeout(timeoutMs) { judgeModel(route).generateContent(prompt.text) }
        val text = res.text ?: ""
        return if (res.inferenceSource == SdkSource.IN_CLOUD) {
            // The SDK fell back after a device error: record that too, honestly, as de-identified.
            if (!expectCloud) ledger.record(NewLedgerEntry(Hosts.AI_LOGIC, LedgerPurpose.MODEL_CLOUD_BACKUP, bytesOut, text.toByteArray().size.toLong(), DataClass.DEIDENTIFIED, true))
            Generated(text, InferenceSource.IN_CLOUD)
        } else {
            ledger.record(NewLedgerEntry(Hosts.THIS_DEVICE, LedgerPurpose.MODEL_ON_DEVICE, 0, 0, DataClass.NONE, false))
            Generated(text, InferenceSource.ON_DEVICE)
        }
    }

    // The audit is a second reading by THIS device's model only: the ONLY_ON_DEVICE judge model,
    // whatever the dial says, so it can never reach the cloud. Like the judge it asks for JSON
    // (responseMimeType) and passes no response schema; Audit.kt's reader is strict instead.
    override suspend fun audit(prompt: JudgePrompt, timeoutMs: Long): Generated {
        val res = withTimeout(timeoutMs) { judgeModel(Route.ONLY_ON_DEVICE).generateContent(prompt.text) }
        check(res.inferenceSource == SdkSource.ON_DEVICE) { "not-on-device" }
        ledger.record(NewLedgerEntry(Hosts.THIS_DEVICE, LedgerPurpose.MODEL_ON_DEVICE, 0, 0, DataClass.NONE, false))
        return Generated(res.text ?: "", InferenceSource.ON_DEVICE)
    }
}

/** The SDK mode for a route (NONE never reaches the SDK). */
internal fun inferenceMode(route: Route): InferenceMode = when (route) {
    Route.PREFER_ON_DEVICE -> InferenceMode.PREFER_ON_DEVICE
    Route.ONLY_IN_CLOUD -> InferenceMode.ONLY_IN_CLOUD
    Route.ONLY_ON_DEVICE, Route.NONE -> InferenceMode.ONLY_ON_DEVICE
}
