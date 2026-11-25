package app.inclusion.infra

import app.inclusion.application.AppConfig
import app.inclusion.application.ConfigPort
import app.inclusion.application.InferenceSource
import app.inclusion.application.ModelAvailability
import app.inclusion.application.ModelFault
import app.inclusion.application.Phi
import app.inclusion.application.PrivacyMode
import app.inclusion.application.phi
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeQuestion
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.domain.engine.summarize
import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.buildAuditPrompt
import app.inclusion.infra.egress.JudgePrompt
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeout
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

private class FakeConfig(var cfg: AppConfig = AppConfig()) : ConfigPort {
    override fun cloudBackupEnabled() = cfg.cloudBackupEnabled
    override fun shortlistSize() = cfg.shortlistSize
    override suspend fun refresh() {}
    override fun current() = cfg
}

private class FakeJudgeBackend(var source: InferenceSource = InferenceSource.ON_DEVICE, var fail: Throwable? = null, var slowMs: Long = 0) : JudgeBackend {
    val calls = ArrayList<Triple<Route, Boolean, Long>>()
    val prompts = ArrayList<String>()
    override suspend fun judge(prompt: JudgePrompt, route: Route, expectCloud: Boolean, timeoutMs: Long): Generated {
        calls += Triple(route, expectCloud, timeoutMs)
        prompts += prompt.text
        fail?.let { throw it }
        if (slowMs > 0) withTimeout(timeoutMs) { delay(slowMs) }
        return Generated("[]", source)
    }

    val audits = ArrayList<Pair<String, Long>>()
    var auditSource: InferenceSource = InferenceSource.ON_DEVICE
    override suspend fun audit(prompt: JudgePrompt, timeoutMs: Long): Generated {
        audits += prompt.text to timeoutMs
        fail?.let { throw it }
        return Generated("""{"value":"x","check":"x","verdict":"TRUE"}""", auditSource)
    }
}

private class FakeDevice(var availability: ModelAvailability = ModelAvailability.AVAILABLE, var source: InferenceSource = InferenceSource.ON_DEVICE) : DeviceBackend {
    var warmed = 0
    val read = ArrayList<String>()
    override suspend fun status() = availability
    override suspend fun download(onProgress: (Long) -> Unit) { onProgress(10); availability = ModelAvailability.AVAILABLE }
    override suspend fun warmUp() { warmed++ }
    override suspend fun text(prompt: Phi<String>, timeoutMs: Long): Generated { read += prompt.readOnDevice { it }; return Generated("ok", source) }
    override suspend fun image(prompt: String, image: Phi<Any>, timeoutMs: Long) = Generated("ok", source)
}

class ModelRouterTest {
    private val summary = summarize(mapOf("her2_status" to FactInput(RawValue.Text("LOW"))), "2026-11-15")
    private val batch = JudgeBatch(listOf(JudgeQuestion("q1", "h1", "Has the patient had a prior ADC?", listOf("her2_status"))))

    @Test
    fun `the dial picks the inference mode`() {
        assertEquals(Route.ONLY_ON_DEVICE, judgeRoute(PrivacyMode.DEVICE_ONLY, true, ModelAvailability.AVAILABLE))
        assertEquals(Route.NONE, judgeRoute(PrivacyMode.DEVICE_ONLY, true, ModelAvailability.DOWNLOADABLE))
        assertEquals(Route.PREFER_ON_DEVICE, judgeRoute(PrivacyMode.CLOUD_BACKUP, true, ModelAvailability.AVAILABLE))
        assertEquals(Route.PREFER_ON_DEVICE, judgeRoute(PrivacyMode.CLOUD_BACKUP, true, ModelAvailability.UNAVAILABLE))
    }

    @Test
    fun `the Remote Config kill switch wins over the patient's opt-in`() {
        assertEquals(Route.ONLY_ON_DEVICE, judgeRoute(PrivacyMode.CLOUD_BACKUP, false, ModelAvailability.AVAILABLE))
        assertEquals(Route.NONE, judgeRoute(PrivacyMode.CLOUD_BACKUP, false, ModelAvailability.UNAVAILABLE))
    }

