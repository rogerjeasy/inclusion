// Health Connect medical records (REC-02), read-only for real use. Inclusion reads the FHIR R4
// resources trials depend on; they are mapped on the device like any import and never uploaded.
// Debug builds can also write a synthetic patient into Health Connect (its own data source), so
// the path can be tried on an emulator; release builds don't declare the write permission.
// The medical-records API is experimental in Health Connect: opted in for this file only.
@file:OptIn(ExperimentalPersonalHealthRecordApi::class)

package app.inclusion.infra

import android.content.Context
import android.net.Uri
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.feature.ExperimentalPersonalHealthRecordApi
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.FhirVersion
import androidx.health.connect.client.records.MedicalResource
import androidx.health.connect.client.request.CreateMedicalDataSourceRequest
import androidx.health.connect.client.request.GetMedicalDataSourcesRequest
import androidx.health.connect.client.request.ReadMedicalResourcesInitialRequest
import androidx.health.connect.client.request.ReadMedicalResourcesPageRequest
import androidx.health.connect.client.request.UpsertMedicalResourceRequest
import app.inclusion.application.MedicalRecordsPort
import app.inclusion.application.MedicalRecordsStatus

/** The medical record types trial criteria read. */
private val TYPES = listOf(
    MedicalResource.MEDICAL_RESOURCE_TYPE_CONDITIONS,
    MedicalResource.MEDICAL_RESOURCE_TYPE_LABORATORY_RESULTS,
    MedicalResource.MEDICAL_RESOURCE_TYPE_MEDICATIONS,
    MedicalResource.MEDICAL_RESOURCE_TYPE_PROCEDURES,
    MedicalResource.MEDICAL_RESOURCE_TYPE_ALLERGIES_INTOLERANCES,
    MedicalResource.MEDICAL_RESOURCE_TYPE_PERSONAL_DETAILS,
    MedicalResource.MEDICAL_RESOURCE_TYPE_VITAL_SIGNS,
    MedicalResource.MEDICAL_RESOURCE_TYPE_PREGNANCY,
)

private val READ = setOf(
    HealthPermission.PERMISSION_READ_MEDICAL_DATA_CONDITIONS,
    HealthPermission.PERMISSION_READ_MEDICAL_DATA_LABORATORY_RESULTS,
    HealthPermission.PERMISSION_READ_MEDICAL_DATA_MEDICATIONS,
    HealthPermission.PERMISSION_READ_MEDICAL_DATA_PROCEDURES,
    HealthPermission.PERMISSION_READ_MEDICAL_DATA_ALLERGIES_INTOLERANCES,
    HealthPermission.PERMISSION_READ_MEDICAL_DATA_PERSONAL_DETAILS,
    HealthPermission.PERMISSION_READ_MEDICAL_DATA_VITAL_SIGNS,
    HealthPermission.PERMISSION_READ_MEDICAL_DATA_PREGNANCY,
)

/** Resource types Health Connect accepts on write (no DocumentReference: notes stay out). */
private val WRITABLE = setOf(
    "Patient", "Condition", "Observation", "Procedure", "AllergyIntolerance",
    "Medication", "MedicationRequest", "MedicationStatement", "Immunization",
)

private const val SYNTHETIC_SOURCE = "Inclusion synthetic demo"
private val SYNTHETIC_BASE = Uri.parse("https://inclusion-2fd28-app.web.app/fhir/synthetic")
private val R4 = FhirVersion(4, 0, 1)
private const val PAGE = 1000
/** Upper bound on resources read in one import, so a huge record can't stall the phone. */
private const val MAX_RESOURCES = 20_000

class HealthConnectRecords(private val context: Context, private val allowSyntheticWrite: Boolean) : MedicalRecordsPort {
    private val client: HealthConnectClient? by lazy {
        if (HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE) HealthConnectClient.getOrCreate(context) else null
    }

    override fun status(): MedicalRecordsStatus = when (HealthConnectClient.getSdkStatus(context)) {
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> MedicalRecordsStatus.NEEDS_UPDATE
        HealthConnectClient.SDK_AVAILABLE -> {
            val features = client?.features
            if (features?.getFeatureStatus(HealthConnectFeatures.FEATURE_PERSONAL_HEALTH_RECORD) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE) {
                MedicalRecordsStatus.AVAILABLE
            } else {
                MedicalRecordsStatus.NO_MEDICAL_RECORDS
            }
        }
        else -> MedicalRecordsStatus.UNAVAILABLE
    }

    override val readPermissions: Set<String> = READ

    override val syntheticWritePermission: String? = if (allowSyntheticWrite) HealthPermission.PERMISSION_WRITE_MEDICAL_DATA else null

    override suspend fun grantedPermissions(): Set<String> =
        client?.permissionController?.getGrantedPermissions() ?: emptySet()

    private suspend fun syntheticSourceId(c: HealthConnectClient, create: Boolean): String? {
        val mine = c.getMedicalDataSources(GetMedicalDataSourcesRequest(listOf(context.packageName)))
        mine.firstOrNull { it.displayName == SYNTHETIC_SOURCE }?.let { return it.id }
        if (!create) return null
        return c.createMedicalDataSource(CreateMedicalDataSourceRequest(SYNTHETIC_BASE, SYNTHETIC_SOURCE, R4)).id
    }

    override suspend fun read(syntheticOnly: Boolean): String {
        val c = client ?: return "[]"
        val sources = if (syntheticOnly) setOfNotNull(syntheticSourceId(c, create = false)) else emptySet()
        // The demo reads only the synthetic source; when it doesn't exist there is nothing to read.
        if (syntheticOnly && sources.isEmpty()) return "[]"
        val out = ArrayList<String>()
        for (type in TYPES) {
            var response = c.readMedicalResources(ReadMedicalResourcesInitialRequest(type, sources, PAGE))
            while (true) {
                for (r in response.medicalResources) out.add(r.fhirResource.data)
                val next = response.nextPageToken
                if (next == null || out.size >= MAX_RESOURCES) break
                response = c.readMedicalResources(ReadMedicalResourcesPageRequest(next, PAGE))
            }
        }
        return out.take(MAX_RESOURCES).joinToString(",", "[", "]")
    }

    override suspend fun loadSynthetic(resources: List<String>): Int {
        if (!allowSyntheticWrite) return 0
        val c = client ?: return 0
        val source = syntheticSourceId(c, create = true) ?: return 0
        var written = 0
        for (r in resources) {
            val type = Regex("\"resourceType\"\\s*:\\s*\"(\\w+)\"").find(r)?.groupValues?.get(1) ?: continue
            if (type !in WRITABLE) continue
            // One at a time: Health Connect validates each resource, and one rejection must not
            // drop the rest of the synthetic patient.
            written += runCatching { c.upsertMedicalResources(listOf(UpsertMedicalResourceRequest(source, R4, r))).size }.getOrDefault(0)
        }
        return written
    }
}
