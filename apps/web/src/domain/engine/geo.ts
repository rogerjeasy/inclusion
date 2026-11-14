// Distance from the patient to trial sites, computed locally (architecture §9.3 step 1).
// Distances are rounded to 0.01 km before any comparison, so the TypeScript, Kotlin and Swift
// engines agree even where their trigonometry differs in the last bit.
import type { CriteriaProgram, LocationProfile } from './types';

/** IUGG mean Earth radius. */
const EARTH_RADIUS_KM = 6371.0088;

const rad = (deg: number): number => (deg * Math.PI) / 180;

export function roundKm(km: number): number {
  return Math.round(km * 100) / 100;
}

/** Great-circle (haversine) distance in km, rounded to 0.01 km. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return roundKm(2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a))));
}

export interface Reach {
  /** Any site is recruiting, anywhere. */
  readonly recruiting: boolean;
  /** Recruiting sites within the radius (all recruiting sites without a profile). */
  readonly sitesInRadius: number;
  readonly distanceKm: number | null;
  readonly nearestSite: number | null;
}

const validCoord = (lat: number, lon: number): boolean =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

export function reach(trial: CriteriaProgram, profile: LocationProfile | null): Reach {
  let recruiting = false;
  let sitesInRadius = 0;
  let distanceKm: number | null = null;
  let nearestSite: number | null = null;
  trial.sites.forEach((site, i) => {
    if (site.status !== 'RECRUITING') return;
    recruiting = true;
    if (profile === null) {
      sitesInRadius += 1;
      return;
    }
    if (!validCoord(site.lat, site.lon)) return;
    const d = haversineKm(profile.lat, profile.lon, site.lat, site.lon);
    if (d > profile.radiusKm) return;
    sitesInRadius += 1;
    if (distanceKm === null || d < distanceKm) {
      distanceKm = d;
      nearestSite = i;
    }
  });
  return { recruiting, sitesInRadius, distanceKm, nearestSite };
}
