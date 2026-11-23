// The public test explainer port (RBC-06): routes the PublicTestPrompt to the cloud-preferring model
// when this build and Remote Config allow the cloud (cost control: debug builds never do), else to
// the device; null when neither can answer (the built-in glossary entry is shown). Every call is in
// the privacy ledger first, as public and patient-free, with the source the SDK reports.
package app.inclusion.infra

import app.inclusion.application.DataClass
import app.inclusion.application.Explanation
import app.inclusion.application.InferenceSource
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.ModelAvailability
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.TestExplainerPort
import app.inclusion.domain.results.PublicTestPrompt
import app.inclusion.domain.results.cleanExplanation

const val EXPLAINER_TIMEOUT_MS = 12_000L
private const val AI_LOGIC_HOST = "firebasevertexai.googleapis.com"

interface ExplainerBackend {
    suspend fun explain(prompt: PublicTestPrompt, cloud: Boolean, timeoutMs: Long): Generated
}

class PublicExplainer(
    private val backend: ExplainerBackend,
    private val ledger: LedgerPort,
    private val deviceStatus: suspend () -> ModelAvailability,
    private val cloudAllowed: () -> Boolean,
) : TestExplainerPort {
    override suspend fun explain(prompt: PublicTestPrompt, allowCloud: Boolean): Explanation? {
        val cloud = allowCloud && cloudAllowed()
        if (!cloud && deviceStatus() != ModelAvailability.AVAILABLE) return null
        val bytesOut = prompt.text.toByteArray().size.toLong()
        // The public question may go to the cloud: on the record before it leaves.
        if (cloud) ledger.append(NewLedgerEntry(AI_LOGIC_HOST, LedgerPurpose.MODEL_PUBLIC_EXPLAINER, bytesOut, 0, DataClass.PUBLIC, false))
        val out = try {
            backend.explain(prompt, cloud, EXPLAINER_TIMEOUT_MS)
        } catch (e: kotlinx.coroutines.CancellationException) {
            if (e is kotlinx.coroutines.TimeoutCancellationException) return null else throw e
        } catch (_: Exception) {
            return null
        }
        if (out.source == InferenceSource.ON_DEVICE) {
            ledger.append(NewLedgerEntry("this device", LedgerPurpose.MODEL_PUBLIC_EXPLAINER, 0, 0, DataClass.NONE, false))
        }
        val text = cleanExplanation(out.text) ?: return null
        return Explanation(text, out.source)
    }
}
