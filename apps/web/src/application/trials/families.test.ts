import { describe, expect, it } from 'vitest';
import type { TrialFamily } from '../../domain';
import { groupFamilies } from './families';

const fam = (id: string, size = 3): TrialFamily => ({ id, label: `Family ${id}`, size });
type Item = { id: string; family?: TrialFamily };
const rows = (items: Item[]) =>
  groupFamilies(items, (i) => i.family).map((r) =>
    r.kind === 'single' ? r.item.id : `[${r.items.map((i) => i.id).join(',')}]`,
  );

describe('trial families (TRI-08)', () => {
  it('collapses members into one row where the first member was, keeping the order', () => {
    const a = fam('a');
    expect(
      rows([{ id: '1' }, { id: '2', family: a }, { id: '3' }, { id: '4', family: a }]),
    ).toEqual(['1', '[2,4]', '3']);
  });

  it('keeps a lone member of a family as a plain row', () => {
    expect(rows([{ id: '1', family: fam('a') }, { id: '2' }])).toEqual(['1', '2']);
  });

  it('ignores a family of one, and keeps families apart', () => {
    expect(
      rows([
        { id: '1', family: fam('a', 1) },
        { id: '2', family: fam('a', 1) },
        { id: '3', family: fam('b') },
        { id: '4', family: fam('c') },
        { id: '5', family: fam('b') },
        { id: '6', family: fam('c') },
      ]),
    ).toEqual(['1', '2', '[3,5]', '[4,6]']);
  });

  it('is empty for an empty list', () => {
    expect(groupFamilies([], () => undefined)).toEqual([]);
  });
});
