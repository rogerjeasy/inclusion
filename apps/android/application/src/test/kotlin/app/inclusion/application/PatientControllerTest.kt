package app.inclusion.application

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.Decode
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.records.DrugTable
import app.inclusion.records.FactStatus
import app.inclusion.records.SamplePatient
import app.inclusion.records.Samples
import app.inclusion.records.ZipIndex
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

object Files {
    val conformance: File by lazy {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val c = File(dir, "packages/conformance")
            if (c.isDirectory) return@lazy c
            dir = dir.parentFile
        }
        error("packages/conformance not found")
    }
    fun text(p: String) = File(conformance, p).readText()
    val programs: List<CriteriaProgram> by lazy {
        File(conformance, "fixtures").listFiles { f -> f.name.endsWith(".json") && !f.name.contains("duplicate") }!!.sorted()
            .map { Decode.program(Json.parseToJsonElement(it.readText()).jsonObject) }
    }
    val data = object : RecordsData {
        override val drugs = DrugTable.parse(text("records/drugs.json"))
        override val zip = ZipIndex(text("records/zip-centroids.txt"))
        override fun sample(id: String): SamplePatient? = runCatching { Samples.parse(text("records/${Samples.asset(id)}")) }.getOrNull()
    }
}

class MemoryVault : VaultPort {
    val map = LinkedHashMap<String, JsonElement>()
    var wiped = false
    override suspend fun get(key: String) = map[key]
    override suspend fun set(key: String, value: JsonElement) { map[key] = value }
    override suspend fun delete(key: String) { map.remove(key) }
    override suspend fun wipe() { map.clear(); wiped = true }
}

class MemoryLedger : BindableLedger {
    private val entries = ArrayList<LedgerEntry>()
    private val listeners = ArrayList<() -> Unit>()
    override suspend fun bind(vault: VaultPort?) { entries.clear() }
    override suspend fun append(entry: NewLedgerEntry) {
        entries += LedgerEntry("${entries.size}", "t", entry.host, entry.purpose, entry.bytesOut, entry.bytesIn, entry.dataClass, entry.carriesPatientData)
        listeners.forEach { it() }
    }
    override suspend fun list() = entries.toList()
    override fun subscribe(listener: () -> Unit): () -> Unit { listeners += listener; return { listeners -= listener } }
}

/** Answers every question "does not apply", citing its facts, on the device. */
class FakeJudge(var available: Boolean = true) : JudgePort {
    val modes = ArrayList<PrivacyMode>()
    val prompts = ArrayList<DeidentifiedSummary>()
    override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
        modes += mode
        prompts += summary
        if (!available) return JudgeResult(JudgeReply.Error(JudgeError.SDK), null)
        val arr = buildJsonArray {
            for (q in batch.questions) add(buildJsonObject {
                put("id", q.label); put("verdict", "UNKNOWN"); put("facts", JsonArray(emptyList()))
            })
        }
        return JudgeResult(JudgeReply.Text(arr.toString()), InferenceSource.ON_DEVICE)
    }
}

class FakeRelay : BriefRelayPort {
    val shared = ArrayList<JsonElement>()
    var replies: List<JsonElement> = emptyList()
    override suspend fun share(brief: Phi<JsonElement>, ttlDays: Int): SealedBriefRef { shared += brief.readOnDevice { it }; return SealedBriefRef("id${shared.size}", "key", "2026-11-22T00:00:00Z") }
    override suspend fun answers(id: String, key: String) = replies
}

@OptIn(ExperimentalCoroutinesApi::class)
class PatientControllerTest {
    private val vaults = HashMap<String, MemoryVault>()
    private val judge = FakeJudge()
    private val relay = FakeRelay()
    private val clock = object : Clock {
        override fun nowIso() = "2026-11-15T10:00:00Z"
        override fun today() = "2026-11-15"
    }

