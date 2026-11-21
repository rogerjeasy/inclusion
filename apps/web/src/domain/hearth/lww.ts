// Last-writer-wins maps for the circle's shared state (Hearth). Each device writes its own
// document per kind; a reader merges every member's document field by field. The clock travels
// inside the ciphertext: `at` is a fixed-width ISO time (so text order is time order) and `by`
// (the writer's device id) breaks ties, so every device converges on the same value.

export interface LwwField<T> {
  /** null = removed (a tombstone, so a removal also wins over an older value). */
  readonly v: T | null;
  readonly at: string;
  readonly by: string;
}

export type LwwMap<T> = Readonly<Record<string, LwwField<T>>>;

/** a is newer than b: later time, then the larger device id. */
export function newer<T>(a: LwwField<T>, b: LwwField<T> | undefined): boolean {
  if (!b) return true;
  if (a.at !== b.at) return a.at > b.at;
  return a.by > b.by;
}

/** Merges maps field by field; the result does not depend on the order of `maps`. */
export function mergeLww<T>(...maps: readonly LwwMap<T>[]): LwwMap<T> {
  const out: Record<string, LwwField<T>> = {};
  for (const m of maps) {
    for (const [k, f] of Object.entries(m)) {
      if (newer(f, out[k])) out[k] = f;
    }
  }
  return out;
}

/** Sets one field, keeping its old time when the value did not change (stable for peers). */
export function lwwSet<T>(
  map: LwwMap<T>,
  key: string,
  v: T | null,
  at: string,
  by: string,
): LwwMap<T> {
  const cur = map[key];
  if (cur && cur.by === by && JSON.stringify(cur.v) === JSON.stringify(v)) return map;
  return { ...map, [key]: { v, at, by } };
}

/** The live values (tombstones dropped). */
export function lwwValues<T>(map: LwwMap<T>): Readonly<Record<string, T>> {
  const out: Record<string, T> = {};
  for (const [k, f] of Object.entries(map)) if (f.v !== null) out[k] = f.v;
  return out;
}

const ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
export const isLwwTime = (s: unknown): s is string => typeof s === 'string' && ISO_MS.test(s);
