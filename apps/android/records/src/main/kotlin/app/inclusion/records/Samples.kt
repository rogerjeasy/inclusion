// Sample patients (REC-05): three synthetic patients, each a FHIR R4 bundle that goes through the
// same mapper and note rules as real records, plus their intake answers. Every name, date and value
// is invented (AGENTS.md §2.4). Shared with web and iOS: packages/conformance/records/patients.
package app.inclusion.records

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class SamplePatient(
    val id: String,
    /** Synthetic first name, always shown with a "synthetic patient" label. */
    val name: String,
    val zip: String,
    val radiusKm: Int,
    val bundle: JsonObject,
    /** What the synthetic patient answered in the intake: facts a record can't state. */
    val intake: List<Candidate>,
)

object Samples {
    val IDS = listOf("rosa", "daniel", "mei")

    fun parse(json: String): SamplePatient {
        val o = Json.parseToJsonElement(json).jsonObject
        return SamplePatient(
            id = o.getValue("id").jsonPrimitive.content,
            name = o.getValue("name").jsonPrimitive.content,
            zip = o.getValue("zip").jsonPrimitive.content,
            radiusKm = o.getValue("radiusKm").jsonPrimitive.int,
            bundle = o.getValue("bundle").jsonObject,
            intake = o.getValue("intake").jsonArray.map { RecordsJson.candidateOf(it.jsonObject) },
        )
    }

    /** Asset path of a sample, relative to the shared records folder. */
    fun asset(id: String) = "patients/$id.json"
}
