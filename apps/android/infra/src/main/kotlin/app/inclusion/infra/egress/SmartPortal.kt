// Patient-portal connect (REC-03): a SMART on FHIR standalone patient launch with PKCE (S256), the
// Android twin of apps/web/src/infra/portal/smart.ts. The patient signs in on the portal's own page
// in the browser; the records then come straight from the provider to this device, read with the
// patient's own access token. The token and the PKCE verifier live in memory only, for one sign-in,
// and are never stored or logged. The only requests go to the portal, and each is written to the
// privacy ledger before it is sent. What comes back is the patient's own data: it is handed to the
// on-device mapper and goes nowhere else. The demo target is the public SMART Health IT sandbox.
package app.inclusion.infra.egress

import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.PortalError
import app.inclusion.application.PortalException
import app.inclusion.application.PortalPort
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** The public SMART Health IT sandbox (synthetic patients only), as on the web. */
const val SANDBOX_ISS = "https://launch.smarthealthit.org/v/r4/fhir"
const val SANDBOX_NAME = "SMART Health IT"
const val PORTAL_CLIENT_ID = "inclusion-android"

/** The app's own redirect (the intent filter on PortalRedirectActivity). */
const val PORTAL_REDIRECT = "app.inclusion://portal/callback"

/** Read-only patient scopes for a standalone launch (no EHR launch token), as on the web. */
const val PORTAL_SCOPE = "launch/patient patient/*.read openid fhirUser"

/** The resource types read after the Patient, as on the web. */
val PORTAL_TYPES = listOf(
    "Condition", "Observation", "MedicationRequest", "MedicationStatement",
    "Procedure", "AllergyIntolerance", "DiagnosticReport", "DocumentReference",
)

/** Pages read per type at most (the web's pageLimit), and the size cap per response. */
const val PORTAL_PAGE_LIMIT = 5
const val PORTAL_MAX_RESPONSE_BYTES = 8 * 1024 * 1024

/** A sign-in left open longer than this must start again. */
const val PORTAL_SIGN_IN_TTL_MS = 10 * 60_000L

// ---------- pure parts (unit-tested) ----------

object Pkce {
    private val b64 = Base64.getUrlEncoder().withoutPadding()

    /** 32 random bytes as base64url: a 43-character verifier (RFC 7636 §4.1). */
    fun verifier(random: SecureRandom): String = b64.encodeToString(ByteArray(32).also(random::nextBytes))

    /** S256: base64url(SHA-256(verifier)) (RFC 7636 §4.2). */
    fun challenge(verifier: String): String =
        b64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))

    /** An unguessable state value, checked when the portal sends the patient back. */
    fun state(random: SecureRandom): String = b64.encodeToString(ByteArray(16).also(random::nextBytes))
}

data class SmartEndpoints(val authorize: String, val token: String)

private val lenient = Json { ignoreUnknownKeys = true }

private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull

private fun isHttps(url: String): Boolean = runCatching { URI(url) }.getOrNull()?.let { it.scheme == "https" && !it.host.isNullOrEmpty() } == true

/** Reads `.well-known/smart-configuration`. The portal must offer PKCE with S256 (the web's pkceMode "required"). */
fun parseSmartConfiguration(body: String): SmartEndpoints {
    val o = runCatching { lenient.parseToJsonElement(body).jsonObject }.getOrNull() ?: throw PortalException(PortalError.FAILED)
    val authorize = o.str("authorization_endpoint")
    val token = o.str("token_endpoint")
    if (authorize == null || token == null || !isHttps(authorize) || !isHttps(token)) throw PortalException(PortalError.FAILED)
    val methods = runCatching { o["code_challenge_methods_supported"]?.jsonArray?.map { it.jsonPrimitive.content } }.getOrNull().orEmpty()
    if ("S256" !in methods) throw PortalException(PortalError.FAILED)
    return SmartEndpoints(authorize, token)
}

