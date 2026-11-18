import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CriteriaProgram1, Site } from '@inclusion/trials';
import { validateCriteriaProgram } from '@inclusion/schema/validate';
import { amendment, readSnapshot, sitesAdded, snapshotOf } from '../src/bundle/amend.js';

const template = JSON.parse(
  readFileSync(
    new URL('../../packages/conformance/fixtures/NCT99000001.json', import.meta.url),
    'utf8',
  ),
) as CriteriaProgram1;
const site = (facility: string, status: Site['status'] = 'RECRUITING'): Site => ({
  facility,
  city: 'Columbus',
  country: 'United States',
  lat: 40,
  lon: -83,
  status,
});

const program = (over: Partial<CriteriaProgram1> = {}): CriteriaProgram1 => ({
  ...template,
  lastUpdated: '2026-11-10',
  sites: [site('A')],
  ...over,
});

describe('sitesAdded', () => {
  it('counts recruiting sites that are new or reopened, not closures', () => {
    expect(sitesAdded([site('A')], [site('A'), site('B')])).toBe(1);
    expect(sitesAdded([site('A', 'NOT_YET_RECRUITING')], [site('A')])).toBe(1);
    expect(sitesAdded([site('A'), site('B')], [site('A', 'COMPLETED')])).toBe(0);
  });
});

describe('amendment', () => {
  it('has no diff the first time a trial ships, and remembers the version', () => {
    const a = amendment(undefined, program());
    expect(a).toEqual({ amended: false });
    expect(snapshotOf(program(), 7).shippedIn).toBe(7);
  });

  it('records a widened rule with its wording, the previous version and the change date', () => {
    const before = snapshotOf(program(), 7);
    const first = template.hard[0] as CriteriaProgram1['hard'][number] & { value?: unknown };
    const widened = {
      ...first,
      value: 99,
      span: 'a new wording',
    } as CriteriaProgram1['hard'][number];
    const next = program({ hard: [widened, ...template.hard.slice(1)], lastUpdated: '2026-12-09' });
    const a = amendment(before, next);
    expect(a.amended).toBe(true);
    expect(a.diff).toEqual({
      fromVersion: 7,
      changed: [first.id],
      changes: [
        {
          criterionId: first.id,
          kind: 'CHANGED',
          rule: 'HARD',
          before: first.span,
          after: 'a new wording',
        },
      ],
      sitesChanged: 0,
      changedOn: '2026-12-09',
    });
    // The program with its diff is still a valid criteria-program-1.
    expect(validateCriteriaProgram({ ...next, diff: a.diff }).ok).toBe(true);
  });

  it('reports a newly opened site as an amendment with no rule change', () => {
    const before = snapshotOf(program(), 7);
    const a = amendment(before, program({ sites: [site('A'), site('B')] }));
    expect(a.diff).toMatchObject({ fromVersion: 7, changed: [], changes: [], sitesChanged: 1 });
  });

  it('keeps the last amendment on later bundles until the trial changes again', () => {
    const v7 = snapshotOf(program(), 7);
    const opened = program({ sites: [site('A'), site('B')] });
    const v8 = amendment(v7, opened);
    const shipped8 = snapshotOf({ ...opened, ...(v8.diff ? { diff: v8.diff } : {}) }, 8);
    const v9 = amendment(shipped8, opened);
    expect(v9).toEqual({ amended: false, diff: v8.diff });
    expect(shipped8).toMatchObject({ shippedIn: 8, diff: v8.diff });
  });

  it('reads stored snapshots defensively', () => {
    const s = snapshotOf(program(), 7);
    expect(readSnapshot(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(readSnapshot({ hard: 'x' })).toBeUndefined();
    expect(readSnapshot(undefined)).toBeUndefined();
  });
});
