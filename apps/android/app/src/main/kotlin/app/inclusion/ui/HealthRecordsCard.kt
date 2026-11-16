// Health Connect medical records on the Records screen (REC-02). Read-only; the demo reads only
// Inclusion's own synthetic source. Debug builds can add a synthetic patient to try the path.
package app.inclusion.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.Either
import app.inclusion.application.ImportError
import app.inclusion.application.ImportSummary
import app.inclusion.application.MedicalRecordsStatus
import app.inclusion.application.PatientView
import kotlinx.coroutines.launch
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

@Composable
fun HealthRecordsCard(app: InclusionApplication, view: PatientView, onResult: (Either<ImportSummary, ImportError>) -> Unit) {
    val port = app.medicalRecords ?: return
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val status = remember { port.status() }
    var message by remember { mutableStateOf<Pair<String, Tone>?>(null) }
    val label = t(R.string.healthRecords_title)

    fun read() = scope.launch { onResult(app.patient.importMedicalRecords(label)) }

    val askRead = rememberLauncherForActivityResult(app.medicalPermissionContract) { granted ->
        if (granted.containsAll(port.readPermissions)) read()
        else message = ctx.t(R.string.healthRecords_denied) to Tone.WARNING
    }
    val askWrite = rememberLauncherForActivityResult(app.medicalPermissionContract) { granted ->
        val write = port.syntheticWritePermission
        if (write == null || write !in granted) { message = ctx.t(R.string.healthRecords_denied) to Tone.WARNING; return@rememberLauncherForActivityResult }
        scope.launch {
            // Rosa, the synthetic sample patient: every resource Health Connect accepts.
            val bundle = app.patient.sampleBundle("rosa")
            val resources = bundle?.get("entry")?.jsonArray?.mapNotNull { it.jsonObject["resource"]?.toString() }.orEmpty()
            val n = port.loadSynthetic(resources)
            message = ctx.t(R.string.healthRecords_loaded, "count" to n) to Tone.SUCCESS
        }
    }

    SectionCard(label) {
        Muted(t(R.string.healthRecords_body))
        if (view.isDemo) Muted(t(R.string.healthRecords_demoNote))
        when (status) {
            MedicalRecordsStatus.UNAVAILABLE -> Banner(t(R.string.healthRecords_unavailable), Tone.INFO)
            MedicalRecordsStatus.NEEDS_UPDATE -> Banner(t(R.string.healthRecords_update), Tone.WARNING)
            MedicalRecordsStatus.NO_MEDICAL_RECORDS -> Banner(t(R.string.healthRecords_noMedical), Tone.INFO)
            MedicalRecordsStatus.AVAILABLE -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = {
                        scope.launch {
                            if (port.grantedPermissions().containsAll(port.readPermissions)) read() else askRead.launch(port.readPermissions)
                        }
                    },
                    modifier = Modifier.heightIn(min = Tap),
                ) { Text(t(R.string.healthRecords_connect)) }
                port.syntheticWritePermission?.let { write ->
                    TextButton(onClick = { askWrite.launch(setOf(write) + port.readPermissions) }) { Text(t(R.string.healthRecords_loadSample)) }
                }
            }
        }
        message?.let { (text, tone) -> Banner(text, tone) }
    }
}
