package app.inclusion.infra

import app.inclusion.application.AppConfig
import app.inclusion.application.Feature
import app.inclusion.application.isBelowMinVersion
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ConfigTest {
    private fun template(): JsonObject {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val f = File(dir, "firebase/remoteconfig.template.json")
            if (f.isFile) return Json.parseToJsonElement(f.readText()).jsonObject.getValue("parameters").jsonObject
            dir = dir.parentFile
        }
        error("template not found")
    }

    @Test
    fun `in-code defaults match the Remote Config template for every key it has`() {
        val t = template()
        for ((key, value) in CONFIG_DEFAULTS) {
            val p = t[key]?.jsonObject ?: continue // the backend adds feature keys to the template
            val v = p.getValue("defaultValue").jsonObject.getValue("value").jsonPrimitive.content
            assertEquals(value.toString(), v, key)
        }
    }

    @Test
    fun `every C4 key has a default`() {
        val keys = listOf("cloud_backup_enabled", "telemetry_enabled_default", "shortlist_size", "judge_batch_size", "judge_timeout_ms", "judge_prompt_version", "min_app_version_android", "judge_cloud_model") + Feature.entries.map { it.key }
        assertEquals(keys.toSet(), CONFIG_DEFAULTS.keys)
    }

    @Test
    fun `values are read and bounded`() {
        val raw = mapOf<String, Any>("feature_report_snap" to false, "judge_batch_size" to 50L, "shortlist_size" to 12L, "judge_timeout_ms" to 4000L, "judge_prompt_version" to "judge-9", "min_app_version_android" to "1.2.0")
        val c = configFrom({ raw[it] as? Boolean }, { raw[it] as? Long }, { raw[it] as? String })
        assertFalse(c.on(Feature.REPORT_SNAP))
        assertTrue(c.on(Feature.TRIAL_QA))
        assertEquals(5, c.judgeBatchSize) // out of range → default
        assertEquals(12, c.shortlistSize)
        assertEquals(4000, c.judgeTimeoutMs)
        assertEquals("judge-1", c.judgePromptVersion) // unknown variant → the one this build has
        assertEquals("1.2.0", c.minAppVersionAndroid)
        assertEquals(AppConfig(), configFrom({ null }, { null }, { null }))
    }

    @Test
    fun `the cloud judge model comes from Remote Config, and an odd value falls back to the default`() {
        fun model(v: String?) = configFrom({ null }, { null }, { if (it == "judge_cloud_model") v else null }).judgeCloudModel
        assertEquals("gemini-3.5-flash-lite", AppConfig().judgeCloudModel)
        assertEquals("gemini-x-lite", model("gemini-x-lite"))
        assertEquals("gemini-x-lite", model(" gemini-x-lite "))
        assertEquals("gemini-3.5-flash-lite", model("Bad Model!"))
        assertEquals("gemini-3.5-flash-lite", model(null))
        assertEquals(template().getValue("judge_cloud_model").jsonObject.getValue("defaultValue").jsonObject.getValue("value").jsonPrimitive.content, AppConfig().judgeCloudModel)
    }

    @Test
    fun `the update screen shows only below a real minimum version`() {
        assertTrue(isBelowMinVersion("0.0.1", "0.1.0"))
        assertTrue(isBelowMinVersion("1.9.9", "1.10"))
        assertFalse(isBelowMinVersion("0.0.1", "0.0.0"))
        assertFalse(isBelowMinVersion("1.2.0", "1.2"))
        assertFalse(isBelowMinVersion("1.2.0-beta", "1.2.0"))
        assertFalse(isBelowMinVersion("0.0.1", "soon"))
        assertFalse(isBelowMinVersion("0.0.1", ""))
    }
}
