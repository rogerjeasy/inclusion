// Synthetic new results for the sample patients (Judge Quick-Start), port of
// apps/web/src/records/results/demoFeeds.ts: one delivery per "Check for new results". Every value,
// date and sentence is invented (AGENTS.md §2.4). Rosa: her blood counts dipped after her last
// cycle (6 Nov), then recovered (19 Nov) on the night a CT report arrived with a new 6 mm nodule.
package app.inclusion.records

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import java.util.Base64

data class DemoDelivery(val label: String, val resources: List<JsonObject>)

private const val LOINC = "http://loinc.org"

private fun lab(id: String, loinc: String, name: String, value: Double, unit: String, date: String, low: Double? = null, high: Double? = null) =
    buildJsonObject {
        put("resourceType", "Observation")
        put("id", id)
        put("status", "final")
        putJsonArray("category") {
            addJsonObject {
                putJsonArray("coding") { addJsonObject { put("system", "http://terminology.hl7.org/CodeSystem/observation-category"); put("code", "laboratory") } }
            }
        }
        putJsonObject("code") {
            putJsonArray("coding") { addJsonObject { put("system", LOINC); put("code", loinc); put("display", name) } }
            put("text", name)
        }
        put("effectiveDateTime", date)
        putJsonObject("valueQuantity") { put("value", value); put("unit", unit) }
        if (low != null || high != null) putJsonArray("referenceRange") {
            addJsonObject {
                if (low != null) putJsonObject("low") { put("value", low); put("unit", unit) }
                if (high != null) putJsonObject("high") { put("value", high); put("unit", unit) }
            }
        }
    }

private fun report(id: String, loinc: String, title: String, date: String, text: String) = buildJsonObject {
    put("resourceType", "DiagnosticReport")
    put("id", id)
    put("status", "final")
    putJsonObject("code") {
        putJsonArray("coding") { addJsonObject { put("system", LOINC); put("code", loinc); put("display", title) } }
        put("text", title)
    }
    put("effectiveDateTime", date)
    putJsonArray("presentedForm") {
        addJsonObject { put("contentType", "text/plain"); put("data", Base64.getEncoder().encodeToString(text.toByteArray(Charsets.UTF_8))) }
    }
}

private fun cbc(p: String, date: String, anc: Double, plt: Double, hgb: Double, wbc: Double) = listOf(
    lab("$p-anc", "751-8", "Neutrophils [#/volume] in Blood", anc, "10*3/uL", date, 1.5, 8.0),
    lab("$p-plt", "777-3", "Platelets [#/volume] in Blood", plt, "10*3/uL", date, 150.0, 400.0),
    lab("$p-hgb", "718-7", "Hemoglobin [Mass/volume] in Blood", hgb, "g/dL", date, 12.0, 16.0),
    lab("$p-wbc", "6690-2", "Leukocytes [#/volume] in Blood", wbc, "10*3/uL", date, 4.0, 11.0),
)

private const val PORTAL = "Synthetic portal"
private const val CEA = "Carcinoembryonic Ag [Mass/volume] in Serum"

private val ROSA = listOf(
    DemoDelivery(
        PORTAL,
        cbc("rosa-cbc-1106", "2026-11-06", 0.9, 98.0, 9.6, 2.4) + lab("rosa-cea-1106", "2039-6", CEA, 4.1, "ng/mL", "2026-11-06", high = 3.0),
    ),
    DemoDelivery(
        PORTAL,
        cbc("rosa-cbc-1119", "2026-11-19", 1.8, 165.0, 10.8, 4.2) +
            lab("rosa-cea-1119", "2039-6", CEA, 3.2, "ng/mL", "2026-11-19", high = 3.0) +
            report(
                "rosa-ct-1119", "18748-4", "CT chest, abdomen and pelvis with contrast", "2026-11-19",
                listOf(
                    "CT CHEST, ABDOMEN AND PELVIS WITH CONTRAST (synthetic)",
                    "COMPARISON: CT chest, abdomen and pelvis of 16 October 2026.",
                    "FINDINGS: The right lower lobe nodule measures 1.9 cm, previously 2.1 cm. There is a new 6 mm nodule in the left upper lobe. Sclerotic lesions in T8 and the left iliac bone are unchanged. No pleural effusion. The liver is normal.",
                    "IMPRESSION:",
                    "1. New 6 mm nodule in the left upper lobe, too small to characterize.",
                    "2. Right lower lobe nodule measures 1.9 cm, previously 2.1 cm.",
                    "3. Sclerotic bone lesions, otherwise stable.",
                ).joinToString("\n"),
            ),
    ),
)

private val DANIEL = listOf(
    DemoDelivery(
        PORTAL,
        listOf(
            lab("daniel-plt-1118", "777-3", "Platelets [#/volume] in Blood", 92.0, "10*3/uL", "2026-11-18", 150.0, 400.0),
            lab("daniel-crcl-1118", "2164-2", "Creatinine renal clearance", 70.0, "mL/min", "2026-11-18", 60.0),
            lab("daniel-cea-1118", "2039-6", CEA, 11.2, "ng/mL", "2026-11-18", high = 3.0),
        ),
    ),
)

private val MEI = listOf(
    DemoDelivery(
        PORTAL,
        listOf(
            lab("mei-lvef-1117", "10230-1", "Left ventricular ejection fraction", 55.0, "%", "2026-11-17", 50.0),
            lab("mei-ca153-1117", "6875-9", "Cancer Ag 15-3 [Units/volume] in Serum", 38.0, "U/mL", "2026-11-17", high = 30.0),
            report(
                "mei-mri-1117", "24590-2", "MRI brain with and without contrast", "2026-11-17",
                listOf(
                    "MRI BRAIN WITH AND WITHOUT CONTRAST (synthetic)",
                    "COMPARISON: MRI brain of 2 October 2026.",
                    "FINDINGS: Two treated metastases are unchanged in size. No new enhancing lesions.",
                    "IMPRESSION: Two treated metastases, stable. No new intracranial lesions.",
                ).joinToString("\n"),
            ),
        ),
    ),
)

/** The synthetic deliveries for one sample patient, in the order they "arrive". */
fun demoFeed(sampleId: String?): List<DemoDelivery> = when (sampleId) {
    "rosa" -> ROSA
    "daniel" -> DANIEL
    "mei" -> MEI
    else -> emptyList()
}
