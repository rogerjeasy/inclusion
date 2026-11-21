// Results Before the Call (RBC-02): re-pulling the patient portal for new results. The same SMART on
// FHIR standalone launch with PKCE as SmartPortal, plus `offline_access`, so the portal can give a
// refresh token. The refresh token (and the token endpoint, the FHIR base and the patient id) is
// handed to the application, which keeps it sealed in the vault; access tokens live in memory for
// one read only. Every request goes through this egress module and is on the ledger first. When the
// portal gave no refresh token (or it no longer works) the pull returns null: sign in again.
package app.inclusion.infra.egress

import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.PortalError
import app.inclusion.application.PortalException
import app.inclusion.application.PortalPull
import app.inclusion.application.ResultsPortalPort
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom

/** The results inbox's scopes: read-only, plus a refresh token for later re-pulls. */
const val RESULTS_PORTAL_SCOPE = "$PORTAL_SCOPE offline_access"

/** Only what can hold a new result. */
val RESULTS_TYPES = listOf("Observation", "DiagnosticReport", "DocumentReference")

private val json = Json { ignoreUnknownKeys = true; isLenient = true }
private fun enc(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")
private fun form(params: List<Pair<String, String>>) = params.joinToString("&") { (k, v) -> "${enc(k)}=${enc(v)}" }
private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content

/** The sign-in URL with `offline_access` (otherwise exactly SmartPortal's). */
fun resultsAuthorizeUrl(endpoints: SmartEndpoints, iss: String, state: String, challenge: String): String {
    val sep = if ('?' in endpoints.authorize) '&' else '?'
    return endpoints.authorize + sep + form(
        listOf(
            "response_type" to "code", "client_id" to PORTAL_CLIENT_ID, "redirect_uri" to PORTAL_REDIRECT,
            "scope" to RESULTS_PORTAL_SCOPE, "state" to state, "aud" to iss,
            "code_challenge" to challenge, "code_challenge_method" to "S256",
        ),
    )
}

fun refreshForm(refreshToken: String): String =
    form(listOf("grant_type" to "refresh_token", "refresh_token" to refreshToken, "client_id" to PORTAL_CLIENT_ID))

/** The token state kept (sealed) in the vault: never the access token. */
fun resultsSession(iss: String, tokenEndpoint: String, patient: String, refreshToken: String): JsonObject = buildJsonObject {
    put("iss", iss); put("token", tokenEndpoint); put("patient", patient); put("refresh", refreshToken)
}

class ResultsPortal(
    private val ledger: LedgerPort,
    private val transport: SmartTransport = UrlConnectionSmartTransport,
    private val iss: String = SANDBOX_ISS,
    override val name: String = SANDBOX_NAME,
    override val synthetic: Boolean = true,
    private val random: SecureRandom = SecureRandom(),
    private val now: () -> Long = System::currentTimeMillis,
) : ResultsPortalPort {
    private class Pending(val endpoints: SmartEndpoints, val verifier: String, val state: String, val startedAt: Long)

    @Volatile private var pending: Pending? = null

    private fun hostOf(url: String) = runCatching { URI(url).host }.getOrNull() ?: "portal"

    private suspend fun send(request: SmartRequest, dataClass: DataClass = DataClass.NONE): HttpResult {
        // Ledger first: a request that fails still shows. Nothing of the patient's goes out.
        ledger.record(NewLedgerEntry(hostOf(request.url), LedgerPurpose.RECORDS_PORTAL, request.form?.toByteArray()?.size?.toLong() ?: 0, 0, dataClass, false))
        return try {
            withContext(Dispatchers.IO) { transport.send(request) }
        } catch (_: IOException) {
            throw PortalException(PortalError.OFFLINE)
        }
    }

    override suspend fun begin(): String {
        pending = null
        val res = send(SmartRequest("$iss/.well-known/smart-configuration", mapOf("Accept" to "application/json")), DataClass.PUBLIC)
        if (res.status !in 200..299) throw PortalException(PortalError.FAILED)
        val endpoints = parseSmartConfiguration(String(res.body))
        val verifier = Pkce.verifier(random)
        val state = Pkce.state(random)
        pending = Pending(endpoints, verifier, state, now())
        ledger.record(NewLedgerEntry(hostOf(endpoints.authorize), LedgerPurpose.RECORDS_PORTAL, 0, 0, DataClass.NONE, false))
        return resultsAuthorizeUrl(endpoints, iss, state, Pkce.challenge(verifier))
    }

    private suspend fun read(accessToken: String, patient: String): String {
        val headers = mapOf("Accept" to "application/fhir+json", "Authorization" to "Bearer $accessToken")
        val resources = ArrayList<JsonObject>()
        for (type in RESULTS_TYPES) {
            var url: String? = "$iss/$type?patient=$patient&_count=100"
            var pages = 0
            while (url != null && pages < PORTAL_PAGE_LIMIT) {
                val page = try { send(SmartRequest(url, headers)) } catch (_: PortalException) { break }
                if (page.status !in 200..299) break
                val (found, next) = searchPage(String(page.body))
                resources += found
                pages++
                url = next?.takeIf { onServer(it, iss) }
            }
        }
        return JsonArray(resources).toString()
    }

    override suspend fun complete(redirect: String): PortalPull {
        val p = synchronized(this) {
            val p = pending ?: throw PortalException(PortalError.EXPIRED)
            if (!MessageDigest.isEqual((redirectState(redirect) ?: "").toByteArray(), p.state.toByteArray())) throw PortalException(PortalError.FAILED)
            pending = null
            p
        }
        if (now() - p.startedAt > PORTAL_SIGN_IN_TTL_MS) throw PortalException(PortalError.EXPIRED)
        val code = codeFromRedirect(redirect, p.state)
        val tokenRes = send(SmartRequest(p.endpoints.token, mapOf("Accept" to "application/json"), tokenForm(code, p.verifier)))
        if (tokenRes.status !in 200..299) throw PortalException(PortalError.FAILED)
        val body = String(tokenRes.body)
        val grant = parseToken(body)
        val refresh = runCatching { json.parseToJsonElement(body).jsonObject.str("refresh_token") }.getOrNull()
        val session = resultsSession(iss, p.endpoints.token, grant.patient, refresh ?: "")
        return PortalPull(read(grant.accessToken, grant.patient), session)
    }

    override suspend fun pull(session: JsonObject): PortalPull? {
        val refresh = session.str("refresh")?.takeIf { it.isNotEmpty() } ?: return null
        val token = session.str("token") ?: return null
        val patient = session.str("patient") ?: return null
        if (session.str("iss") != iss || !token.startsWith("https://")) return null
        val res = try { send(SmartRequest(token, mapOf("Accept" to "application/json"), refreshForm(refresh))) } catch (_: PortalException) { return null }
        if (res.status !in 200..299) return null
        val o = runCatching { json.parseToJsonElement(String(res.body)).jsonObject }.getOrNull() ?: return null
        val access = o.str("access_token")?.takeIf { it.isNotEmpty() } ?: return null
        // A portal may rotate the refresh token: keep the newest one.
        val next = resultsSession(iss, token, patient, o.str("refresh_token") ?: refresh)
        return PortalPull(read(access, patient), next)
    }

    override fun isOwnRedirect(redirect: String): Boolean =
        pending?.let { MessageDigest.isEqual((redirectState(redirect) ?: "").toByteArray(), it.state.toByteArray()) } ?: false

    override fun cancel() { pending = null }
}
