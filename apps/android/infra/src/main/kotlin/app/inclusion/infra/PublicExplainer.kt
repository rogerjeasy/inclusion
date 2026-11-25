// The public explainer port (RBC-06, and Visit Loop's drug explainer): routes a PublicTestPrompt or a
// PublicDrugPrompt to the cloud-preferring model when this build and Remote Config allow the cloud
// (cost control: debug builds never do), else to the device; null when neither can answer (the
// built-in glossary entry is shown). Every call is in the privacy ledger first, as public and
// patient-free, under its own purpose, with the source the SDK reports.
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
import app.inclusion.records.PublicDrugPrompt

const val EXPLAINER_TIMEOUT_MS = 12_000L
private const val AI_LOGIC_HOST = "firebasevertexai.googleapis.com"

interface ExplainerBackend {
    suspend fun explain(prompt: PublicTestPrompt, cloud: Boolean, timeoutMs: Long): Generated

    /** The drug explainer on the same instances; a backend without it answers nothing. */
    suspend fun explain(prompt: PublicDrugPrompt, cloud: Boolean, timeoutMs: Long): Generated =
        throw UnsupportedOperationException("no drug explainer")
}

class PublicExplainer(
    private val backend: ExplainerBackend,
    private val ledger: LedgerPort,
    private val deviceStatus: suspend () -> ModelAvailability,
    private val cloudAllowed: () -> Boolean,
) : TestExplainerPort {
    override suspend fun explain(prompt: PublicTestPrompt, allowCloud: Boolean): Explanation? =
        route(prompt.text, LedgerPurpose.MODEL_PUBLIC_EXPLAINER, allowCloud) { cloud -> backend.explain(prompt, cloud, EXPLAINER_TIMEOUT_MS) }

    override suspend fun explain(prompt: PublicDrugPrompt, allowCloud: Boolean): Explanation? =
        route(prompt.text, LedgerPurpose.MODEL_PUBLIC_DRUG_EXPLAINER, allowCloud) { cloud -> backend.explain(prompt, cloud, EXPLAINER_TIMEOUT_MS) }

    private suspend fun route(text: String, purpose: LedgerPurpose, allowCloud: Boolean, generate: suspend (Boolean) -> Generated): Explanation? {
        val cloud = allowCloud && cloudAllowed()
        if (!cloud && deviceStatus() != ModelAvailability.AVAILABLE) return null
        val bytesOut = text.toByteArray().size.toLong()
        // The public question may go to the cloud: on the record before it leaves.
        if (cloud) ledger.append(NewLedgerEntry(AI_LOGIC_HOST, purpose, bytesOut, 0, DataClass.PUBLIC, false))
        val out = try {
            generate(cloud)
        } catch (e: kotlinx.coroutines.CancellationException) {
            if (e is kotlinx.coroutines.TimeoutCancellationException) return null else throw e
        } catch (_: Exception) {
            return null
        }
        if (out.source == InferenceSource.ON_DEVICE) {
            ledger.append(NewLedgerEntry("this device", purpose, 0, 0, DataClass.NONE, false))
        }
        val cleaned = cleanExplanation(out.text) ?: return null
        return Explanation(cleaned, out.source)
    }
}
