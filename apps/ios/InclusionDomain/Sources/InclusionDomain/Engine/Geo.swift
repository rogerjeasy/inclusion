// Distance from the patient to trial sites, computed locally (architecture §9.3 step 1).
// Distances are rounded to 0.01 km before any comparison, so the TypeScript, Kotlin and Swift
// engines agree even where their trigonometry differs in the last bit.
import Foundation

/// IUGG mean Earth radius.
let earthRadiusKm = 6371.0088

private func rad(_ deg: Double) -> Double {
    deg * Double.pi / 180
}

public func roundKm(_ km: Double) -> Double {
    jsRound(km * 100) / 100
}

/// Great-circle (haversine) distance in km, rounded to 0.01 km.
public func haversineKm(_ lat1: Double, _ lon1: Double, _ lat2: Double, _ lon2: Double) -> Double {
    let dLat = rad(lat2 - lat1)
    let dLon = rad(lon2 - lon1)
    let s1 = sin(dLat / 2)
    let s2 = sin(dLon / 2)
    let a = s1 * s1 + cos(rad(lat1)) * cos(rad(lat2)) * (s2 * s2)
    return roundKm(2 * earthRadiusKm * asin(min(1, sqrt(a))))
}

public struct Reach: Sendable, Equatable {
    /// Any site is recruiting, anywhere.
    public let recruiting: Bool
    /// Recruiting sites within the radius (all recruiting sites without a profile).
    public let sitesInRadius: Int
    public let distanceKm: Double?
    public let nearestSite: Int?
}

private func validCoord(_ lat: Double?, _ lon: Double?) -> (Double, Double)? {
    guard let lat, let lon, lat.isFinite, lon.isFinite, abs(lat) <= 90, abs(lon) <= 180 else { return nil }
    return (lat, lon)
}

public func reach(_ trial: CriteriaProgram, _ profile: LocationProfile?) -> Reach {
    var recruiting = false
    var sitesInRadius = 0
    var distanceKm: Double?
    var nearestSite: Int?
    for (i, site) in trial.sites.enumerated() where site.status.isRecruiting {
        recruiting = true
        guard let profile else {
            sitesInRadius += 1
            continue
        }
        guard let (lat, lon) = validCoord(site.lat, site.lon) else { continue }
        let d = haversineKm(profile.lat, profile.lon, lat, lon)
        if d > profile.radiusKm { continue }
        sitesInRadius += 1
        if distanceKm.map({ d < $0 }) ?? true {
            distanceKm = d
            nearestSite = i
        }
    }
    return Reach(recruiting: recruiting, sitesInRadius: sitesInRadius, distanceKm: distanceKm, nearestSite: nearestSite)
}