    @Test
    fun `device only never reaches the judge backend without a model`() = runTest {
        val judge = FakeJudgeBackend()
        val router = ModelRouter(judge, FakeDevice(ModelAvailability.UNAVAILABLE), FakeConfig())
        val r = router.judge.judge(summary, batch, PrivacyMode.DEVICE_ONLY)
        assertEquals(JudgeReply.Error(JudgeError.SDK), r.reply)
        assertEquals(ModelFault.UNAVAILABLE, r.fault)
        assertNull(r.source)
        assertTrue(judge.calls.isEmpty())
    }

    @Test
    fun `cloud backup expects the cloud only when the device can't answer, with the Remote Config timeout`() = runTest {
        val judge = FakeJudgeBackend(source = InferenceSource.IN_CLOUD)
        val router = ModelRouter(judge, FakeDevice(ModelAvailability.UNAVAILABLE), FakeConfig(AppConfig(judgeTimeoutMs = 4_000)))
        val r = router.judge.judge(summary, batch, PrivacyMode.CLOUD_BACKUP)
        assertEquals(InferenceSource.IN_CLOUD, r.source)
        assertEquals(Triple(Route.PREFER_ON_DEVICE, true, 4_000L), judge.calls.single())
        // The prompt is the de-identified summary: no raw value names beyond the summary's lines.
        assertTrue(judge.prompts.single().contains(summary.text))
    }

    @Test
    fun `device only never routes to the cloud, whatever Remote Config allows`() = runTest {
        // DEVICE_ONLY with a model is ONLY_ON_DEVICE (a demo follows the dial like any account).
        val judge = FakeJudgeBackend()
        val router = ModelRouter(judge, FakeDevice(), FakeConfig(AppConfig(cloudBackupEnabled = true)))
        router.judge.judge(summary, batch, PrivacyMode.DEVICE_ONLY)
        assertEquals(Route.ONLY_ON_DEVICE, judge.calls.single().first)
        assertEquals(false, judge.calls.single().second)
    }

    @Test
    fun `the hybrid retry goes ONLY_IN_CLOUD, with the cloud timeout, only with the backup on and the switch allowing it`() = runTest {
        val judge = FakeJudgeBackend(source = InferenceSource.IN_CLOUD)
        val config = FakeConfig(AppConfig(judgeTimeoutMs = 5_000))
        val router = ModelRouter(judge, FakeDevice(), config)
        val r = router.judge.judgeInCloud(summary, batch, PrivacyMode.CLOUD_BACKUP)
        assertEquals(InferenceSource.IN_CLOUD, r.source)
        assertEquals(Triple(Route.ONLY_IN_CLOUD, true, 5_000L), judge.calls.single())
        assertTrue(judge.prompts.single().contains(summary.text))
        // Device only: nothing is sent.
        val off = router.judge.judgeInCloud(summary, batch, PrivacyMode.DEVICE_ONLY)
        assertNull(off.source)
        assertEquals(ModelFault.UNAVAILABLE, off.fault)
        // The Remote Config kill switch wins over the patient's opt-in.
        config.cfg = AppConfig(cloudBackupEnabled = false)
        assertNull(router.judge.judgeInCloud(summary, batch, PrivacyMode.CLOUD_BACKUP).source)
        assertEquals(1, judge.calls.size)
        // A cloud failure is a fault, not a crash.
        config.cfg = AppConfig()
        judge.fail = RuntimeException("429 RESOURCE_EXHAUSTED")
        assertEquals(ModelFault.QUOTA, router.judge.judgeInCloud(summary, batch, PrivacyMode.CLOUD_BACKUP).fault)
    }

