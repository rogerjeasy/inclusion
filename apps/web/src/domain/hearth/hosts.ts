// Which family device answers a relayed judge batch (Hearth, PRV-14). Pure and conformance-checked
// (packages/conformance/hearth/hosts.json), the same on web, Android and iOS:
//   - only an owner or caregiver in the verified roster can host (a viewer gets alerts only and
//     must never receive a judge batch);
//   - its capability note must be recent (at most HOST_FRESH_MS old) and not from the future
//     (at most HOST_SKEW_MS ahead, so a skewed or forged clock can't pin a host for good);
//   - times are compared as instants; the newest note wins, then the larger device id.

export const HOST_FRESH_MS = 15 * 60_000;
export const HOST_SKEW_MS = 5 * 60_000;

export interface HostCandidate {
  readonly deviceId: string;
  /** The role the owner-signed roster gives this device. */
  readonly role: 'owner' | 'caregiver' | 'viewer';
  readonly canHost: boolean;
  /** When its capability note was written (ISO time). */
  readonly at: string;
}

export function selectHost(
  candidates: readonly HostCandidate[],
  self: string,
  nowMs: number,
): string | null {
  let best: { id: string; t: number } | null = null;
  for (const c of candidates) {
    if (c.deviceId === self || !c.canHost) continue;
    if (c.role !== 'owner' && c.role !== 'caregiver') continue;
    const t = Date.parse(c.at);
    if (!Number.isFinite(t) || t > nowMs + HOST_SKEW_MS || nowMs - t > HOST_FRESH_MS) continue;
    if (!best || t > best.t || (t === best.t && c.deviceId > best.id)) best = { id: c.deviceId, t };
  }
  return best?.id ?? null;
}
