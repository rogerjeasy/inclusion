// Record models (mirror apps/web/src/records/facts.ts). Record adapters (FHIR file, Health Connect,
// sample patients, pasted reports), the mapper, the note reader and the Fact Forge live in this
// module. It never touches the network: adapters return values that stay on the device.
package app.inclusion.records

import app.inclusion.domain.engine.RawValue

enum class FactStatus { CONFIRMED, EXTRACTED }

enum class FactMethod { DETERMINISTIC, DEVICE_MODEL, PATIENT, CARE_TEAM }

/** Where a value came from. A closed list, so every source can be named in every language. */
enum class DocumentKind {
    DEMOGRAPHICS, DIAGNOSIS, LAB_RESULT, PATHOLOGY_REPORT, IMAGING_REPORT, CLINICAL_NOTE,
    MEDICATION, PROCEDURE, ALLERGY, REPORT_PHOTO, INTAKE, MANUAL, CARE_TEAM, TREATMENT_TIMELINE,
}

data class FactSource(
    val document: DocumentKind,
    /** The record's own title, as written in it (stays on the device). */
    val title: String? = null,
    val date: String? = null,
    /** A verbatim span of the record that supports the value (Evidence Trail). */
    val quote: String? = null,
    /** The FHIR resource it came from, e.g. "Observation/her2-ihc". */
    val ref: String? = null,
)

/** A proposed value for one fact, from one source. */
data class Candidate(
    val id: String,
    val value: RawValue,
    val method: FactMethod,
    val source: FactSource,
    val observedAt: String? = null,
    /** Set facts: null means the source says nothing about completeness. */
    val complete: Boolean? = null,
    val qualifier: String? = null,
)

data class ForgedFact(
    val candidate: Candidate,
    val status: FactStatus,
    /** Other values the records hold for this fact, most recent first. */
    val conflicts: List<Candidate> = emptyList(),
    /** When the forge last changed this fact (ISO timestamp). */
    val updatedAt: String,
) {
    val id: String get() = candidate.id
    val value: RawValue get() = candidate.value
    val method: FactMethod get() = candidate.method
    val source: FactSource get() = candidate.source
}

typealias FactStore = Map<String, ForgedFact>

/** A free-text document on the device: a FHIR DocumentReference, a report's text, or a paste. */
data class NoteDoc(
    val text: String,
    val document: DocumentKind,
    val title: String? = null,
    val date: String? = null,
    val ref: String? = null,
)

/** Builders for record values, in the engine's raw shape. */
internal object V {
    fun num(n: Number): RawValue = RawValue.Num(n.toDouble())
    fun text(s: String): RawValue = RawValue.Text(s)
    fun bool(b: Boolean): RawValue = RawValue.Bool(b)
    fun set(members: Collection<String>): RawValue = RawValue.Items(members.map(RawValue::Text))
}

/** The members of a set value, or empty for any other shape. */
fun RawValue.members(): List<String> =
    (this as? RawValue.Items)?.items?.mapNotNull { (it as? RawValue.Text)?.value }.orEmpty()
