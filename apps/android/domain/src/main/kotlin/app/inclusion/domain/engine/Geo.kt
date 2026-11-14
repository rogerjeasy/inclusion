// Distance from the patient to trial sites, computed locally (architecture §9.3 step 1).
// Distances are rounded to 0.01 km before any comparison, so the TypeScript, Kotlin and Swift
// engines agree even where their trigonometry differs in the last bit. StrictMath is fdlibm,
// the same family V8 uses for Math.sin/cos/asin. See geo.ts.
package app.inclusion.domain.engine

import kotlin.math.abs
import kotlin.math.min

/** IUGG mean Earth radius. */
private const val EARTH_RADIUS_KM = 6371.0088

private fun rad(deg: Double): Double = (deg * Math.PI) / 180

fun roundKm(km: Double): Double = jsRound(km * 100) / 100

/** Great-circle (haversine) distance in km, rounded to 0.01 km. */
fun haversineKm(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
    val sLat = StrictMath.sin(rad(lat2 - lat1) / 2)
    val sLon = StrictMath.sin(rad(lon2 - lon1) / 2)
    val a = sLat * sLat + StrictMath.cos(rad(lat1)) * StrictMath.cos(rad(lat2)) * (sLon * sLon)
    return roundKm(2 * EARTH_RADIUS_KM * StrictMath.asin(min(1.0, StrictMath.sqrt(a))))
}

data class Reach(
    /** Any site is recruiting, anywhere. */
    val recruiting: Boolean,
    /** Recruiting sites within the radius (all recruiting sites without a profile). */
    val sitesInRadius: Int,
    val distanceKm: Double?,
    val nearestSite: Int?,
)

private fun validCoord(lat: Double, lon: Double): Boolean =
    lat.isFinite() && lon.isFinite() && abs(lat) <= 90 && abs(lon) <= 180

fun reach(trial: CriteriaProgram, profile: LocationProfile?): Reach {
    var recruiting = false
    var sitesInRadius = 0
    var distanceKm: Double? = null
    var nearestSite: Int? = null
    trial.sites.forEachIndexed { i, site ->
        if (site.status != SiteStatus.RECRUITING) return@forEachIndexed
        recruiting = true
        if (profile == null) {
            sitesInRadius += 1
            return@forEachIndexed
        }
        if (!validCoord(site.lat, site.lon)) return@forEachIndexed
        val d = haversineKm(profile.lat, profile.lon, site.lat, site.lon)
        if (d > profile.radiusKm) return@forEachIndexed
        sitesInRadius += 1
        val best = distanceKm
        if (best == null || d < best) {
            distanceKm = d
            nearestSite = i
        }
    }
    return Reach(recruiting, sitesInRadius, distanceKm, nearestSite)
}
