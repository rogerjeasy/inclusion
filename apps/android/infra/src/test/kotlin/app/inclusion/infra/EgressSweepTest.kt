package app.inclusion.infra

import app.inclusion.application.Phi
import app.inclusion.infra.egress.AiLogicGateway
import app.inclusion.infra.egress.BundleCache
import app.inclusion.infra.egress.Callables
import app.inclusion.infra.egress.CloudStore
import app.inclusion.infra.egress.Egress
import app.inclusion.infra.egress.PublicHttp
import app.inclusion.infra.egress.RemoteValues
import app.inclusion.infra.egress.SmartPortal
import app.inclusion.infra.egress.Topics
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * PRV-05: one egress module. Sweeps every Kotlin source of the Android app and fails if a network
 * API or a network-capable SDK is used outside infra/egress. Two documented exceptions: the auth
 * adapter (identity, no health data, AGENTS.md §2.8) and infra/device, which may only build
 * ONLY_ON_DEVICE models.
 */
class EgressSweepTest {
    private val root: File by lazy {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            if (File(dir, "settings.gradle.kts").isFile && File(dir, "infra").isDirectory) return@lazy dir
            dir = dir.parentFile
        }
        error("apps/android not found")
    }

    private val sources: List<File> by lazy {
        listOf("domain", "records", "application", "infra", "app").flatMap { m ->
            File(root, "$m/src").listFiles().orEmpty().filter { !it.name.contains("test", ignoreCase = true) }
                .flatMap { set -> set.walkTopDown().filter { it.isFile && it.extension == "kt" }.toList() }
        }
    }

    private fun rel(f: File) = f.relativeTo(root).invariantSeparatorsPath

    private val egressDir = "infra/src/main/kotlin/app/inclusion/infra/egress/"
    private val deviceDir = "infra/src/main/kotlin/app/inclusion/infra/device/"
    private val authFile = "infra/src/main/kotlin/app/inclusion/infra/Auth.kt"

    /** Network APIs and network-capable SDKs: allowed only in the egress module. */
    private val network = listOf(
        Regex("""\bimport\s+java\.net\."""),
        Regex("""\bimport\s+javax\.net\."""),
        Regex("""\bjava\.net\.(URL|HttpURLConnection|Socket|URI|InetAddress)\b"""),
        Regex("""\bHttps?URLConnection\b"""),
        Regex("""\.openConnection\("""),
        Regex("""\.openStream\("""),
        Regex("""\bokhttp3\b"""),
        Regex("""\bio\.ktor\b"""),
        Regex("""\bretrofit2\b"""),
        Regex("""\bcom\.android\.volley\b"""),
        Regex("""\bandroid\.net\.http\b"""),
        Regex("""\bWebSocket\b"""),
        Regex("""\bcom\.google\.firebase\.(firestore|functions|messaging|remoteconfig|storage|database|installations)\b"""),
    )

    /** AI Logic: the egress module (judge) and infra/device (device-only) only. */
    private val aiLogic = Regex("""\bcom\.google\.firebase\.ai\b""")

    /** Firebase Auth: the auth adapter only (AGENTS.md §2.8). */
    private val auth = Regex("""\bcom\.google\.firebase\.auth\b""")

    @Test
    fun `network APIs are used only in the egress module`() {
        assertTrue(sources.size > 40, "the sweep found only ${sources.size} files")
        val offenders = sources.flatMap { f ->
            val path = rel(f)
            val text = f.readText()
            val hits = ArrayList<String>()
            if (!path.startsWith(egressDir)) network.filter { it.containsMatchIn(text) }.forEach { hits += "$path: $it" }
            if (!path.startsWith(egressDir) && !path.startsWith(deviceDir) && aiLogic.containsMatchIn(text)) hits += "$path: AI Logic"
            if (path != authFile && auth.containsMatchIn(text)) hits += "$path: Firebase Auth"
            hits
        }
        assertEquals(emptyList(), offenders)
    }

    @Test
    fun `the sweep's patterns do catch the egress module itself`() {
        val egress = sources.filter { rel(it).startsWith(egressDir) }.joinToString("\n") { it.readText() }
        assertTrue(network.count { it.containsMatchIn(egress) } >= 3, "patterns no longer match real network code")
    }

    @Test
    fun `the device model package only ever runs on the device`() {
        val device = sources.filter { rel(it).startsWith(deviceDir) }
        assertTrue(device.isNotEmpty())
        for (f in device) {
            val text = f.readText()
            assertTrue(Regex("""PREFER_ON_DEVICE|ONLY_IN_CLOUD|PREFER_IN_CLOUD""").find(text) == null, "${rel(f)} may only use ONLY_ON_DEVICE")
            assertTrue(network.none { it.containsMatchIn(text) }, "${rel(f)} uses a network API")
        }
    }

    @Test
    fun `no egress method accepts health data`() {
        val gateways = listOf(Egress::class.java, PublicHttp::class.java, BundleCache::class.java, CloudStore::class.java, Callables::class.java, RemoteValues::class.java, Topics::class.java, AiLogicGateway::class.java, SmartPortal::class.java)
        val takesPhi = gateways.flatMap { c ->
            c.declaredMethods.filter { m -> m.parameterTypes.any { Phi::class.java.isAssignableFrom(it) } }
                .filter { m -> m.getAnnotation(Deprecated::class.java) == null }
                .map { "${c.simpleName}.${it.name}" }
        }
        assertEquals(emptyList(), takesPhi)
        // The one Phi overload is the compile-time block: it is an ERROR-level deprecation.
        val guard = Egress::class.java.declaredMethods.single { m -> m.parameterTypes.any { Phi::class.java.isAssignableFrom(it) } }
        assertEquals(DeprecationLevel.ERROR, guard.getAnnotation(Deprecated::class.java).level)
    }
}