private fun enc(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")

private fun form(params: List<Pair<String, String>>) = params.joinToString("&") { (k, v) -> "${enc(k)}=${enc(v)}" }

/** The sign-in URL: authorization code with PKCE, `aud` naming the FHIR server (SMART App Launch). */
fun authorizeUrl(endpoints: SmartEndpoints, iss: String, state: String, challenge: String): String {
    val sep = if ('?' in endpoints.authorize) '&' else '?'
    return endpoints.authorize + sep + form(
        listOf(
            "response_type" to "code",
            "client_id" to PORTAL_CLIENT_ID,
            "redirect_uri" to PORTAL_REDIRECT,
            "scope" to PORTAL_SCOPE,
            "state" to state,
            "aud" to iss,
            "code_challenge" to challenge,
            "code_challenge_method" to "S256",
        ),
    )
}

/** The token request body (a public client: no secret, the verifier proves the sign-in). */
fun tokenForm(code: String, verifier: String): String = form(
    listOf(
        "grant_type" to "authorization_code",
        "code" to code,
        "redirect_uri" to PORTAL_REDIRECT,
        "client_id" to PORTAL_CLIENT_ID,
        "code_verifier" to verifier,
    ),
)

private fun query(raw: String?): Map<String, String> = raw.orEmpty().split('&').filter { it.isNotEmpty() }.associate { part ->
    val k = part.substringBefore('=')
    val v = if ('=' in part) part.substringAfter('=') else ""
    URLDecoder.decode(k, "UTF-8") to URLDecoder.decode(v, "UTF-8")
}

/**
 * Checks the portal's redirect and returns the authorization code. The state must match the one
 * this sign-in sent (compared in constant time), so a redirect from anywhere else is refused.
 */
/** The state a redirect to [PORTAL_REDIRECT] carries, or null when it is not such a redirect. */
fun redirectState(redirect: String): String? {
    val uri = runCatching { URI(redirect) }.getOrNull() ?: return null
    val base = "${uri.scheme}://${uri.rawAuthority.orEmpty()}${uri.rawPath.orEmpty()}"
    if (base != PORTAL_REDIRECT) return null
    return runCatching { query(uri.rawQuery) }.getOrNull()?.get("state")
}

private fun sameState(a: String?, b: String) = a != null && MessageDigest.isEqual(a.toByteArray(), b.toByteArray())

fun codeFromRedirect(redirect: String, expectedState: String): String {
    val uri = runCatching { URI(redirect) }.getOrNull() ?: throw PortalException(PortalError.FAILED)
    val base = "${uri.scheme}://${uri.rawAuthority.orEmpty()}${uri.rawPath.orEmpty()}"
    if (base != PORTAL_REDIRECT) throw PortalException(PortalError.FAILED)
    val q = runCatching { query(uri.rawQuery) }.getOrNull() ?: throw PortalException(PortalError.FAILED)
    val state = q["state"]
    val stateOk = state != null && MessageDigest.isEqual(state.toByteArray(), expectedState.toByteArray())
    q["error"]?.let { err ->
        // A refusal is only believed when it carries this sign-in's state.
        throw PortalException(if (stateOk && err == "access_denied") PortalError.DENIED else PortalError.FAILED)
    }
    if (!stateOk) throw PortalException(PortalError.FAILED)
    return q["code"]?.takeIf { it.isNotEmpty() } ?: throw PortalException(PortalError.FAILED)
}

data class TokenGrant(val accessToken: String, val patient: String) {
    override fun toString() = "TokenGrant(redacted)"
}

private val FHIR_ID = Regex("^[A-Za-z0-9\\-.]{1,64}$")

/** Reads the token response: a bearer token and the patient it is for (launch/patient). */
fun parseToken(body: String): TokenGrant {
    val o = runCatching { lenient.parseToJsonElement(body).jsonObject }.getOrNull() ?: throw PortalException(PortalError.FAILED)
    val token = o.str("access_token")?.takeIf { it.isNotEmpty() }
    val type = o.str("token_type")
    val patient = o.str("patient")
    if (token == null || !type.equals("bearer", ignoreCase = true) || patient == null || !FHIR_ID.matches(patient)) {
        throw PortalException(PortalError.FAILED)
    }
    return TokenGrant(token, patient)
}

/**
 * The token goes back only to the FHIR server itself: a `next` link elsewhere (another host,
 * another path, not HTTPS) is not followed.
 */
fun onServer(url: String, iss: String): Boolean {
    val u = runCatching { URI(url) }.getOrNull() ?: return false
    val base = runCatching { URI(iss) }.getOrNull() ?: return false
    return u.scheme == "https" && u.host == base.host && u.port == base.port && (u.rawPath ?: "").startsWith(base.rawPath ?: "") && u.rawUserInfo == null
}

/** A search page's resources (no OperationOutcome) and its `next` link. */
fun searchPage(body: String): Pair<List<JsonObject>, String?> {
    val o = runCatching { lenient.parseToJsonElement(body).jsonObject }.getOrNull() ?: return emptyList<JsonObject>() to null
    if (o.str("resourceType") != "Bundle") return emptyList<JsonObject>() to null
    val resources = runCatching { o["entry"]?.jsonArray }.getOrNull().orEmpty().mapNotNull { e ->
        (e as? JsonObject)?.get("resource") as? JsonObject
    }.filter { r -> r.str("resourceType").let { it != null && it != "OperationOutcome" } }
    val next = runCatching { o["link"]?.jsonArray }.getOrNull().orEmpty().mapNotNull { it as? JsonObject }
        .firstOrNull { it.str("relation") == "next" }?.str("url")
    return resources to next
}

// ---------- transport ----------

data class SmartRequest(val url: String, val headers: Map<String, String>, val form: String? = null) {
    override fun toString() = "SmartRequest(redacted)"
}

/** The raw HTTP exchange, separate so tests run without a network. Throws IOException when offline. */
fun interface SmartTransport {
    fun send(request: SmartRequest): HttpResult
}

object UrlConnectionSmartTransport : SmartTransport {
    override fun send(request: SmartRequest): HttpResult {
        val c = URL(request.url).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 60_000
        c.useCaches = false
        // A redirect could carry the token elsewhere: never followed.
        c.instanceFollowRedirects = false
        for ((k, v) in request.headers) c.setRequestProperty(k, v)
        return try {
            if (request.form != null) {
                c.requestMethod = "POST"
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                c.outputStream.use { it.write(request.form.toByteArray()) }
            }
            val code = c.responseCode
            HttpResult(code, if (code in 200..299) c.inputStream.use(::readCapped) else ByteArray(0))
        } finally {
            c.disconnect()
        }
    }

    private fun readCapped(input: java.io.InputStream): ByteArray {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(16 * 1024)
        while (true) {
            val n = input.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
            if (out.size() > PORTAL_MAX_RESPONSE_BYTES) throw IOException("response too large")
        }
        return out.toByteArray()
    }
}

// ---------- the adapter ----------

class SmartPortal(
    private val ledger: LedgerPort,
    private val transport: SmartTransport = UrlConnectionSmartTransport,
    private val iss: String = SANDBOX_ISS,
    override val name: String = SANDBOX_NAME,
    override val synthetic: Boolean = true,
    private val random: SecureRandom = SecureRandom(),
    private val now: () -> Long = System::currentTimeMillis,
) : PortalPort {
    private class Pending(val endpoints: SmartEndpoints, val verifier: String, val state: String, val startedAt: Long)

    /** The one sign-in in progress, in memory only. */
    @Volatile private var pending: Pending? = null

    private fun hostOf(url: String) = runCatching { URI(url).host }.getOrNull() ?: "portal"

    private suspend fun send(purposeHost: String, request: SmartRequest, dataClass: DataClass): HttpResult {
        // Ledger first: a request that fails still shows. Nothing of the patient's goes out.
        ledger.record(NewLedgerEntry(purposeHost, LedgerPurpose.RECORDS_PORTAL, request.form?.toByteArray()?.size?.toLong() ?: 0, 0, dataClass, false))
        return try {
            withContext(Dispatchers.IO) { transport.send(request) }
        } catch (_: IOException) {
            throw PortalException(PortalError.OFFLINE)
        }
    }

    override suspend fun begin(): String {
        pending = null
        val res = send(hostOf(iss), SmartRequest("$iss/.well-known/smart-configuration", mapOf("Accept" to "application/json")), DataClass.PUBLIC)
        if (res.status !in 200..299) throw PortalException(PortalError.FAILED)
        val endpoints = parseSmartConfiguration(String(res.body))
        val verifier = Pkce.verifier(random)
        val state = Pkce.state(random)
        pending = Pending(endpoints, verifier, state, now())
        // The sign-in page opens in the browser: recorded before it leaves.
        ledger.record(NewLedgerEntry(hostOf(endpoints.authorize), LedgerPurpose.RECORDS_PORTAL, 0, 0, DataClass.NONE, false))
        return authorizeUrl(endpoints, iss, state, Pkce.challenge(verifier))
    }

    override suspend fun complete(redirect: String): String {
        // One use: a redirect replayed later finds nothing to finish. A redirect that doesn't carry
        // this sign-in's state (any app can open the address) leaves the sign-in pending.
        val p = synchronized(this) {
            val p = pending ?: throw PortalException(PortalError.EXPIRED)
            if (!sameState(redirectState(redirect), p.state)) throw PortalException(PortalError.FAILED)
            pending = null
            p
        }
        if (now() - p.startedAt > PORTAL_SIGN_IN_TTL_MS) throw PortalException(PortalError.EXPIRED)
        val code = codeFromRedirect(redirect, p.state)

        val tokenRes = send(hostOf(p.endpoints.token), SmartRequest(p.endpoints.token, mapOf("Accept" to "application/json"), tokenForm(code, p.verifier)), DataClass.NONE)
        if (tokenRes.status !in 200..299) throw PortalException(PortalError.FAILED)
        val grant = parseToken(String(tokenRes.body))
        val headers = mapOf("Accept" to "application/fhir+json", "Authorization" to "Bearer ${grant.accessToken}")
        val host = hostOf(iss)

        val resources = ArrayList<JsonObject>()
        val patient = send(host, SmartRequest("$iss/Patient/${grant.patient}", headers), DataClass.NONE)
        if (patient.status !in 200..299) throw PortalException(PortalError.FAILED)
        val patientJson = runCatching { lenient.parseToJsonElement(String(patient.body)).jsonObject }.getOrNull()
        if (patientJson?.str("resourceType") != "Patient") throw PortalException(PortalError.FAILED)
        resources += patientJson

        for (type in PORTAL_TYPES) {
            var url: String? = "$iss/$type?patient=${grant.patient}&_count=100"
            var pages = 0
            while (url != null && pages < PORTAL_PAGE_LIMIT) {
                // A server may not support every type; the others still count.
                val page = try { send(host, SmartRequest(url, headers), DataClass.NONE) } catch (_: PortalException) { break }
                if (page.status !in 200..299) break
                val (found, next) = searchPage(String(page.body))
                resources += found
                pages++
                url = next?.takeIf { onServer(it, iss) }
            }
        }
        return JsonArray(resources).toString()
    }

    override fun isOwnRedirect(redirect: String): Boolean =
        pending?.let { sameState(redirectState(redirect), it.state) } ?: false

    override fun cancel() { pending = null }
}
