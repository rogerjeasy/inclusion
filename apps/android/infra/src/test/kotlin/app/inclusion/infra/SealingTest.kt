package app.inclusion.infra

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class SealingTest {
    // Sealed by Web Crypto in Node (AES-GCM, 12-byte IV, AAD "brief:abc"): what the web viewer reads.
    private val key = "JthXGYZkL1OyWqpMZisPqjTXiKjpH_hTbpWrbEzuO50"
    private val iv = "KK7ctAthEQXrONmT"
    private val ct = "M4Gfwi44e3f67PxmdqvcIw_GPUOeBCbffvMfvnA4T0XRk4AAOqmI4A"

    @Test
    fun `opens what the web sealed, and seals what the web can open`() {
        val k = Sealing.fromB64url(key)
        assertEquals("""{"v":1,"note":"Grüße"}""", String(Sealing.unseal(k, Sealing.fromB64url(ct), Sealing.fromB64url(iv), "brief:abc")))
        val (c2, iv2) = Sealing.seal(k, "hello".toByteArray(), "answer:abc")
        assertEquals(12, iv2.size)
        assertEquals("hello", String(Sealing.unseal(k, c2, iv2, "answer:abc")))
    }

    @Test
    fun `a ciphertext can't be replayed under another brief`() {
        val k = Sealing.fromB64url(key)
        assertFailsWith<Exception> { Sealing.unseal(k, Sealing.fromB64url(ct), Sealing.fromB64url(iv), "brief:other") }
    }

    @Test
    fun `SDK errors become codes`() {
        assertEquals(app.inclusion.domain.engine.JudgeError.QUOTA, errorCode(RuntimeException("429 RESOURCE_EXHAUSTED")))
        assertEquals(app.inclusion.domain.engine.JudgeError.SDK, errorCode(RuntimeException("boom")))
    }
}
