// Builds every infrastructure adapter from one Firebase app: the composition root calls this and
// never touches an SDK itself (AGENTS.md §4.1). Every network call goes through one egress module.
package app.inclusion.infra

import android.content.Context
import androidx.activity.result.contract.ActivityResultContract
import androidx.health.connect.client.PermissionController
import app.inclusion.application.AuthPort
import app.inclusion.application.BindableLedger
import app.inclusion.application.BriefRelayPort
import app.inclusion.application.ConfigPort
import app.inclusion.application.DEFAULT_JUDGE_CLOUD_MODEL
import app.inclusion.application.DeviceModelPort
import app.inclusion.application.JudgePort
import app.inclusion.application.MedicalRecordsPort
import app.inclusion.application.PortalPort
import app.inclusion.application.PressurePort
import app.inclusion.application.PushPort
import app.inclusion.application.ResultsPortalPort
import app.inclusion.application.TestExplainerPort
import app.inclusion.application.ReportsPort
import app.inclusion.application.TelemetryPort
import app.inclusion.application.TextRecognitionPort
import app.inclusion.application.TrialsPort
import app.inclusion.application.VaultPort
import app.inclusion.infra.device.OnDeviceModel
import app.inclusion.infra.device.PageReader
import app.inclusion.infra.egress.BundlePing
import app.inclusion.infra.egress.Egress
import app.inclusion.infra.egress.WebRtcLinks
import app.inclusion.infra.egress.FcmPushMessaging
import app.inclusion.infra.egress.FirestoreMailbox
import app.inclusion.infra.egress.FirestorePushStore
import com.google.firebase.FirebaseApp
import java.security.SecureRandom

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
    /** The patient portal (SMART on FHIR sandbox, synthetic patients). */
    val portal: PortalPort,
    val telemetry: TelemetryPort,
    val pressure: PressurePort,
    val push: PushPort,
    /** On-device text recognition for Report Snap (no network). */
    val ocr: TextRecognitionPort,
    /** Uniform in [0, 1) from the platform CSPRNG (randomized response, profile ids). */
    val random: () -> Double,
    /** Health Connect's permission request, for the screen that asks. */
    val medicalPermissionContract: ActivityResultContract<Set<String>, Set<String>>,
    /** Results Before the Call: the public test explainer (PREFER_IN_CLOUD) and the portal re-pull. */
    val explainer: TestExplainerPort,
    val resultsPortal: ResultsPortalPort,
    /** Hearth (PRV-14): circle cryptography and the Firestore capability mailboxes. */
    val hearthCrypto: app.inclusion.application.HearthCryptoPort = HearthCrypto(),
    val hearthMailbox: app.inclusion.application.CircleMailboxPort? = null,
    /** Hearth direct link (WebRTC, public STUN only); null: the mailbox is always used. */
    val directLinks: app.inclusion.application.DirectLinkPort? = null,
    /** Hearth push: the FCM token and the circle's push slots and pings (the switch is the app's). */
    val hearthPushMessaging: app.inclusion.application.PushMessagingPort? = null,
    val hearthPushStore: app.inclusion.application.HearthPushStorePort? = null,
) {
    /** A Hearth push arrived (show the generic notice), or the FCM token changed (register again). */
    fun onHearthPush(onPush: () -> Unit, onNewToken: () -> Unit) {
        app.inclusion.infra.egress.HearthPushEvents.onPush = onPush
        app.inclusion.infra.egress.HearthPushEvents.onNewToken = onNewToken
    }

    /** Whether Hearth push still needs the token (Amendment Watch then keeps it when it turns off). */
    fun hearthPushInUse(on: Boolean) { app.inclusion.infra.egress.PushTokenUsers.hearth = on }

    /** Called when the Amendment Watch topic pings (a new trial list exists). */
    fun onBundlePing(listener: () -> Unit) { BundlePing.listener = listener }
}

/**
 * The trusted manifest keys, copied from packages/conformance/signing/keys.json at build time. Only
 * debug builds may run without one (release builds don't build without a key).
 */
private fun manifestVerifier(context: Context) = ManifestVerifier(
    keys = runCatching { parseTrustedKeys(context.assets.open("signing/keys.json").use { String(it.readBytes()) }) },
    allowUnsigned = BuildConfig.ALLOW_UNSIGNED_BUNDLE,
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
    val ledger = VaultLedger()
    val egress = Egress(context, app, ledger, publicAppUrl)
    val secure = SecureRandom()
    val config = RemoteConfigAdapter(egress.remote)
    egress.judgeCloudModel = { config.current().judgeCloudModel }
    val models = ModelRouter(egress.judge, OnDeviceModel(app, ledger, DEFAULT_JUDGE_CLOUD_MODEL), config)
    val webClientId = context.resources.getIdentifier("default_web_client_id", "string", context.packageName)
        .takeIf { it != 0 }?.let(context::getString)
    return Infra(
        auth = FirebaseAuthAdapter(context, webClientId),
        ledger = ledger,
        openVault = { owner -> KeystoreVault(context, owner) },
        trials = BundleTrials(context, egress.http, egress.bundles, manifestVerifier(context)),
        judge = models.judge,
        device = models.device,
        relay = FirestoreRelay(egress.store),
        reports = FirestoreReports(egress.store),
        config = config,
        medical = HealthConnectRecords(context, allowSyntheticHealthWrite),
        portal = egress.portal,
        telemetry = FunctionsTelemetry(egress.callables),
        pressure = FunctionsPressure(egress.callables, egress.store),
        push = TopicPush(egress.topics),
        ocr = PageReader(),
        random = { secure.nextDouble() },
        medicalPermissionContract = PermissionController.createRequestPermissionResultContract(),
        explainer = PublicExplainer(
            egress.explainer, ledger, deviceStatus = { models.device.availability() },
            cloudAllowed = { BuildConfig.ALLOW_CLOUD_EXPLAINER && config.cloudBackupEnabled() },
        ),
        resultsPortal = egress.resultsPortal,
        hearthMailbox = FirestoreMailbox(egress.firestore, ledger),
        directLinks = WebRtcLinks(context, ledger),
        hearthPushMessaging = FcmPushMessaging(context, ledger),
        hearthPushStore = FirestorePushStore(egress.firestore, ledger),
    )
}
