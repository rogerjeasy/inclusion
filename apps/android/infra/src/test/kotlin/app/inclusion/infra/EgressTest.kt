package app.inclusion.infra

import app.inclusion.application.BindableLedger
import app.inclusion.application.DataClass
import app.inclusion.application.LedgerEntry
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.VaultPort
import app.inclusion.application.phi
import app.inclusion.infra.egress.HttpResult
import app.inclusion.infra.egress.PublicHttp
import app.inclusion.infra.egress.PublicPath
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class RecordingLedger : BindableLedger {
    val entries = ArrayList<NewLedgerEntry>()
    override suspend fun bind(vault: VaultPort?) {}
    override suspend fun append(entry: NewLedgerEntry) { entries += entry }
    override suspend fun list(): List<LedgerEntry> = entries.mapIndexed { i, e -> LedgerEntry("$i", "t", e.host, e.purpose, e.bytesOut, e.bytesIn, e.dataClass, e.carriesPatientData) }
    override fun subscribe(listener: () -> Unit): () -> Unit = {}
}

class EgressTest {
    @Test
    fun `a public download is recorded before it is sent`() = runTest {
        val ledger = RecordingLedger()
        val seen = ArrayList<String>()
        val http = PublicHttp(ledger, "https://inclusion.example") { url ->
            // The ledger already holds this request when the transport runs.
            assertEquals(1, ledger.entries.size)
            seen += url
            HttpResult(200, "{}".toByteArray())
        }
        http.get(PublicPath.of("/bundles/oncology-us.json"), LedgerPurpose.TRIAL_LIST_CHECK)
        assertEquals(listOf("https://inclusion.example/bundles/oncology-us.json"), seen)
        val e = ledger.entries.single()
        assertEquals("inclusion.example", e.host)
        assertEquals(DataClass.PUBLIC, e.dataClass)
        assertEquals(false, e.carriesPatientData)
    }

    @Test
    fun `only the public bundle files can be requested`() {
        PublicPath.of("/bundles/oncology-us-v42.bundle")
        PublicPath.of("/bundles/oncology-us-v42.demo.json")
        for (bad in listOf("/bundles/../users/x", "/api/facts?her2=low", "/bundles/oncology-us-v0.bundle", "https://evil.example/", "/bundles/oncology-us.json?zip=94110")) {
            assertFailsWith<IllegalArgumentException>(bad) { PublicPath.of(bad) }
        }
    }

    @Test
    fun `counter payloads carry exactly the C5 fields and nothing else`() {
        val e = app.inclusion.application.RoutingEvent(
            app.inclusion.application.TelemetryFeature.SNAP, app.inclusion.application.TelemetryRoute.ON_DEVICE,
            app.inclusion.application.TelemetryAvailability.AVAILABLE, 99_999_999, app.inclusion.application.TelemetryFallback.NONE,
        )
        val p = app.inclusion.infra.egress.routingPayload(e)
        assertEquals(setOf("platform", "feature", "route", "availability", "latencyMs", "fallback"), p.keys)
        assertEquals("android", p["platform"])
        assertEquals("snap", p["feature"])
        assertEquals(600_000L, p["latencyMs"], "bounded below the server's limit")
        assertEquals(mapOf("event" to "contact_tap"), app.inclusion.infra.egress.impactPayload(app.inclusion.application.ImpactEvent.CONTACT_TAP))
    }

    @Test
    fun `health data prints as redacted`() {
        val p = phi("HER2 1+ · Rosa · 94110")
        assertEquals("Phi(redacted)", p.toString())
        assertEquals("Phi(redacted)", "$p")
        assertEquals("HER2 1+ · Rosa · 94110", p.readOnDevice { it })
    }
}
