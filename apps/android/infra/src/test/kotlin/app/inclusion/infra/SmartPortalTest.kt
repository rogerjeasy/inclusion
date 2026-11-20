package app.inclusion.infra

import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.PortalError
import app.inclusion.application.PortalException
import app.inclusion.infra.egress.HttpResult
import app.inclusion.infra.egress.PORTAL_CLIENT_ID
import app.inclusion.infra.egress.PORTAL_PAGE_LIMIT
import app.inclusion.infra.egress.PORTAL_REDIRECT
import app.inclusion.infra.egress.PORTAL_SIGN_IN_TTL_MS
import app.inclusion.infra.egress.PORTAL_TYPES
import app.inclusion.infra.egress.Pkce
import app.inclusion.infra.egress.SANDBOX_ISS
import app.inclusion.infra.egress.SmartEndpoints
import app.inclusion.infra.egress.SmartPortal
import app.inclusion.infra.egress.SmartRequest
import app.inclusion.infra.egress.authorizeUrl
import app.inclusion.infra.egress.codeFromRedirect
import app.inclusion.infra.egress.onServer
import app.inclusion.infra.egress.parseSmartConfiguration
import app.inclusion.infra.egress.parseToken
import app.inclusion.infra.egress.searchPage
import app.inclusion.infra.egress.tokenForm
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.net.URI
import java.net.URLDecoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

private const val ISS = "https://fhir.example-hospital.org/r4"
private const val AUTH = "https://auth.example-hospital.org/authorize"
private const val TOKEN = "https://auth.example-hospital.org/token"

private val CONFIG = """{"authorization_endpoint":"$AUTH","token_endpoint":"$TOKEN","code_challenge_methods_supported":["S256"],"capabilities":["launch-standalone"]}"""

private fun params(url: String): Map<String, String> = URI(url).rawQuery.split('&').associate {
    URLDecoder.decode(it.substringBefore('='), "UTF-8") to URLDecoder.decode(it.substringAfter('='), "UTF-8")
}

private fun bundle(vararg resources: String, next: String? = null) =
    """{"resourceType":"Bundle","type":"searchset","entry":[${resources.joinToString(",") { """{"resource":$it}""" }}]${if (next != null) ""","link":[{"relation":"self","url":"$ISS/x"},{"relation":"next","url":"$next"}]""" else ""}}"""

/** A fake portal: answers by URL, records every request in order. */
private class FakePortalServer(
    val routes: MutableMap<String, (SmartRequest) -> HttpResult> = mutableMapOf(),
) {
    val requests = ArrayList<SmartRequest>()
    fun send(r: SmartRequest): HttpResult {
        requests += r
        val key = r.url.substringBefore('?')
        val route = routes[r.url] ?: routes[key] ?: return HttpResult(404, ByteArray(0))
        return route(r)
    }
}

private fun ok(body: String) = HttpResult(200, body.toByteArray())

class SmartPortalTest {
    private val random = SecureRandom()

    // ---------- PKCE ----------

    @Test
    fun `the PKCE verifier is 43 base64url characters and differs every time`() {
        val a = Pkce.verifier(random)
        val b = Pkce.verifier(random)
        assertEquals(43, a.length)
        assertTrue(Regex("^[A-Za-z0-9_-]{43}$").matches(a))
        assertNotEquals(a, b)
        assertNotEquals(Pkce.state(random), Pkce.state(random))
    }

