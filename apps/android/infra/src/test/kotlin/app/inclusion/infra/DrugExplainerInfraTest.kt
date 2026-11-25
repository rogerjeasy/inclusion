// Visit Loop's public drug explainer, infra side: it runs on the same cloud-preferring explainer as
// Results Before the Call, and every call is on the ledger as public and patient-free, under its
// own purpose.
package app.inclusion.infra

import app.inclusion.application.DataClass
import app.inclusion.application.InferenceSource
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.ModelAvailability
import app.inclusion.domain.results.PublicTestPrompt
import app.inclusion.records.DrugEntry
import app.inclusion.records.DrugTable
import app.inclusion.records.PublicDrugPrompt
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

private class DrugBackend(var source: InferenceSource) : ExplainerBackend {
    val texts = ArrayList<String>()
    override suspend fun explain(prompt: PublicTestPrompt, cloud: Boolean, timeoutMs: Long): Generated = error("not a test question")
    override suspend fun explain(prompt: PublicDrugPrompt, cloud: Boolean, timeoutMs: Long): Generated {
        texts += prompt.text
        return Generated("Capecitabine is a chemotherapy pill that some cancers are treated with.", source)
    }
}

class DrugExplainerInfraTest {
    private val table = DrugTable(listOf(DrugEntry("capecitabine", "194000", listOf("xeloda"), listOf("ANTIMETABOLITE", "CHEMOTHERAPY"))))
    private val prompt = PublicDrugPrompt.of("capecitabine", "en", table)!!

    @Test
    fun `a drug question goes to the cloud as public text, on the record first`() = runTest {
        val ledger = RecordingLedger()
        val backend = DrugBackend(InferenceSource.IN_CLOUD)
        val out = PublicExplainer(backend, ledger, { ModelAvailability.UNAVAILABLE }, { true }).explain(prompt)!!
        assertEquals(InferenceSource.IN_CLOUD, out.source)
        val e = ledger.entries.single()
        assertEquals(LedgerPurpose.MODEL_PUBLIC_DRUG_EXPLAINER, e.purpose)
        assertEquals(DataClass.PUBLIC, e.dataClass)
        assertTrue(!e.carriesPatientData && e.bytesOut > 0)
        assertTrue("RxNorm ingredient: 194000" in backend.texts.single())
    }

    @Test
    fun `a demo or a build without the cloud answers on the device, sending nothing`() = runTest {
        val ledger = RecordingLedger()
        val out = PublicExplainer(DrugBackend(InferenceSource.ON_DEVICE), ledger, { ModelAvailability.AVAILABLE }, { true }).explain(prompt, allowCloud = false)!!
        assertEquals(InferenceSource.ON_DEVICE, out.source)
        assertEquals(0L, ledger.entries.single().bytesOut)
        assertNull(PublicExplainer(DrugBackend(InferenceSource.ON_DEVICE), RecordingLedger(), { ModelAvailability.UNAVAILABLE }, { false }).explain(prompt))
    }

    @Test
    fun `only an exact table name builds a prompt`() {
        assertNull(PublicDrugPrompt.of("xeloda", "en", table))
        assertNull(PublicDrugPrompt.of("capecitabine 1000 mg", "en", table))
        assertNull(PublicDrugPrompt.of("capecitabine", "pt", table))
    }
}
