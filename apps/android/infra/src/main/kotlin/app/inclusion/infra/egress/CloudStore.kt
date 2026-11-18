// Firestore, both halves. BundleCache is local only: the bundle bytes the device already verified
// are loaded into Firestore's offline cache and read back with Source.CACHE (patients never query
// Firestore for trials, ADR-03). CloudStore writes and reads the few remote documents the app
// uses, each with a typed payload: sealed briefs and answers (ciphertext only), problem reports
// about public trial data, and the public Pressure Map totals.
package app.inclusion.infra.egress

import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.ReportCategory
import com.google.firebase.Timestamp
import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import kotlinx.coroutines.tasks.await
import java.util.Date

/** Ciphertext sealed on this device with AES-GCM (or read back from the relay). */
class SealedRecord internal constructor(val ct: ByteArray, val iv: ByteArray)

/** A problem report: public trial data and the person's optional comment (OPS-02). */
class PublicReport private constructor(val nctId: String, val category: ReportCategory, val comment: String?) {
    companion object {
        private val NCT = Regex("^NCT[0-9]{8}$")

        fun of(nctId: String, category: ReportCategory, comment: String?): PublicReport {
            require(NCT.matches(nctId)) { "not an NCT id" }
            return PublicReport(nctId, category, comment?.trim()?.takeIf { it.isNotEmpty() }?.take(500))
        }
    }
}

class BundleCache(private val db: FirebaseFirestore) {
    suspend fun load(bytes: ByteArray) {
        db.loadBundle(bytes).await()
    }

    /** The `program` field of every document in the named query, from the local cache only. */
    suspend fun programs(namedQuery: String): List<Any?> {
        val q = db.getNamedQuery(namedQuery).await() ?: return emptyList()
        return q.get(Source.CACHE).await().documents.map { it.data?.get("program") }
    }
}

class CloudStore(private val db: FirebaseFirestore, private val ledger: LedgerPort) {
    /** briefs/{id} = { ct, iv, v, createdAt, expireAt }: ciphertext only (CARE-02). */
    suspend fun putBrief(id: String, sealed: SealedRecord, expires: Date) {
        ledger.record(NewLedgerEntry(Hosts.FIRESTORE, LedgerPurpose.BRIEF_UPLOAD, sealed.ct.size + sealed.iv.size.toLong(), 0, DataClass.ENCRYPTED, true))
        db.collection("briefs").document(id).set(
            mapOf("ct" to Blob.fromBytes(sealed.ct), "iv" to Blob.fromBytes(sealed.iv), "v" to 1, "createdAt" to FieldValue.serverTimestamp(), "expireAt" to Timestamp(expires)),
        ).await()
    }

    /** Every sealed answer the care team sent for one brief (still ciphertext). */
    suspend fun briefAnswers(id: String): List<SealedRecord> {
        ledger.record(NewLedgerEntry(Hosts.FIRESTORE, LedgerPurpose.BRIEF_ANSWERS, 0, 0, DataClass.ENCRYPTED, false))
        val snap = db.collection("briefs").document(id).collection("answers").get().await()
        return snap.documents.mapNotNull { d ->
            val ct = d.getBlob("ct")?.toBytes() ?: return@mapNotNull null
            val iv = d.getBlob("iv")?.toBytes() ?: return@mapNotNull null
            SealedRecord(ct, iv)
        }
    }

    /** Report a problem: public trial data only (the security rules accept nothing else). */
    suspend fun addProblemReport(r: PublicReport) {
        val doc = buildMap<String, Any> {
            put("nctId", r.nctId)
            put("category", r.category.name)
            r.comment?.let { put("comment", it) }
            put("createdAt", FieldValue.serverTimestamp())
        }
        ledger.record(NewLedgerEntry(Hosts.FIRESTORE, LedgerPurpose.PROBLEM_REPORT, doc.toString().length.toLong(), 0, DataClass.PUBLIC, false))
        db.collection("problemReports").add(doc).await()
    }

    /** pressure/{method}.counts: the public Pressure Map totals, the same for everyone. */
    suspend fun pressureTotals(method: String): Map<String, Int>? {
        ledger.record(NewLedgerEntry(Hosts.FIRESTORE, LedgerPurpose.PRESSURE_MAP, 0, 0, DataClass.PUBLIC, false))
        return runCatching {
            val counts = db.collection("pressure").document(method).get().await().get("counts") as? Map<*, *> ?: return@runCatching emptyMap()
            counts.entries.mapNotNull { (k, v) -> (v as? Number)?.let { k.toString() to it.toInt() } }.toMap()
        }.getOrNull()
    }
}
