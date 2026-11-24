package app.inclusion.infra

import app.inclusion.application.DataClass
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.VaultPort
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Mirror apps/web/src/infra/bundle/demoPackFetcher.test.ts. */
class DemoPackFetcherTest {
    private class Served(private val versions: Set<Int>) {
        val fetched = ArrayList<Int>()
        val fetch: suspend (Int) -> JsonElement? = { v -> fetched += v; if (v in versions) JsonPrimitive(v) else null }
    }

    @Test
    fun `uses this list's pack when it is published`() = runTest {
        val served = Served(setOf(6, 7))
        assertEquals(JsonPrimitive(7), DemoPackFetcher(served.fetch).get(7))
        assertEquals(listOf(7), served.fetched)
    }

    @Test
    fun `falls back to the newest earlier pack, and fetches each file once`() = runTest {
        val served = Served(setOf(5))
        val get = DemoPackFetcher(served.fetch)
        assertEquals(JsonPrimitive(5), get.get(7))
        assertEquals(JsonPrimitive(5), get.get(7))
        assertEquals(listOf(7, 6, 5), served.fetched)
    }

    @Test
    fun `gives up after a few lists`() = runTest {
        assertNull(DemoPackFetcher(Served(setOf(1)).fetch).get(9))
    }
}

class VaultLedgerTest {
    private class MemoryVault : VaultPort {
        val map = HashMap<String, JsonElement>()
        override suspend fun get(key: String) = map[key]
        override suspend fun set(key: String, value: JsonElement) { map[key] = value }
        override suspend fun delete(key: String) { map.remove(key) }
        override suspend fun wipe() = map.clear()
    }

    private fun entry(purpose: LedgerPurpose, dataClass: DataClass, patient: Boolean = false) = NewLedgerEntry("h", purpose, 0, 0, dataClass, patient)

    @Test
    fun `requests made before sign-in show in the next vault's ledger, patient data never moves`() = runTest {
        val ledger = VaultLedger()
        ledger.append(entry(LedgerPurpose.MODEL_DOWNLOAD, DataClass.PUBLIC))
        ledger.append(entry(LedgerPurpose.MODEL_CLOUD_BACKUP, DataClass.DEIDENTIFIED, patient = true))
        assertEquals(2, ledger.list().size, "both show while no one is signed in")
        val vault = MemoryVault()
        ledger.bind(vault)
        assertEquals(listOf(LedgerPurpose.MODEL_DOWNLOAD), ledger.list().map { it.purpose })
        assertTrue(vault.map.containsKey("ledger"), "written into the vault")
        // Carried once: another vault opens without them.
        val other = MemoryVault()
        ledger.bind(other)
        assertTrue(ledger.list().isEmpty())
        ledger.bind(vault)
        assertEquals(listOf(LedgerPurpose.MODEL_DOWNLOAD), ledger.list().map { it.purpose })
    }
}
