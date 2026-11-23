// Results Before the Call, infra side: the public test explainer's routing and ledger, and the
// portal re-pull with a refresh token kept as sealed session state (never the access token).
package app.inclusion.infra

import app.inclusion.application.DataClass
import app.inclusion.application.InferenceSource
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.ModelAvailability
import app.inclusion.domain.results.PublicTestPrompt
import app.inclusion.infra.egress.HttpResult
import app.inclusion.infra.egress.PORTAL_REDIRECT
import app.inclusion.infra.egress.ResultsPortal
import app.inclusion.infra.egress.SmartRequest
import app.inclusion.infra.egress.resultsSession
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.net.URI
import java.net.URLDecoder
import java.security.SecureRandom
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val ISS = "https://fhir.example-hospital.org/r4"
private const val TOKEN = "https://auth.example-hospital.org/token"
private val CONFIG = """{"authorization_endpoint":"https://auth.example-hospital.org/authorize","token_endpoint":"$TOKEN","code_challenge_methods_supported":["S256"],"capabilities":["launch-standalone"]}"""

private class FakeBackend(var source: InferenceSource = InferenceSource.IN_CLOUD, var fail: Boolean = false) : ExplainerBackend {
    val routes = ArrayList<Boolean>()
    override suspend fun explain(prompt: PublicTestPrompt, cloud: Boolean, timeoutMs: Long): Generated {
        routes += cloud
        if (fail) error("503 unavailable")
        return Generated("**CEA** is a protein that some cancers make, measured in the blood.", source)
    }
}

class ResultsInfraTest {
    private val prompt = PublicTestPrompt.of("cea", "en")!!

    @Test
    fun `the explainer prefers the cloud only when allowed, and records a public, patient-free request first`() = runTest {
        val ledger = RecordingLedger()
        val backend = FakeBackend()
        val ex = PublicExplainer(backend, ledger, { ModelAvailability.UNAVAILABLE }, { true })
        val out = ex.explain(prompt)!!
        assertEquals(InferenceSource.IN_CLOUD, out.source)
        assertEquals("CEA is a protein that some cancers make, measured in the blood.", out.text)
        assertEquals(listOf(true), backend.routes)
        val e = ledger.entries.single()
        assertEquals(LedgerPurpose.MODEL_PUBLIC_EXPLAINER, e.purpose)
        assertEquals(DataClass.PUBLIC, e.dataClass)
        assertTrue(!e.carriesPatientData && e.bytesOut > 0)
    }

    @Test
    fun `a demo never calls the cloud explainer, even when the build allows it`() = runTest {
        val ledger = RecordingLedger()
        val backend = FakeBackend()
        assertNull(PublicExplainer(backend, ledger, { ModelAvailability.UNAVAILABLE }, { true }).explain(prompt, allowCloud = false))
        assertTrue(backend.routes.isEmpty() && ledger.entries.isEmpty())
    }

    @Test
    fun `without the cloud it runs on the device, or not at all (glossary)`() = runTest {
        val ledger = RecordingLedger()
        val backend = FakeBackend(source = InferenceSource.ON_DEVICE)
        assertNull(PublicExplainer(backend, ledger, { ModelAvailability.UNAVAILABLE }, { false }).explain(prompt))
        assertTrue(backend.routes.isEmpty() && ledger.entries.isEmpty())
        val out = PublicExplainer(backend, ledger, { ModelAvailability.AVAILABLE }, { false }).explain(prompt)!!
        assertEquals(InferenceSource.ON_DEVICE, out.source)
        assertEquals(listOf(false), backend.routes)
        assertEquals("this device", ledger.entries.single().host)
        backend.fail = true
        assertNull(PublicExplainer(backend, ledger, { ModelAvailability.AVAILABLE }, { false }).explain(prompt))
    }

    private fun ok(body: String) = HttpResult(200, body.toByteArray())

    @Test
    fun `the results portal asks for offline_access, keeps the refresh token and re-pulls with it`() = runTest {
        val ledger = RecordingLedger()
        val requests = ArrayList<SmartRequest>()
        var refreshed = 0
        val routes = mapOf<String, (SmartRequest) -> HttpResult>(
            "$ISS/.well-known/smart-configuration" to { ok(CONFIG) },
            TOKEN to { r ->
                if (r.form!!.contains("grant_type=refresh_token")) { refreshed++; ok("""{"access_token":"fresh","token_type":"bearer","refresh_token":"r2"}""") }
                else ok("""{"access_token":"secret","token_type":"bearer","patient":"p1","refresh_token":"r1"}""")
            },
            "$ISS/Observation" to { ok("""{"resourceType":"Bundle","type":"searchset","entry":[{"resource":{"resourceType":"Observation","id":"o1"}}]}""") },
        )
        val portal = ResultsPortal(ledger, { r -> requests += r; (routes[r.url] ?: routes[r.url.substringBefore('?')])?.invoke(r) ?: HttpResult(404, ByteArray(0)) }, iss = ISS, random = SecureRandom())
        val url = portal.begin()
        val q = URI(url).rawQuery.split('&').associate { URLDecoder.decode(it.substringBefore('='), "UTF-8") to URLDecoder.decode(it.substringAfter('='), "UTF-8") }
        assertTrue("offline_access" in q.getValue("scope"))
        val first = portal.complete("$PORTAL_REDIRECT?code=c&state=${q.getValue("state")}")
        assertEquals("o1", Json.parseToJsonElement(first.resources).jsonArray.single().jsonObject["id"]!!.jsonPrimitive.content)
        assertEquals("r1", first.session["refresh"]!!.jsonPrimitive.content)
        assertTrue("secret" !in first.session.toString(), "the access token is never kept")
        val again = portal.pull(first.session)!!
        assertEquals(1, refreshed)
        assertEquals("r2", again.session["refresh"]!!.jsonPrimitive.content)
        assertTrue(requests.filter { it.url.startsWith("$ISS/Observation") }.last().headers["Authorization"] == "Bearer fresh")
        assertTrue(ledger.entries.all { it.purpose == LedgerPurpose.RECORDS_PORTAL && !it.carriesPatientData })
        // No refresh token, or another server: sign in again.
        assertNull(portal.pull(resultsSession(ISS, TOKEN, "p1", "")))
        assertNull(portal.pull(resultsSession("https://elsewhere.example/r4", TOKEN, "p1", "r2")))
    }
}
