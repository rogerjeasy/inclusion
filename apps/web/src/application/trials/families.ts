// Trial families (TRI-08, contract C3): buildBundle marks near-duplicate trials (the same kind of
// treatment for the same cancer, overlapping phase) with a shared `family`. Lists collapse the
// members they show into one row that expands. Deterministic, and order-preserving: the family sits
// where its first member would, with its members in the list's own order.
import type { TrialFamily } from '../../domain';

export type FamilyRow<T> =
  | { readonly kind: 'single'; readonly item: T }
  | { readonly kind: 'family'; readonly family: TrialFamily; readonly items: readonly T[] };

export function groupFamilies<T>(
  items: readonly T[],
  familyOf: (item: T) => TrialFamily | undefined,
): FamilyRow<T>[] {
  const members = new Map<string, T[]>();
  for (const item of items) {
    const f = familyOf(item);
    if (f && f.size >= 2) members.set(f.id, [...(members.get(f.id) ?? []), item]);
  }
  const placed = new Set<string>();
  const rows: FamilyRow<T>[] = [];
  for (const item of items) {
    const f = familyOf(item);
    const group = f ? members.get(f.id) : undefined;
    // A family collapses only when this list shows at least two of its members.
    if (!f || !group || group.length < 2) {
      rows.push({ kind: 'single', item });
      continue;
    }
    if (placed.has(f.id)) continue;
    placed.add(f.id);
    rows.push({ kind: 'family', family: f, items: group });
  }
  return rows;
}
