// Hearth: the patient's switches for what the circle sees. One covers facts, results and the
// screening summary, the other Daily Pulse; both are on by default. Turning one off withdraws what
// was already shared (a tombstone per value, sealed like any write) and tells the circle, in the
// circle document, so a caregiver says "Rosa isn't sharing this right now" instead of an empty
// list. Turning it back on lets the usual sharing publish everything again. Alerts ("may need a
// call") are never covered: a red flag always reaches the circle.
import { lwwValues, type DocKind, type LwwMap, type SharingKey } from '../../domain';
import type { HearthMembership } from './state';

export type ShareKind = 'records' | 'pulse';
export const SHARE_KINDS: readonly ShareKind[] = ['records', 'pulse'];

/** The documents each switch covers. */
export const SHARE_DOCS: Readonly<Record<ShareKind, readonly DocKind[]>> = {
  records: ['facts', 'results', 'screening'],
  pulse: ['pulse'],
};

/** The circle document's field for each switch. */
export const SHARE_FIELD: Readonly<Record<ShareKind, SharingKey>> = {
  records: 'shareRecords',
  pulse: 'sharePulse',
};

export type CircleSharing = Readonly<Record<ShareKind, boolean>>;

/** What the patient shares, as the circle document says (a missing switch means on). */
export function circleSharing(circle: LwwMap<unknown> | undefined): CircleSharing {
  return {
    records: circle?.[SHARE_FIELD.records]?.v !== false,
    pulse: circle?.[SHARE_FIELD.pulse]?.v !== false,
  };
}

/** This device's own switches. */
export const ownSharing = (m: HearthMembership): CircleSharing => ({
  records: m.settings.share,
  pulse: m.settings.sharePulse,
});

export interface SharingWrite {
  readonly kind: DocKind;
  readonly fields: Readonly<Record<string, boolean | null>>;
}

/**
 * What the patient's device publishes so the circle matches its switches: first a changed switch
 * in the circle document, then, for a switch that is off, a tombstone for every value it still
 * shares. Empty when everything already matches, and always for a caregiver or a viewer.
 */
export function sharingWrites(m: HearthMembership): SharingWrite[] {
  if (m.keys.role !== 'owner') return [];
  const want = ownSharing(m);
  const out: SharingWrite[] = [];
  const switches: Record<string, boolean> = {};
  for (const k of SHARE_KINDS) {
    const said = m.own.circle?.[SHARE_FIELD[k]]?.v;
    if ((said ?? true) !== want[k]) switches[SHARE_FIELD[k]] = want[k];
  }
  if (Object.keys(switches).length > 0) out.push({ kind: 'circle', fields: switches });
  for (const k of SHARE_KINDS) {
    if (want[k]) continue;
    for (const kind of SHARE_DOCS[k]) {
      const live = Object.keys(lwwValues(m.own[kind] ?? {}));
      if (live.length > 0)
        out.push({ kind, fields: Object.fromEntries(live.map((id) => [id, null])) });
    }
  }
  return out;
}
