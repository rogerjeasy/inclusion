// Vault (PRV-09): every record sealed with AES-256-GCM by a Tink keyset that is itself encrypted by
// a key in the Android Keystore, so a copied file is ciphertext only. One vault per user or demo
// instance. Panic Wipe deletes the key first, then the records: a partial wipe leaves nothing
// readable. The privacy ledger lives inside the vault of whoever is signed in.
package app.inclusion.infra

import android.content.Context
import app.inclusion.application.BindableLedger
import app.inclusion.application.DataClass
import app.inclusion.application.LedgerEntry
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.VaultPort
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.RegistryConfiguration
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.integration.android.AndroidKeysetManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.File
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID

private const val MASTER_KEY = "android-keystore://inclusion_vault_master"
private const val PREFS = "inclusion_vault_keysets"

/** A file name for an owner id that never reveals it and is always a valid path segment. */
private fun slug(owner: String): String =
    MessageDigest.getInstance("SHA-256").digest(owner.toByteArray()).joinToString("") { "%02x".format(it) }.take(32)

class KeystoreVault(private val context: Context, owner: String) : VaultPort {
    private val name = "vault_${slug(owner)}"
    private val dir = File(context.noBackupFilesDir, name)
    private val lock = Mutex()
    private var aead: Aead? = null

    private fun aead(): Aead = aead ?: run {
        AeadConfig.register()
        AndroidKeysetManager.Builder()
            .withSharedPref(context, name, PREFS)
            .withKeyTemplate(KeyTemplates.get("AES256_GCM"))
            .withMasterKeyUri(MASTER_KEY)
            .build()
            .keysetHandle
            .getPrimitive(RegistryConfiguration.get(), Aead::class.java)
            .also { aead = it }
    }

    private fun file(key: String) = File(dir, "${slug(key)}.bin")

    override suspend fun get(key: String): JsonElement? = withContext(Dispatchers.IO) {
        lock.withLock {
            val f = file(key)
            if (!f.exists()) return@withLock null
            // Wrong key (after a wipe) or tampering: treat as absent, never as data.
            runCatching { Json.parseToJsonElement(String(aead().decrypt(f.readBytes(), key.toByteArray()), Charsets.UTF_8)) }.getOrNull()
        }
    }

    override suspend fun set(key: String, value: JsonElement) = withContext(Dispatchers.IO) {
        lock.withLock {
            dir.mkdirs()
            val tmp = File(dir, "${slug(key)}.tmp")
            tmp.writeBytes(aead().encrypt(value.toString().toByteArray(Charsets.UTF_8), key.toByteArray()))
            tmp.renameTo(file(key))
            Unit
        }
    }

    override suspend fun delete(key: String) = withContext(Dispatchers.IO) { lock.withLock { file(key).delete(); Unit } }

    override suspend fun wipe() = withContext(Dispatchers.IO) {
        lock.withLock {
            // The key first: without it, any record left behind is unreadable.
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(name).commit()
            aead = null
            dir.deleteRecursively()
            Unit
        }
    }
}

/**
 * The privacy ledger, append-only, inside the current vault. Requests made while no one is signed
 * in (start-up: Remote Config, the trial list, the on-device model download) carry no patient data;
 * they are kept and written into the next vault that opens, so they still show in its ledger.
 */
class VaultLedger : BindableLedger {
    private val lock = Mutex()
    private var vault: VaultPort? = null
    private var entries: List<LedgerEntry> = emptyList()
    /** Appended while no vault was bound (and carrying no patient data), waiting for the next one. */
    private var unbound: List<LedgerEntry> = emptyList()
    private val listeners = mutableListOf<() -> Unit>()

    override suspend fun bind(vault: VaultPort?) {
        lock.withLock {
            this.vault = vault
            val stored = (vault?.get(KEY) as? JsonArray).orEmpty().mapNotNull(::decode)
            if (vault != null && unbound.isNotEmpty()) {
                entries = (stored + unbound).takeLast(MAX)
                unbound = emptyList()
                vault.set(KEY, JsonArray(entries.map(::encode)))
            } else {
                entries = if (vault == null) unbound else stored
            }
        }
        notifyListeners()
    }

    override suspend fun append(entry: NewLedgerEntry) {
        lock.withLock {
            val e = LedgerEntry(UUID.randomUUID().toString(), Instant.now().toString(), entry.host, entry.purpose, entry.bytesOut, entry.bytesIn, entry.dataClass, entry.carriesPatientData)
            entries = (entries + e).takeLast(MAX)
            val v = vault
            // Only what carries no patient data may move into another vault's ledger.
            if (v == null) { if (!e.carriesPatientData) unbound = (unbound + e).takeLast(MAX) } else v.set(KEY, JsonArray(entries.map(::encode)))
        }
        notifyListeners()
    }

    override suspend fun list(): List<LedgerEntry> = lock.withLock { entries.reversed() }

    override fun subscribe(listener: () -> Unit): () -> Unit {
        synchronized(listeners) { listeners += listener }
        return { synchronized(listeners) { listeners -= listener } }
    }

    private fun notifyListeners() = synchronized(listeners) { listeners.toList() }.forEach { it() }

    private fun encode(e: LedgerEntry) = buildJsonObject {
        put("id", e.id); put("at", e.at); put("host", e.host); put("purpose", e.purpose.name)
        put("bytesOut", e.bytesOut); put("bytesIn", e.bytesIn); put("dataClass", e.dataClass.name); put("carriesPatientData", e.carriesPatientData)
    }

    private fun decode(j: JsonElement): LedgerEntry? = runCatching {
        val o = j as JsonObject
        fun s(k: String) = (o.getValue(k) as JsonPrimitive).content
        LedgerEntry(s("id"), s("at"), s("host"), LedgerPurpose.valueOf(s("purpose")), s("bytesOut").toLong(), s("bytesIn").toLong(), DataClass.valueOf(s("dataClass")), s("carriesPatientData") == "true")
    }.getOrNull()

    private companion object {
        const val KEY = "ledger"
        const val MAX = 2000
    }
}
