// Public downloads over HTTPS: the trial manifest, the bundle and the demo pack. Requests carry no
// body and no identifier; the path is one of a fixed few, identical for every user in scope
// (PRV-06), so the download reveals nothing about anyone.
package app.inclusion.infra.egress

import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

/** A path the app may request: only the public bundle files. */
@JvmInline
value class PublicPath private constructor(val value: String) {
    companion object {
        private val ALLOWED = Regex("""^/bundles/oncology-us(\.json|-v[1-9][0-9]{0,6}\.bundle|-v[1-9][0-9]{0,6}\.demo\.json)$""")

        fun of(path: String): PublicPath {
            require(ALLOWED.matches(path)) { "not a public bundle path" }
            return PublicPath(path)
        }
    }
}

data class HttpResult(val status: Int, val body: ByteArray)

/** The raw GET, separate so tests can check the ledger-first order without a network. */
fun interface HttpTransport {
    fun get(url: String): HttpResult
}

object UrlConnectionTransport : HttpTransport {
    override fun get(url: String): HttpResult {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 60_000
        c.useCaches = false
        c.instanceFollowRedirects = false
        return try {
            val code = c.responseCode
            HttpResult(code, if (code in 200..299) c.inputStream.use { it.readBytes() } else ByteArray(0))
        } finally {
            c.disconnect()
        }
    }
}

class PublicHttp(private val ledger: LedgerPort, private val baseUrl: String, private val transport: HttpTransport) {
    private val host = baseUrl.removePrefix("https://").removePrefix("http://").substringBefore('/')

    /** Records the request (Public, no patient data), then sends it. */
    suspend fun get(path: PublicPath, purpose: LedgerPurpose): HttpResult {
        ledger.record(NewLedgerEntry(host, purpose, 0, 0, DataClass.PUBLIC, false))
        return withContext(Dispatchers.IO) { transport.get(baseUrl + path.value) }
    }
}
