// The Hearth pairing QR on Android: the join link it draws is one the scanner (and the web) reads
// back to the same pairing code, from a camera-like luminance frame.
package app.inclusion

import app.inclusion.domain.hearth.Pairing
import app.inclusion.ui.HearthQr
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class HearthQrTest {
    /** Renders the QR modules into a grey frame (as a camera's Y plane), [scale] pixels each. */
    private fun frame(text: String, scale: Int = 4, pad: Int = 2): Triple<ByteArray, Int, Int> {
        val m = HearthQr.matrix(text)
        val w = (m.width + pad * 2) * scale
        val h = (m.height + pad * 2) * scale
        val luma = ByteArray(w * h) { 0xE0.toByte() }
        for (y in 0 until m.height) for (x in 0 until m.width) if (m[x, y]) {
            for (dy in 0 until scale) for (dx in 0 until scale) luma[((y + pad) * scale + dy) * w + (x + pad) * scale + dx] = 0x10
        }
        return Triple(luma, w, h)
    }

    @Test
    fun `the drawn join link scans back to the pairing code`() {
        val code = "K7Q29MXAB3ZD4WTC"
        val link = Pairing.joinLink(BuildConfig.PUBLIC_APP_URL, code)
        assertEquals("${BuildConfig.PUBLIC_APP_URL}/circle/join#code=$code", link)
        val (luma, w, h) = frame(link)
        assertEquals(code, HearthQr.decode(luma, w, w, h))
    }

    @Test
    fun `a QR code that is not a pairing code is ignored`() {
        val (luma, w, h) = frame("https://example.com/menu")
        assertNull(HearthQr.decode(luma, w, w, h))
        assertNull(HearthQr.decode(ByteArray(64 * 64) { 0x7F }, 64, 64, 64))
    }
}
