// Hearth capability mailboxes (PRV-14): circles/{128-bit id}/{box}/{doc} = { ct, iv, v, updatedAt,
// expireAt, rk? }, the same documents and rules as the web. Every write is ciphertext, recorded on
// the privacy ledger before it leaves; a memory mailbox serves the demo and the tests.
package app.inclusion.infra

import app.inclusion.application.CircleMailboxPort
import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.MailItem
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.SealedBox
import app.inclusion.domain.hearth.Envelope
import com.google.firebase.Timestamp
import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.tasks.await
import java.util.Date
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

private fun purposeOf(box: String) = when (box) {
    "hearthPair" -> LedgerPurpose.HEARTH_PAIRING
    "hearthInbox" -> LedgerPurpose.HEARTH_RELAY_REQUEST
    else -> LedgerPurpose.HEARTH_SYNC
}

private fun entry(host: String, box: String, sealed: SealedBox, purpose: LedgerPurpose?) =
    NewLedgerEntry(host, purpose ?: purposeOf(box), (sealed.ct.size + sealed.iv.size).toLong(), 0, DataClass.ENCRYPTED, box != "hearthPair")

class FirestoreMailbox(private val db: FirebaseFirestore, private val ledger: LedgerPort) : CircleMailboxPort {
    override val host = "firestore.googleapis.com"
    private fun col(circle: String, box: String) = db.collection("circles").document(circle).collection(box)

    override suspend fun put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) {
        ledger.append(entry(host, box, sealed, purpose))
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

/** Both "devices" in one process: the demo's simulated family laptop, and the tests. */
class MemoryMailbox(private val ledger: LedgerPort? = null, override val host: String = "this device (demo)") : CircleMailboxPort {
    private val store = ConcurrentHashMap<String, ConcurrentHashMap<String, MailItem>>()
    private val watchers = CopyOnWriteArrayList<Triple<String, String?, (List<MailItem>) -> Unit>>()
    private fun path(c: String, b: String) = "$c/$b"
    private fun items(p: String, rk: String?) = store[p]?.values?.filter { rk == null || it.rk == rk }.orEmpty()
    private fun notify(p: String) = watchers.filter { it.first == p }.forEach { it.third(items(p, it.second)) }

    override suspend fun put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) {
        ledger?.append(entry(host, box, sealed, purpose))
        store.getOrPut(path(circle, box)) { ConcurrentHashMap() }[id] = MailItem(id, sealed, v, rk)
        notify(path(circle, box))
    }

    override suspend fun get(circle: String, box: String, id: String) = store[path(circle, box)]?.get(id)
    override suspend fun list(circle: String, box: String, rk: String?) = items(path(circle, box), rk)
    override suspend fun remove(circle: String, box: String, id: String) {
        if (store[path(circle, box)]?.remove(id) != null) notify(path(circle, box))
    }

    override fun watch(circle: String, box: String, rk: String?, onItems: (List<MailItem>) -> Unit): () -> Unit {
        val w = Triple(path(circle, box), rk, onItems)
        watchers += w
        onItems(items(w.first, rk))
        return { watchers.remove(w) }
    }
}