    @Test
    fun `the S256 challenge matches RFC 7636's example`() {
        // RFC 7636, Appendix B.
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", Pkce.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
        val v = Pkce.verifier(random)
        val expected = Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(v.toByteArray()))
        assertEquals(expected, Pkce.challenge(v))
    }

    // ---------- discovery and URLs ----------

    @Test
    fun `discovery needs HTTPS endpoints and S256`() {
        assertEquals(SmartEndpoints(AUTH, TOKEN), parseSmartConfiguration(CONFIG))
        for (bad in listOf(
            "not json",
            """{"token_endpoint":"$TOKEN","code_challenge_methods_supported":["S256"]}""",
            """{"authorization_endpoint":"http://auth.example/a","token_endpoint":"$TOKEN","code_challenge_methods_supported":["S256"]}""",
            """{"authorization_endpoint":"$AUTH","token_endpoint":"$TOKEN","code_challenge_methods_supported":["plain"]}""",
            """{"authorization_endpoint":"$AUTH","token_endpoint":"$TOKEN"}""",
        )) {
            assertEquals(PortalError.FAILED, assertFailsWith<PortalException>(bad) { parseSmartConfiguration(bad) }.error)
        }
    }

    @Test
    fun `the sign-in URL is a standalone PKCE launch with read-only patient scopes`() {
        val url = authorizeUrl(SmartEndpoints(AUTH, TOKEN), ISS, "st", "ch")
        assertTrue(url.startsWith("$AUTH?"))
        val p = params(url)
        assertEquals(
            mapOf(
                "response_type" to "code", "client_id" to PORTAL_CLIENT_ID, "redirect_uri" to PORTAL_REDIRECT,
                "scope" to "launch/patient patient/*.read openid fhirUser", "state" to "st", "aud" to ISS,
                "code_challenge" to "ch", "code_challenge_method" to "S256",
            ),
            p,
        )
        assertFalse(url.contains("launch="), "standalone: no EHR launch token")
        assertFalse(url.contains('+'), "spaces are %20")
        // An endpoint that already has a query keeps it.
        assertTrue(authorizeUrl(SmartEndpoints("$AUTH?tenant=1", TOKEN), ISS, "s", "c").startsWith("$AUTH?tenant=1&response_type=code"))
    }

    @Test
    fun `the token form carries the code and verifier, never a secret`() {
        val f = tokenForm("c/1", "v")
        assertEquals("grant_type=authorization_code&code=c%2F1&redirect_uri=app.inclusion%3A%2F%2Fportal%2Fcallback&client_id=$PORTAL_CLIENT_ID&code_verifier=v", f)
        assertFalse(f.contains("secret"))
    }

    // ---------- the redirect ----------

    @Test
    fun `a redirect with this sign-in's state gives its code`() {
        assertEquals("abc", codeFromRedirect("$PORTAL_REDIRECT?code=abc&state=s1", "s1"))
        assertEquals("a b", codeFromRedirect("$PORTAL_REDIRECT?state=s1&code=a%20b", "s1"))
    }

    @Test
    fun `a wrong, missing or foreign redirect is refused`() {
        for (bad in listOf(
            "$PORTAL_REDIRECT?code=abc&state=other",
            "$PORTAL_REDIRECT?code=abc",
            "$PORTAL_REDIRECT?state=s1",
            "https://evil.example/portal/callback?code=abc&state=s1",
            "app.inclusion://elsewhere/callback?code=abc&state=s1",
            "::not a uri::",
        )) {
            assertEquals(PortalError.FAILED, assertFailsWith<PortalException>(bad) { codeFromRedirect(bad, "s1") }.error, bad)
        }
    }

    @Test
    fun `a refusal is DENIED only with the right state`() {
        assertEquals(PortalError.DENIED, assertFailsWith<PortalException> { codeFromRedirect("$PORTAL_REDIRECT?error=access_denied&state=s1", "s1") }.error)
        assertEquals(PortalError.FAILED, assertFailsWith<PortalException> { codeFromRedirect("$PORTAL_REDIRECT?error=access_denied&state=x", "s1") }.error)
        assertEquals(PortalError.FAILED, assertFailsWith<PortalException> { codeFromRedirect("$PORTAL_REDIRECT?error=server_error&state=s1", "s1") }.error)
    }

    // ---------- responses ----------

    @Test
    fun `the token response needs a bearer token and a patient`() {
        val g = parseToken("""{"access_token":"tok","token_type":"Bearer","patient":"p-1","scope":"x","expires_in":3600}""")
        assertEquals("tok", g.accessToken)
        assertEquals("p-1", g.patient)
        assertEquals("TokenGrant(redacted)", g.toString(), "the token never prints")
        for (bad in listOf(
            """{"token_type":"Bearer","patient":"p"}""",
            """{"access_token":"t","token_type":"mac","patient":"p"}""",
            """{"access_token":"t","token_type":"Bearer"}""",
            """{"access_token":"t","token_type":"Bearer","patient":"../Observation"}""",
            "[]",
        )) assertFailsWith<PortalException>(bad) { parseToken(bad) }
    }

    @Test
    fun `search pages give resources without OperationOutcome, and the next link`() {
        val (res, next) = searchPage(bundle("""{"resourceType":"Condition","id":"c1"}""", """{"resourceType":"OperationOutcome"}""", """{"id":"no-type"}""", next = "$ISS?page=2"))
        assertEquals(listOf("Condition"), res.map { it["resourceType"]!!.jsonPrimitive.content })
        assertEquals("$ISS?page=2", next)
        for (empty in listOf("""{"resourceType":"OperationOutcome"}""", "garbage")) {
            val (r, n) = searchPage(empty)
            assertTrue(r.isEmpty() && n == null, empty)
        }
    }

    @Test
    fun `the token only ever goes back to the FHIR server`() {
        assertTrue(onServer("$ISS?_getpages=1", ISS))
        assertTrue(onServer("$ISS/Condition?page=2", ISS))
        assertFalse(onServer("https://evil.example/r4?x", ISS))
        assertFalse(onServer("http://fhir.example-hospital.org/r4?x", ISS))
        assertFalse(onServer("https://fhir.example-hospital.org/other?x", ISS))
        assertFalse(onServer("https://fhir.example-hospital.org:8443/r4?x", ISS))
        assertFalse(onServer("https://user@fhir.example-hospital.org/r4?x", ISS))
    }

    // ---------- the whole flow, with a fake portal ----------

    private fun server(tokenStatus: Int = 200): FakePortalServer = FakePortalServer().apply {
        routes["$ISS/.well-known/smart-configuration"] = { ok(CONFIG) }
        routes[TOKEN] = { if (tokenStatus == 200) ok("""{"access_token":"secret-token","token_type":"bearer","patient":"p1"}""") else HttpResult(tokenStatus, ByteArray(0)) }
        routes["$ISS/Patient/p1"] = { ok("""{"resourceType":"Patient","id":"p1","birthDate":"1970-01-01"}""") }
        routes["$ISS/Condition"] = { ok(bundle("""{"resourceType":"Condition","id":"c1","code":{"text":"Breast cancer"}}""")) }
        routes["$ISS/Observation"] = { ok(bundle("""{"resourceType":"Observation","id":"o1"}""", next = "$ISS?_getpages=obs&page=2")) }
        routes["$ISS?_getpages=obs&page=2"] = { ok(bundle("""{"resourceType":"Observation","id":"o2"}""")) }
        // MedicationStatement is not supported here; the others still count.
        routes["$ISS/MedicationStatement"] = { HttpResult(400, ByteArray(0)) }
    }

    private suspend fun signIn(portal: SmartPortal): Pair<String, String> {
        val url = portal.begin()
        val p = params(url)
        return url to p.getValue("state")
    }

    @Test
    fun `a sign-in reads the patient's records, with every request in the ledger first`() = runTest {
        val ledger = RecordingLedger()
        val fake = server()
        val portal = SmartPortal(ledger, { r ->
            // The ledger already holds this request when it is sent.
            assertEquals(fake.requests.size + 1 + (if (fake.requests.isEmpty()) 0 else 1), ledger.entries.size)
            fake.send(r)
        }, iss = ISS, random = random)
        val (url, state) = signIn(portal)
        val p = params(url)
        assertEquals(Pkce.challenge("x").length, p.getValue("code_challenge").length)
        assertEquals(2, ledger.entries.size, "discovery, then the sign-in page")

        val text = portal.complete("$PORTAL_REDIRECT?code=the-code&state=$state")
        val resources = Json.parseToJsonElement(text).jsonArray.map { it.jsonObject }
        assertEquals(listOf("Patient", "Condition", "Observation", "Observation"), resources.map { it["resourceType"]!!.jsonPrimitive.content })

        // The token request proves the sign-in with the verifier behind the challenge.
        val tokenReq = fake.requests.single { it.url == TOKEN }
        val form = tokenReq.form!!.split('&').associate { URLDecoder.decode(it.substringBefore('='), "UTF-8") to URLDecoder.decode(it.substringAfter('='), "UTF-8") }
        assertEquals("the-code", form["code"])
        assertEquals(p["code_challenge"], Pkce.challenge(form.getValue("code_verifier")))
        assertEquals(null, tokenReq.headers["Authorization"], "no token before there is one")

        // FHIR reads carry the bearer token, to the FHIR server only.
        val reads = fake.requests.filter { it.url.startsWith(ISS) && !it.url.contains(".well-known") }
        assertTrue(reads.all { it.headers["Authorization"] == "Bearer secret-token" && onServer(it.url, ISS) })
        assertEquals("$ISS/Patient/p1", reads.first().url)
        assertEquals(1 + PORTAL_TYPES.size + 1, reads.size, "the patient, each type, and one next page")
        assertTrue(fake.requests.single { it.url.startsWith("$ISS/Condition") }.url.endsWith("?patient=p1&_count=100"))

        // Every request is in the ledger: none carries patient data, and nothing is Deidentified.
        assertEquals(fake.requests.size + 1, ledger.entries.size, "every request, plus the sign-in page")
        assertTrue(ledger.entries.all { it.purpose == LedgerPurpose.RECORDS_PORTAL && !it.carriesPatientData })
        assertEquals(DataClass.PUBLIC, ledger.entries.first().dataClass)
        assertTrue(ledger.entries.drop(1).all { it.dataClass == DataClass.NONE })
        assertEquals("auth.example-hospital.org", ledger.entries[1].host)
        assertTrue(ledger.entries.none { it.host.contains("token") || it.toString().contains("secret-token") })

        // One use: the same redirect again finds nothing to finish.
        assertEquals(PortalError.EXPIRED, assertFailsWith<PortalException> { portal.complete("$PORTAL_REDIRECT?code=the-code&state=$state") }.error)
    }

    @Test
    fun `a next link off the server is not followed, and paging stops at the limit`() = runTest {
        val fake = server().apply {
            routes["$ISS/Condition"] = { ok(bundle("""{"resourceType":"Condition","id":"c1"}""", next = "https://evil.example/steal")) }
            var n = 0
            routes["$ISS/Observation"] = { ok(bundle("""{"resourceType":"Observation","id":"o${n++}"}""", next = "$ISS/Observation?page=$n")) }
        }
        val portal = SmartPortal(RecordingLedger(), fake::send, iss = ISS, random = random)
        val (_, state) = signIn(portal)
        val resources = Json.parseToJsonElement(portal.complete("$PORTAL_REDIRECT?code=c&state=$state")).jsonArray
        assertTrue(fake.requests.none { it.url.contains("evil") })
        assertEquals(PORTAL_PAGE_LIMIT, fake.requests.count { it.url.startsWith("$ISS/Observation") })
        assertEquals(1 + 1 + PORTAL_PAGE_LIMIT, resources.size)
    }

    @Test
    fun `a wrong state never reaches the token endpoint`() = runTest {
        val fake = server()
        val portal = SmartPortal(RecordingLedger(), fake::send, iss = ISS, random = random)
        signIn(portal)
        assertEquals(PortalError.FAILED, assertFailsWith<PortalException> { portal.complete("$PORTAL_REDIRECT?code=c&state=forged") }.error)
        assertTrue(fake.requests.none { it.url == TOKEN })
    }

    @Test
    fun `a forged redirect leaves the sign-in pending, so the real one still finishes`() = runTest {
        val portal = SmartPortal(RecordingLedger(), server()::send, iss = ISS, random = random)
        val (_, state) = signIn(portal)
        assertFalse(portal.isOwnRedirect("$PORTAL_REDIRECT?code=c&state=forged"))
        assertFalse(portal.isOwnRedirect("https://evil.example/cb?code=c&state=$state"))
        assertTrue(portal.isOwnRedirect("$PORTAL_REDIRECT?code=the-code&state=$state"))
        assertEquals(PortalError.FAILED, assertFailsWith<PortalException> { portal.complete("$PORTAL_REDIRECT?code=c&state=forged") }.error)
        val resources = Json.parseToJsonElement(portal.complete("$PORTAL_REDIRECT?code=the-code&state=$state")).jsonArray
        assertTrue(resources.isNotEmpty())
        assertFalse(portal.isOwnRedirect("$PORTAL_REDIRECT?code=the-code&state=$state"), "one use")
    }

    @Test
    fun `no sign-in, a cancelled one or an old one has expired`() = runTest {
        val fake = server()
        var clock = 0L
        val portal = SmartPortal(RecordingLedger(), fake::send, iss = ISS, random = random, now = { clock })
        assertEquals(PortalError.EXPIRED, assertFailsWith<PortalException> { portal.complete("$PORTAL_REDIRECT?code=c&state=s") }.error)

        val (_, s1) = signIn(portal)
        portal.cancel()
        assertEquals(PortalError.EXPIRED, assertFailsWith<PortalException> { portal.complete("$PORTAL_REDIRECT?code=c&state=$s1") }.error)

        val (_, s2) = signIn(portal)
        clock += PORTAL_SIGN_IN_TTL_MS + 1
        assertEquals(PortalError.EXPIRED, assertFailsWith<PortalException> { portal.complete("$PORTAL_REDIRECT?code=c&state=$s2") }.error)
        assertTrue(fake.requests.none { it.url == TOKEN })
    }

    @Test
    fun `offline, a failed discovery or a refused code have plain errors`() = runTest {
        val offline = SmartPortal(RecordingLedger(), { throw IOException("down") }, iss = ISS, random = random)
        assertEquals(PortalError.OFFLINE, assertFailsWith<PortalException> { offline.begin() }.error)

        val noConfig = SmartPortal(RecordingLedger(), { HttpResult(500, ByteArray(0)) }, iss = ISS, random = random)
        assertEquals(PortalError.FAILED, assertFailsWith<PortalException> { noConfig.begin() }.error)

        val refused = SmartPortal(RecordingLedger(), server(tokenStatus = 400)::send, iss = ISS, random = random)
        val (_, state) = signIn(refused)
        assertEquals(PortalError.FAILED, assertFailsWith<PortalException> { refused.complete("$PORTAL_REDIRECT?code=c&state=$state") }.error)
    }

    @Test
    fun `a denied sign-in is DENIED and reads nothing`() = runTest {
        val fake = server()
        val portal = SmartPortal(RecordingLedger(), fake::send, iss = ISS, random = random)
        val (_, state) = signIn(portal)
        assertEquals(PortalError.DENIED, assertFailsWith<PortalException> { portal.complete("$PORTAL_REDIRECT?error=access_denied&state=$state") }.error)
        assertEquals(1, fake.requests.size, "only the discovery")
    }

    @Test
    fun `the default target is the public sandbox with synthetic patients`() {
        val portal = SmartPortal(RecordingLedger())
        assertTrue(portal.synthetic)
        assertEquals("SMART Health IT", portal.name)
        assertEquals("https://launch.smarthealthit.org/v/r4/fhir", SANDBOX_ISS)
        assertEquals("app.inclusion://portal/callback", PORTAL_REDIRECT)
    }
}
