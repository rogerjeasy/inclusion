// Offline US ZIP → centroid lookup (mirror apps/web/src/records/geo/zip.ts). The ZIP never leaves
// the device. Data: packages/conformance/records/zip-centroids.txt, fixed-width 11-char records
// sorted by ZIP: 5 digits, then base-36 (lat*100+9000) and base-36 (lon*100+18000).
package app.inclusion.records

data class LatLon(val lat: Double, val lon: Double)

private val ZIP_INPUT = Regex("""^(\d{5})(?:-\d{4})?$""")
private val ZIP5 = Regex("""^\d{5}$""")

/** Accepts "43210", "43210-1234" or " 43210 "; returns the 5-digit ZIP or null. */
fun normalizeZip(input: String): String? = ZIP_INPUT.find(input.trim())?.groupValues?.get(1)

class ZipIndex(private val data: String) {
    init {
        require(data.length % RECORD == 0) { "ZIP data length ${data.length} is not a multiple of $RECORD" }
    }

    val size: Int = data.length / RECORD

    /** Centroid of a 5-digit ZIP (ZCTA), or null when unknown. O(log n). */
    fun lookup(zip5: String): LatLon? {
        if (!ZIP5.matches(zip5)) return null
        var lo = 0
        var hi = size - 1
        while (lo <= hi) {
            val mid = (lo + hi) ushr 1
            val at = mid * RECORD
            val c = data.substring(at, at + 5).compareTo(zip5)
            when {
                c == 0 -> return LatLon(coord(at + 5, 9000), coord(at + 8, 18000))
                c < 0 -> lo = mid + 1
                else -> hi = mid - 1
            }
        }
        return null
    }

    private fun coord(at: Int, offset: Int): Double = (data.substring(at, at + 3).toInt(36) - offset) / 100.0

    private companion object { const val RECORD = 11 }
}