    @Test
    fun `SDK errors become faults without keeping their text`() = runTest {
        val judge = FakeJudgeBackend(fail = RuntimeException("AICore BUSY: prompt was 'HER2 1+'"))
        val router = ModelRouter(judge, FakeDevice(), FakeConfig())
        val r = router.judge.judge(summary, batch, PrivacyMode.DEVICE_ONLY)
        assertEquals(ModelFault.BUSY, r.fault)
        assertEquals(JudgeReply.Error(JudgeError.BUSY), r.reply)
        assertEquals(ModelFault.BATTERY, faultOf(RuntimeException("PER_APP_BATTERY_USE_QUOTA_EXCEEDED")))
        assertEquals(ModelFault.BACKGROUND, faultOf(RuntimeException("BACKGROUND_USE_BLOCKED")))
        assertEquals(ModelFault.QUOTA, faultOf(RuntimeException("429 RESOURCE_EXHAUSTED")))
        assertEquals(ModelFault.UNAVAILABLE, faultOf(RuntimeException("FEATURE_NOT_AVAILABLE")))
        assertEquals(ModelFault.ERROR, faultOf(RuntimeException("boom")))
    }

    @Test
    fun `a slow model times out to a fault, not a crash`() = runTest {
        val judge = FakeJudgeBackend(slowMs = 120_000)
        val router = ModelRouter(judge, FakeDevice(), FakeConfig())
        val r = router.judge.judge(summary, batch, PrivacyMode.DEVICE_ONLY)
        assertEquals(ModelFault.TIMEOUT, r.fault)
    }

    @Test
    fun `the device port is device-only whatever the dial says`() = runTest {
        val device = FakeDevice()
        val router = ModelRouter(FakeJudgeBackend(), device, FakeConfig(AppConfig(cloudBackupEnabled = true)))
        assertEquals("ok", router.device.readText(phi("HER2 (IHC): 1+")))
        assertEquals(listOf("HER2 (IHC): 1+"), device.read)
        // A reply that did not come from this device is refused.
        device.source = InferenceSource.IN_CLOUD
        assertFailsWith<IllegalStateException> { router.device.readText(phi("ER 90%")) }
        // No model: refused before anything is read.
        device.availability = ModelAvailability.DOWNLOADABLE
        assertFailsWith<IllegalStateException> { router.device.readImage("p", phi(Any())) }
    }

    @Test
    fun `the audit asks this device only, with the audit prompt, whatever the dial says`() = runTest {
        val judge = FakeJudgeBackend()
        val router = ModelRouter(judge, FakeDevice(), FakeConfig(AppConfig(cloudBackupEnabled = true)))
        val q = batch.questions.single()
        val r = router.judge.audit(summary, q)
        assertEquals(InferenceSource.ON_DEVICE, r?.source)
        assertEquals(JudgeReply.Text("""{"value":"x","check":"x","verdict":"TRUE"}"""), r?.reply)
        assertEquals(buildAuditPrompt(summary, q) to DEVICE_TIMEOUT_MS, judge.audits.single())
        assertTrue(judge.calls.isEmpty(), "the audit never goes through the judge's routes")
        // A reply that did not come from this device fails closed.
        judge.auditSource = InferenceSource.IN_CLOUD
        assertNull(router.judge.audit(summary, q)?.source)
        // A failure is a fault, not a crash.
        judge.fail = RuntimeException("AICore BUSY")
        assertEquals(ModelFault.BUSY, router.judge.audit(summary, q)?.fault)
    }

    @Test
    fun `without an on-device model the audit sends nothing`() = runTest {
        val judge = FakeJudgeBackend()
        val router = ModelRouter(judge, FakeDevice(ModelAvailability.DOWNLOADABLE), FakeConfig(AppConfig(cloudBackupEnabled = true)))
        val r = router.judge.audit(summary, batch.questions.single())
        assertNull(r?.source)
        assertEquals(JudgeReply.Error(JudgeError.SDK), r?.reply)
        assertTrue(judge.audits.isEmpty())
    }

    @Test
    fun `warm-up runs only when a model is there`() = runTest {
        val device = FakeDevice(ModelAvailability.DOWNLOADABLE)
        val router = ModelRouter(FakeJudgeBackend(), device, FakeConfig())
        router.judge.warmUp()
        assertEquals(0, device.warmed)
        device.availability = ModelAvailability.AVAILABLE
        router.judge.warmUp()
        assertEquals(1, device.warmed)
        assertIs<ModelAvailability>(router.device.download {})
    }
}
