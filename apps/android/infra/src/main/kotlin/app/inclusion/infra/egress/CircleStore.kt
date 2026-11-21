// Hearth capability mailboxes on Firestore (PRV-14): circles/{128-bit id}/{box}/{doc} = { ct, iv, v,
// updatedAt, expireAt, rk? }, the same documents and rules as the web. Every write is ciphertext,
// recorded on the privacy ledger before it leaves.
package app.inclusion.infra.egress

import app.inclusion.application.CircleMailboxPort
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.MailItem
import app.inclusion.application.SealedBox
import app.inclusion.domain.hearth.Envelope
import com.google.firebase.Timestamp
import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.tasks.await
import java.util.Date

class FirestoreMailbox(private val db: FirebaseFirestore, private val ledger: LedgerPort) : CircleMailboxPort {
    override val host = "firestore.googleapis.com"
    private fun col(circle: String, box: String) = db.collection("circles").document(circle).collection(box)

    override suspend fun put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) {
        ledger.append(app.inclusion.infra.hearthEntry(host, box, sealed, purpose))
        val ttl = (Envelope.BOX_TTL_HOURS[box] ?: 1) * 3_600_000L - 60_000
        val doc = buildMap<String, Any> {
            put("ct", Blob.fromBytes(sealed.ct)); put("iv", Blob.fromBytes(sealed.iv)); put("v", v)
            put("updatedAt", FieldValue.serverTimestamp()); put("expireAt", Timestamp(Date(System.currentTimeMillis() + ttl)))
            if (rk != null) put("rk", rk)
        }
        col(circle, box).document(id).set(doc).await()
    }

    private fun item(id: String, data: Map<String, Any?>?): MailItem? {
        val ct = (data?.get("ct") as? Blob)?.toBytes() ?: return null
        val iv = (data["iv"] as? Blob)?.toBytes() ?: return null
        val v = (data["v"] as? Number)?.toInt() ?: return null
        return MailItem(id, SealedBox(ct, iv), v, data["rk"] as? String)
    }

    override suspend fun get(circle: String, box: String, id: String): MailItem? =
        runCatching { col(circle, box).document(id).get().await().let { item(it.id, it.data) } }.getOrNull()

    override suspend fun list(circle: String, box: String, rk: String?): List<MailItem> = runCatching {
        val q = if (rk == null) col(circle, box) else col(circle, box).whereEqualTo("rk", rk)
        q.get().await().documents.mapNotNull { item(it.id, it.data) }
    }.getOrDefault(emptyList())

    override suspend fun remove(circle: String, box: String, id: String) {
        runCatching { col(circle, box).document(id).delete().await() }
    }

    override fun watch(circle: String, box: String, rk: String?, onItems: (List<MailItem>) -> Unit): () -> Unit {
        val q = if (rk == null) col(circle, box) else col(circle, box).whereEqualTo("rk", rk)
        val reg = q.addSnapshotListener { snap, err ->
            if (err != null || snap == null) return@addSnapshotListener onItems(emptyList())
            onItems(snap.documents.mapNotNull { item(it.id, it.data) })
        }
        return { reg.remove() }
    }
}
