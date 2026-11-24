// The egress module (PRV-05): the only code on Android that may use a network-capable SDK or API.
// Every request that leaves the device is written to the privacy ledger first, and every gateway
// takes a typed payload that can only be built from public data, the de-identified summary or
// ciphertext sealed on this device. None accepts Phi, the wrapper for health data, so a patient's
// records can't reach the network by accident; EgressSweepTest fails the build if any network API
// is used outside this package.
package app.inclusion.infra.egress

import android.content.Context
import app.inclusion.application.DEFAULT_JUDGE_CLOUD_MODEL
import app.inclusion.application.LedgerPort
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.Phi
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.firestoreSettings
import com.google.firebase.firestore.persistentCacheSettings

/** Firebase hosts, as the ledger shows them. */
object Hosts {
    const val FIRESTORE = "firestore.googleapis.com"
    const val AI_LOGIC = "firebasevertexai.googleapis.com"
    const val REMOTE_CONFIG = "firebaseremoteconfig.googleapis.com"
    const val FUNCTIONS = "us-central1-cloudfunctions.net"
    const val MESSAGING = "fcm.googleapis.com"
    const val THIS_DEVICE = "this device"
    const val AI_CORE = "AICore (model download)"
}

/** Ledger first, then the request: a request that fails still shows in the ledger. */
internal suspend fun LedgerPort.record(entry: NewLedgerEntry) = append(entry)

class Egress(context: Context, app: FirebaseApp, val ledger: LedgerPort, publicAppUrl: String) {
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(app).apply {
        firestoreSettings = firestoreSettings { setLocalCacheSettings(persistentCacheSettings {}) }
    }

    /** Public, identical-for-everyone downloads from the web app's origin (trial list, demo pack). */
    val http = PublicHttp(ledger, publicAppUrl, UrlConnectionTransport)

    /** The trial bundle in Firestore's local cache: loading and reading it are local, never network. */
    val bundles = BundleCache(db)

    /** Firestore documents: sealed briefs and answers, problem reports, public Pressure Map totals. */
    val store = CloudStore(db, ledger)
    /** Hearth circle mailboxes (ciphertext only; each write is ledgered by the mailbox). */
    val firestore: FirebaseFirestore get() = db

    /** Cloud Functions callables (content-free counters, the randomized Pressure Map word). */
    val callables = Callables(app, ledger)

    /** Remote Config: one fetch of the template everyone gets. */
    val remote = RemoteValues(app, ledger)

    /** Cloud Messaging: the one topic every device shares (Amendment Watch). */
    val topics = Topics(context, ledger)

    /** Patient-portal connect (REC-03): the patient's own records, from their portal to this device. */
    val portal = SmartPortal(ledger)

    /** The judge's cloud model id; the composition root points it at Remote Config. */
    var judgeCloudModel: () -> String = { DEFAULT_JUDGE_CLOUD_MODEL }

    /** Firebase AI Logic for the judge (may use the cloud, with consent, for the summary only). */
    val judge = AiLogicGateway(app, ledger) { judgeCloudModel() }

    /** Results Before the Call: the portal re-pull (refresh token) and the public test explainer. */
    val resultsPortal = ResultsPortal(ledger)
    val explainer = ExplainerGateway(app)

    /** Health data never leaves the device: handing Phi to the egress module doesn't compile. */
    @Deprecated("Health data never leaves the device (PRV-05). Seal it first or keep it on the device.", level = DeprecationLevel.ERROR)
    fun send(@Suppress("UNUSED_PARAMETER") data: Phi<*>): Nothing = error("Health data never leaves the device")
}
