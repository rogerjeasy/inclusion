// Builds every infrastructure adapter from one Firebase app: the composition root calls this and
// never touches an SDK itself (AGENTS.md §4.1).
package app.inclusion.infra

import android.content.Context
import app.inclusion.application.AuthPort
import app.inclusion.application.BindableLedger
import app.inclusion.application.BriefRelayPort
import app.inclusion.application.ConfigPort
import app.inclusion.application.DeviceModelPort
import androidx.activity.result.contract.ActivityResultContract
import androidx.health.connect.client.PermissionController
import app.inclusion.application.JudgePort
import app.inclusion.application.MedicalRecordsPort
import app.inclusion.application.ReportsPort
import app.inclusion.application.TrialsPort
import app.inclusion.application.VaultPort
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.firestoreSettings
import com.google.firebase.firestore.persistentCacheSettings

class Infra(
    val auth: AuthPort,
    val ledger: BindableLedger,
    val openVault: (String) -> VaultPort,
    val trials: TrialsPort,
    val judge: JudgePort,
    val device: DeviceModelPort,
    val relay: BriefRelayPort,
    val reports: ReportsPort,
    val config: ConfigPort,
    val medical: MedicalRecordsPort,
    /** Health Connect's permission request, for the screen that asks. */
    val medicalPermissionContract: ActivityResultContract<Set<String>, Set<String>>,
)

/**
 * [installAppCheck] runs right after Firebase starts and before any Firestore or AI Logic call
 * (debug provider in debug builds, Play Integrity in release).
 */
fun createInfra(
    context: Context,
    publicAppUrl: String,
    installAppCheck: () -> Unit,
    allowSyntheticHealthWrite: Boolean = false,
): Infra {
    val app = FirebaseApp.initializeApp(context) ?: error("google-services.json is missing")
    installAppCheck()
    val db = FirebaseFirestore.getInstance(app).apply {
        firestoreSettings = firestoreSettings { setLocalCacheSettings(persistentCacheSettings {}) }
    }
    val ledger = VaultLedger()
    val config = RemoteConfigAdapter(ledger)
    val models = AiLogicModels(app, ledger, config)
    val webClientId = context.resources.getIdentifier("default_web_client_id", "string", context.packageName)
        .takeIf { it != 0 }?.let(context::getString)
    return Infra(
        auth = FirebaseAuthAdapter(context, webClientId),
        ledger = ledger,
        openVault = { owner -> KeystoreVault(context, owner) },
        trials = BundleTrials(context, db, ledger, publicAppUrl),
        judge = models.judge,
        device = models.device,
        relay = FirestoreRelay(db, ledger),
        reports = FirestoreReports(db, ledger),
        config = config,
        medical = HealthConnectRecords(context, allowSyntheticHealthWrite),
        medicalPermissionContract = PermissionController.createRequestPermissionResultContract(),
    )
}
