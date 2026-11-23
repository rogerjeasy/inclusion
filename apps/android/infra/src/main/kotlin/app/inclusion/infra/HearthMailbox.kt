// Hearth (PRV-14): the in-memory circle mailbox (the demo's simulated laptop and the tests) and the
// ledger entry every mailbox write records first. The Firestore mailbox is in egress/CircleStore.kt.
package app.inclusion.infra

import app.inclusion.application.CircleMailboxPort
import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.MailItem
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.SealedBox
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

internal fun hearthPurposeOf(box: String) = when (box) {
    "hearthPair" -> LedgerPurpose.HEARTH_PAIRING
    "hearthInbox" -> LedgerPurpose.HEARTH_RELAY_REQUEST
    else -> LedgerPurpose.HEARTH_SYNC
}

internal fun hearthEntry(host: String, box: String, sealed: SealedBox, purpose: LedgerPurpose?) =
    // Direct-link signals carry keys, an SDP and addresses: nothing about the patient.
    NewLedgerEntry(host, purpose ?: hearthPurposeOf(box), (sealed.ct.size + sealed.iv.size).toLong(), 0, DataClass.ENCRYPTED, box != "hearthPair" && purpose != LedgerPurpose.HEARTH_DIRECT)

/** Both "devices" in one process: the demo's simulated family laptop, and the tests. */
class MemoryMailbox(private val ledger: LedgerPort? = null, override val host: String = "this device (demo)") : CircleMailboxPort {
    private val store = ConcurrentHashMap<String, ConcurrentHashMap<String, MailItem>>()
    private val watchers = CopyOnWriteArrayList<Triple<String, String?, (List<MailItem>) -> Unit>>()
    private fun path(c: String, b: String) = "$c/$b"
    private fun items(p: String, rk: String?) = store[p]?.values?.filter { rk == null || it.rk == rk }.orEmpty()
    private fun notify(p: String) = watchers.filter { it.first == p }.forEach { it.third(items(p, it.second)) }

    override suspend fun put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) {
        ledger?.append(hearthEntry(host, box, sealed, purpose))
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