    private fun controller(
        scope: TestScope,
        programs: List<CriteriaProgram> = Files.programs,
        medical: MedicalRecordsPort? = null,
        portal: PortalPort? = null,
        device: DeviceModelPort = object : DeviceModelPort {
            override suspend fun availability() = ModelAvailability.UNAVAILABLE
            override suspend fun download(onProgress: (Long) -> Unit) = ModelAvailability.UNAVAILABLE
            override suspend fun readText(prompt: Phi<String>) = error("no model")
            override suspend fun readImage(prompt: String, image: Phi<Any>) = error("no model")
        },
    ): PatientController {
        val services = PatientServices(
            openVault = { uid -> vaults.getOrPut(uid) { MemoryVault() } },
            ledger = MemoryLedger(),
            trials = object : TrialsPort {
                override suspend fun sync() = TrialsSync.Ready(InstalledBundle(3, "a".repeat(64), programs.size, "oncology-us", "2026-11-14T00:00:00Z"), true, false)
                override suspend fun programs() = programs
                override suspend fun demoPack(bundleVersion: Int) = pack
            },
            judge = judge,
            device = device,
            relay = relay,
            reports = object : ReportsPort { override suspend fun send(nctId: String, category: ReportCategory, comment: String?) {} },
            config = object : ConfigPort {
                override fun cloudBackupEnabled() = true
                override fun shortlistSize() = 30
                override suspend fun refresh() {}
            },
            data = Files.data,
            clock = clock,
            medical = medical,
            portal = portal,
        )
        return PatientController(services, kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.test.StandardTestDispatcher(scope.testScheduler) + kotlinx.coroutines.SupervisorJob()))
    }

    private val demo = SessionUser("demo-1", anonymous = true)

    /** Health Connect stand-in: records which sources were read. */
    private class FakeMedical(private val resources: String) : MedicalRecordsPort {
        val reads = ArrayList<Boolean>()
        override fun status() = MedicalRecordsStatus.AVAILABLE
        override val readPermissions = setOf("read")
        override suspend fun grantedPermissions() = readPermissions
        override suspend fun read(syntheticOnly: Boolean): String { reads += syntheticOnly; return resources }
        override val syntheticWritePermission: String? = null
        override suspend fun loadSynthetic(resources: List<String>) = 0
    }

    private val rosaResources: String by lazy {
        Files.data.sample("rosa")!!.bundle["entry"]!!.jsonArray.map { it.jsonObject["resource"]!! }.let { JsonArray(it).toString() }
    }

    @Test
    fun `Health Connect records become facts to confirm, and a demo reads only the synthetic source`() = runTest(StandardTestDispatcher()) {
        val account = FakeMedical(rosaResources)
        val c = controller(this, medical = account)
        c.start(); c.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        val r = c.importMedicalRecords("Health Connect")
        assertTrue(r is Either.Ok && r.value.facts > 10, "records were mapped to facts")
        assertEquals(listOf(false), account.reads, "an account reads every source")
        assertTrue(c.view.value.state.facts.values.all { it.status == FactStatus.EXTRACTED || it.method.name == "PATIENT" })

        val inDemo = FakeMedical(rosaResources)
        val d = controller(this, medical = inDemo)
        d.start(); d.bindSession(demo); advanceUntilIdle()
        d.importMedicalRecords("Health Connect")
        assertEquals(listOf(true), inDemo.reads, "a demo reads only Inclusion's synthetic source")

        val empty = controller(this, medical = FakeMedical("[]"))
        empty.start(); empty.bindSession(SessionUser("u2", anonymous = false)); advanceUntilIdle()
        assertTrue(empty.importMedicalRecords("Health Connect") is Either.Err)
    }
    /** A portal stand-in: what it answers, and what it was asked. */
    private class FakePortal(
        override val synthetic: Boolean = true,
        var beginResult: () -> String = { "https://portal.example/authorize?state=s" },
        var completeResult: (String) -> String = { error("unset") },
    ) : PortalPort {
        override val name = "Test portal"
        val completed = ArrayList<String>()
        var cancels = 0
        override suspend fun begin() = beginResult()
        override suspend fun complete(redirect: String): String { completed += redirect; return completeResult(redirect) }
        var own: (String) -> Boolean = { true }
        override fun isOwnRedirect(redirect: String) = own(redirect)
        override fun cancel() { cancels++ }
    }

    @Test
    fun `portal records become facts to confirm, from the PORTAL source`() = runTest(StandardTestDispatcher()) {
        val portal = FakePortal(completeResult = { rosaResources })
        val c = controller(this, portal = portal)
        c.start(); c.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        assertEquals(PortalStatus.Idle, c.portal.value)
        assertEquals("https://portal.example/authorize?state=s", c.connectPortal())
        assertEquals(PortalStatus.InBrowser, c.portal.value)
        c.portalReturned("app.inclusion://portal/callback?code=x&state=s")
        assertEquals(PortalStatus.Reading, c.portal.value, "set at once, so coming back to the app isn't taken as a cancel")
        c.portalReturned(null)
        assertEquals(PortalStatus.Reading, c.portal.value)
        advanceUntilIdle()
        val done = assertIs<PortalStatus.Done>(c.portal.value)
        assertTrue(done.summary.facts > 10)
        assertEquals(1, portal.completed.size)
        assertEquals(SourceKind.PORTAL, c.view.value.state.sources.single().kind)
        assertEquals("Test portal", c.view.value.state.sources.single().label)
        assertTrue(c.view.value.state.facts.values.none { it.status == FactStatus.CONFIRMED }, "the patient confirms every fact")
        c.dismissPortal()
        assertEquals(PortalStatus.Idle, c.portal.value)
    }

    @Test
    fun `closing the sign-in cancels it, and a redirect nobody asked for is ignored`() = runTest(StandardTestDispatcher()) {
        val portal = FakePortal(completeResult = { rosaResources })
        val c = controller(this, portal = portal)
        c.start(); c.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        c.portalReturned(null)
        assertEquals(PortalStatus.Idle, c.portal.value)
        c.connectPortal()
        c.portalReturned(null)
        assertEquals(PortalStatus.Failed(PortalError.CANCELLED), c.portal.value)
        assertEquals(1, portal.cancels)
        // After a finished attempt, a stray redirect does nothing.
        c.portalReturned("app.inclusion://portal/callback?code=x&state=s"); advanceUntilIdle()
        assertEquals(PortalStatus.Failed(PortalError.CANCELLED), c.portal.value)
        assertTrue(portal.completed.isEmpty())
        // With nothing pending (the app was closed meanwhile), a redirect asks to try again.
        c.dismissPortal()
        c.portalReturned("app.inclusion://portal/callback?code=x&state=s"); advanceUntilIdle()
        assertEquals(PortalStatus.Failed(PortalError.EXPIRED), c.portal.value)
        assertTrue(portal.completed.isEmpty())
    }

    @Test
    fun `a redirect without this sign-in's state is ignored and the sign-in stays open`() = runTest(StandardTestDispatcher()) {
        val portal = FakePortal(completeResult = { rosaResources })
        portal.own = { it.endsWith("state=s") }
        val c = controller(this, portal = portal)
        c.start(); c.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        c.connectPortal()
        c.portalReturned("app.inclusion://portal/callback?code=x&state=forged"); advanceUntilIdle()
        assertEquals(PortalStatus.InBrowser, c.portal.value)
        assertTrue(portal.completed.isEmpty())
        assertEquals(0, portal.cancels)
        c.portalReturned("app.inclusion://portal/callback?code=x&state=s"); advanceUntilIdle()
        assertIs<PortalStatus.Done>(c.portal.value)
    }

    @Test
    fun `portal errors each come through as their own status`() = runTest(StandardTestDispatcher()) {
        val portal = FakePortal()
        val c = controller(this, portal = portal)
        c.start(); c.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()

        portal.beginResult = { throw PortalException(PortalError.OFFLINE) }
        assertNull(c.connectPortal())
        assertEquals(PortalStatus.Failed(PortalError.OFFLINE), c.portal.value)

        portal.beginResult = { "u" }
        for ((thrown, shown) in listOf(
            PortalException(PortalError.DENIED) to PortalError.DENIED,
            PortalException(PortalError.EXPIRED) to PortalError.EXPIRED,
            IllegalStateException("boom") to PortalError.FAILED,
        )) {
            portal.completeResult = { throw thrown }
            c.connectPortal(); c.portalReturned("r"); advanceUntilIdle()
            assertEquals(PortalStatus.Failed(shown), c.portal.value)
        }
        portal.completeResult = { "[]" }
        c.connectPortal(); c.portalReturned("r"); advanceUntilIdle()
        assertEquals(PortalStatus.Failed(PortalError.NOTHING_FOUND), c.portal.value)
        portal.completeResult = { """[{"resourceType":"Basic","id":"p"}]""" }
        c.connectPortal(); c.portalReturned("r"); advanceUntilIdle()
        assertEquals(PortalStatus.Failed(PortalError.NOTHING_FOUND), c.portal.value)

        c.connectPortal(); c.portalNotOpened()
        assertEquals(PortalStatus.Failed(PortalError.NO_BROWSER), c.portal.value)
        assertTrue(c.view.value.state.facts.isEmpty())
    }

    @Test
    fun `a demo may use only a synthetic test portal`() = runTest(StandardTestDispatcher()) {
        val real = FakePortal(synthetic = false, completeResult = { rosaResources })
        val d = controller(this, portal = real)
        d.start(); d.bindSession(demo); advanceUntilIdle()
        assertNull(d.connectPortal())
        assertEquals(PortalStatus.Failed(PortalError.DEMO_ONLY), d.portal.value)
        assertTrue(real.completed.isEmpty())

        val sandbox = FakePortal(synthetic = true, completeResult = { rosaResources })
        val e = controller(this, portal = sandbox)
        e.start(); e.bindSession(SessionUser("demo-2", anonymous = true)); advanceUntilIdle()
        e.connectPortal(); e.portalReturned("r"); advanceUntilIdle()
        assertIs<PortalStatus.Done>(e.portal.value)
    }

    @Test
    fun `portal records never land in another workspace`() = runTest(StandardTestDispatcher()) {
        val portal = FakePortal(completeResult = { rosaResources })
        val c = controller(this, portal = portal)
        c.start(); c.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        c.connectPortal()
        // Someone else signs in while the browser is open.
        c.bindSession(SessionUser("u2", anonymous = false)); advanceUntilIdle()
        assertEquals(PortalStatus.Idle, c.portal.value)
        assertTrue(portal.cancels >= 1)
        c.portalReturned("app.inclusion://portal/callback?code=x&state=s"); advanceUntilIdle()
        assertTrue(portal.completed.isEmpty())
        assertTrue(c.view.value.state.facts.isEmpty())

        // A wipe while reading drops what was read.
        c.dismissPortal()
        c.connectPortal(); c.portalReturned("r")
        c.wipe(); advanceUntilIdle()
        assertTrue(c.view.value.state.facts.isEmpty())
        assertEquals(PortalStatus.Idle, c.portal.value)
    }

    private var pack: kotlinx.serialization.json.JsonElement? = null

    @Test
    fun `a demo with the demo pack screens with zero model calls and labels every answer as prepared`() = runTest(StandardTestDispatcher()) {
        // The server's pass (build-demo-pack.ts): screen Rosa once with a real judge.
        val server = controller(this)
        server.start(); server.bindSession(SessionUser("operator", anonymous = true)); advanceUntilIdle()
        server.loadSample("rosa"); server.confirmAllFacts(); server.runScreening(); advanceUntilIdle()
        val callsBefore = judge.modes.size
        assertTrue(callsBefore > 0)
        val facts = app.inclusion.records.engineFacts(server.view.value.state.facts)
        pack = kotlinx.serialization.json.buildJsonObject {
            put("v", 1); put("bundleVersion", 3); put("builtAt", "2026-11-15T08:00:00Z"); put("model", "m")
            put("samples", kotlinx.serialization.json.buildJsonObject {
                put("rosa", kotlinx.serialization.json.buildJsonObject {
                    put("signature", factsSignature(facts))
                    put("verdicts", JsonObject(server.view.value.state.verdicts.mapValues { JsonPrimitive(it.value.name) }))
                })
            })
        }
        // A fresh demo: no model call at all.
        val c = controller(this)
        c.start(); c.bindSession(demo); advanceUntilIdle()
        c.loadSample("rosa"); c.confirmAllFacts()
        c.runScreening(); advanceUntilIdle()
        assertEquals(callsBefore, judge.modes.size, "the demo made no model call")
        assertTrue((c.view.value.screening.stats?.prepared ?: 0) > 0)
        val state = c.view.value.state
        assertTrue(state.verdictBy.values.any { it == VerdictSource.PREPARED })
        assertTrue(state.verdictBy.keys.all { it in state.verdicts })
        assertEquals("m", state.preparedBy)
        // The sources are kept with the patient state in the vault.
        assertEquals(state.verdictBy, PatientJson.decode(vaults.getValue("demo-1").map[PATIENT_KEY]).verdictBy)
        assertEquals(server.view.value.insights?.results?.trials?.map { it.group }, c.view.value.insights?.results?.trials?.map { it.group })
    }

    @Test
    fun `facts signatures match the web's for every sample`() {
        for (id in app.inclusion.records.Samples.IDS) {
            val s = Files.data.sample(id)!!
            val expected = Json.parseToJsonElement(Files.text("records/expected/$id.json")).jsonObject
            val now = expected.getValue("now").jsonPrimitive.content
            val imp = app.inclusion.records.mapFhir(app.inclusion.records.resourcesOf(s.bundle), now, Files.data.drugs)
            val store = app.inclusion.records.confirmAll(app.inclusion.records.forge(emptyMap(), imp.candidates + s.intake, now), now)
            assertEquals(expected.getValue("signature").jsonPrimitive.content, factsSignature(app.inclusion.records.engineFacts(store)), id)
        }
    }

    @Test
    fun `a sample patient loads facts to review, then confirmed facts drive screening`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(demo); advanceUntilIdle()
        assertTrue(c.view.value.ready)
        val summary = c.loadSample("rosa")
        assertTrue(summary.facts > 10)
        val v = c.view.value
        assertEquals("rosa", v.state.sampleId)
        assertTrue(v.state.facts.values.all { it.status == FactStatus.EXTRACTED })
        assertNotNull(v.state.travel)
        assertNull(v.insights, "nothing is screened before the patient confirms")
        c.confirmAllFacts()
        assertNotNull(c.view.value.insights)
        c.runScreening(); advanceUntilIdle()
        val run = c.view.value.screening
        assertIs<ScreeningEvent.Done>(run.event)
        assertEquals(Files.programs.size, run.stats?.trials)
        // A demo starts hybrid: the device first, the de-identified cloud for what it can't settle.
        assertTrue(judge.modes.isNotEmpty() && judge.modes.all { it == PrivacyMode.CLOUD_BACKUP })
        assertEquals(run.stats?.questions, run.stats?.judgedOnDevice)
        // Verdicts and the screening record were checkpointed into the vault.
        val saved = PatientJson.decode(vaults.getValue("demo-1").map[PATIENT_KEY])
        assertEquals(c.view.value.state.verdicts, saved.verdicts)
        assertNotNull(saved.lastScreening)
    }

    @Test
    fun `a demo's first sample starts with the cloud backup on, and a later sample keeps the person's choice`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(demo); advanceUntilIdle()
        assertEquals(PrivacyMode.DEVICE_ONLY, c.view.value.state.privacy)
        c.loadSample("rosa")
        assertEquals(PrivacyMode.CLOUD_BACKUP, c.view.value.state.privacy)
        assertEquals(clock.nowIso(), c.view.value.state.cloudConsentAt)
        // The dial works in a demo.
        c.setPrivacy(PrivacyMode.DEVICE_ONLY)
        assertEquals(PrivacyMode.DEVICE_ONLY, c.view.value.state.privacy)
        c.loadSample("mei")
        assertEquals(PrivacyMode.DEVICE_ONLY, c.view.value.state.privacy, "a later sample keeps the choice")
        c.setPrivacy(PrivacyMode.CLOUD_BACKUP)
        assertEquals(PrivacyMode.CLOUD_BACKUP, c.view.value.state.privacy)
        // An account never starts on the cloud backup.
        val a = controller(this)
        a.start(); a.bindSession(SessionUser("acct-2", anonymous = false)); advanceUntilIdle()
        a.loadSample("rosa")
        assertEquals(PrivacyMode.DEVICE_ONLY, a.view.value.state.privacy)
    }

    @Test
    fun `the on-device model starts downloading at launch when it can, and records the download`() = runTest(StandardTestDispatcher()) {
        val device = DownloadableDevice()
        val c = controller(this, device = device)
        c.start(); advanceUntilIdle()
        assertEquals(1, device.downloads, "the download started by itself")
        assertEquals(ModelAvailability.AVAILABLE, c.view.value.modelAvailability)
        assertNull(c.view.value.modelProgress)
        // Already there: nothing to download.
        c.downloadModel(); advanceUntilIdle()
        val ready = controller(this, device = DownloadableDevice(ModelAvailability.AVAILABLE))
        ready.start(); advanceUntilIdle()
        assertEquals(ModelAvailability.AVAILABLE, ready.view.value.modelAvailability)
    }

    /** A device whose Gemini Nano can be downloaded; the download reports progress and finishes. */
    private class DownloadableDevice(var status: ModelAvailability = ModelAvailability.DOWNLOADABLE) : DeviceModelPort {
        var downloads = 0
        override suspend fun availability() = status
        override suspend fun download(onProgress: (Long) -> Unit): ModelAvailability {
            downloads++
            onProgress(1_000_000)
            status = ModelAvailability.AVAILABLE
            return status
        }
        override suspend fun readText(prompt: Phi<String>) = error("no model")
        override suspend fun readImage(prompt: String, image: Phi<Any>) = error("no model")
    }

    @Test
    fun `without any model the screening is rules only`() = runTest(StandardTestDispatcher()) {
        judge.available = false
        val c = controller(this)
        c.start(); c.bindSession(demo); advanceUntilIdle()
        c.loadSample("rosa"); c.confirmAllFacts()
        c.runScreening(); advanceUntilIdle()
        assertEquals(1, judge.modes.size, "one probe call, then rules only")
        assertEquals(true, c.view.value.screening.stats?.rulesOnly)
    }

    @Test
    fun `the demo can't import a real record`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(demo); advanceUntilIdle()
        assertEquals(Either.Err(ImportError.DEMO_ONLY), c.importFhir("{}", "x"))
        assertEquals(Either.Err(ImportError.DEMO_ONLY), c.readReport("HER2 IHC 1+", "x"))
    }

    @Test
    fun `an account imports a report, and the vault is per user`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(SessionUser("u1", anonymous = false)); advanceUntilIdle()
        val r = c.readReport("HER2 IHC 2+, ISH not amplified. ER positive (80%).", "Biopsy")
        assertIs<Either.Ok<ImportSummary>>(r)
        assertEquals(2, r.value.facts)
        advanceUntilIdle()
        c.bindSession(SessionUser("u2", anonymous = false)); advanceUntilIdle()
        assertTrue(c.view.value.state.facts.isEmpty(), "another user starts empty")
        assertTrue(vaults.getValue("u2").map[PATIENT_KEY]?.jsonObject?.get("facts")?.jsonObject?.isEmpty() != false)
        assertEquals(2, PatientJson.decode(vaults.getValue("u1").map[PATIENT_KEY]).facts.size)
    }

    @Test
    fun `an import that finishes after a session change is dropped`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(SessionUser("a", anonymous = false)); advanceUntilIdle()
        val pending = backgroundScope.async { c.readReport("HER2 IHC 1+. ER negative (0%).", "x") }
        c.bindSession(SessionUser("b", anonymous = false))
        advanceUntilIdle(); pending.await(); advanceUntilIdle()
        assertTrue(c.view.value.state.facts.isEmpty())
        assertTrue(PatientJson.decode(vaults["b"]?.map?.get(PATIENT_KEY)).facts.isEmpty())
    }

    @Test
    fun `travel, privacy dial, wipe`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(SessionUser("acct", anonymous = false)); advanceUntilIdle()
        assertEquals(TravelError.ZIP_INVALID, c.setTravel("12", 100))
        assertEquals(TravelError.ZIP_UNKNOWN, c.setTravel("00000", 100))
        assertNull(c.setTravel("02115", 100))
        c.setPrivacy(PrivacyMode.CLOUD_BACKUP)
        assertNotNull(c.view.value.state.cloudConsentAt)
        c.wipe(); advanceUntilIdle()
        assertTrue(vaults.getValue("acct").wiped)
        assertNull(c.view.value.state.travel)
    }

    @Test
    fun `brief is shared encrypted, and only valid care-team answers are offered`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(demo); advanceUntilIdle()
        c.loadSample("mei"); c.confirmAllFacts()
        val brief = assertNotNull(c.buildBrief())
        assertEquals(1, (brief["v"] as JsonPrimitive).content.toInt())
        assertTrue(brief["facts"]!!.jsonArray.isNotEmpty())
        val share = c.shareBrief()
        assertEquals(1, relay.shared.size)
        relay.replies = listOf(Json.parseToJsonElement("""{"v":1,"answeredAt":"x","answers":[{"fact":"ecog","value":1},{"fact":"ecog","value":9},{"fact":"nope","value":1}]}"""))
        assertEquals(1, c.checkAnswers())
        val answer = c.view.value.answers.single().reply.answers.single()
        c.applyAnswer(share, answer)
        assertEquals(FactStatus.CONFIRMED, c.view.value.state.facts.getValue("ecog").status)
    }

    @Test
    fun `Door Check names the drug's class and only counts deterministic changes`() = runTest(StandardTestDispatcher()) {
        val c = controller(this)
        c.start(); c.bindSession(demo); advanceUntilIdle()
        c.loadSample("rosa"); c.confirmAllFacts()
        val s = assertNotNull(c.doorCheck(DoorCheckQuery.Drug("Enhertu")))
        assertEquals("ADC_TOPO1", s.therapyClass)
        assertTrue(s.closes.all { it.spans.isNotEmpty() })
        assertNull(c.doorCheck(DoorCheckQuery.Drug("vitamin c")))
    }

    @Test
    fun `patient state round-trips through the vault JSON`() {
        val s = PatientState(privacy = PrivacyMode.CLOUD_BACKUP, cloudConsentAt = "t", saved = listOf("NCT1"), autoWipeDays = 30, shares = listOf(SharedBrief("a", "b", "c", "d")))
        assertEquals(s, PatientJson.decode(PatientJson.encode(s)))
        // Cloud backup without a recorded consent is never restored.
        val noConsent = PatientJson.encode(s.copy(cloudConsentAt = null))
        assertEquals(PrivacyMode.DEVICE_ONLY, PatientJson.decode(noConsent).privacy)
        assertEquals(PatientState(), PatientJson.decode(JsonObject(mapOf("v" to JsonPrimitive(2)))))
    }

    @Test
    fun `manifest parsing and sync plan follow the web`() {
        val m = Json.parseToJsonElement("""{"scope":"oncology-us","version":3,"path":"/bundles/oncology-us-v3.bundle","sha256":"${"a".repeat(64)}","bytes":10,"trials":215,"schemaVersion":"facts-onc-1","namedQuery":"oncology-us","builtAt":"2026-11-14T00:00:00Z"}""")
        val manifest = assertNotNull(parseManifest(m))
        assertEquals(SyncPlan.DOWNLOAD, planSync(null, manifest))
        assertEquals(SyncPlan.KEEP, planSync(installedFrom(manifest), manifest))
        assertNull(parseManifest(Json.parseToJsonElement("""{"scope":"oncology-us","version":3,"path":"/bundles/oncology-us-v4.bundle"}""")))
        assertTrue(isStale("2026-10-01T00:00:00Z", "2026-11-15T00:00:00Z"))
    }
}

class FixturesTest {
    @Test
    fun `every conformance fixture decodes`() {
        java.io.File(Files.conformance, "fixtures").listFiles { f -> f.name.endsWith(".json") }!!.sorted().forEach { f ->
            runCatching { Decode.program(Json.parseToJsonElement(f.readText()).jsonObject) }.onFailure { throw AssertionError("${f.name}: $it") }
        }
    }
}
