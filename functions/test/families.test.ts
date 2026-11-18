import { describe, expect, it } from 'vitest';
import {
  familyKey,
  groupFamilies,
  normalizeDrugName,
  type FamilyInput,
} from '../src/bundle/families.js';

const trial = (
  nctId: string,
  interventions: FamilyInput['interventions'],
  phase: string[] = ['PHASE3'],
  scope: string[] = ['NSCLC'],
): FamilyInput => ({ nctId, interventions, phase, scope });
const drug = (name: string, type = 'DRUG') => ({ name, type });

describe('familyKey', () => {
  it('keys on drug classes from the drug table, ignoring comparators and non-drug arms', () => {
    const a = familyKey(
      trial('NCT00000001', [
        drug('Pembrolizumab'),
        drug('Carboplatin'),
        drug('Placebo'),
        drug('CT scan', 'DIAGNOSTIC_TEST'),
      ]),
    );
    const b = familyKey(
      trial('NCT00000002', [drug('Keytruda 200 mg IV', 'BIOLOGICAL'), drug('cisplatin')]),
    );
    expect(a?.key).toBe('NSCLC|class:PD1_PDL1_INHIBITOR+class:PLATINUM');
    expect(b?.key).toBe(a?.key);
    expect(a?.labels).toEqual(['Immunotherapy (PD-1 or PD-L1)', 'Platinum chemotherapy']);
  });

  it('keys an unknown investigational drug on its own name', () => {
    expect(familyKey(trial('NCT00000003', [drug('ABC-123 (oral) 5 mg daily')]))?.key).toBe(
      'NSCLC|drug:abc-123',
    );
    expect(normalizeDrugName('XYZ-9® tablets (DS-1)')).toBe('xyz-9 tablets');
  });

  it('has no key without a treatment or a cancer type', () => {
    expect(familyKey(trial('NCT00000004', [drug('Standard of care')]))).toBeUndefined();
    expect(familyKey(trial('NCT00000005', [drug('Exercise', 'BEHAVIORAL')]))).toBeUndefined();
    expect(familyKey(trial('NCT00000006', [drug('Osimertinib')], ['PHASE2'], []))).toBeUndefined();
  });
});

describe('groupFamilies', () => {
  const pd1 = [drug('Pembrolizumab'), drug('Carboplatin')];
  const pd1b = [drug('Nivolumab'), drug('Cisplatin')];

  it('groups the same drug classes for the same cancer in overlapping phases', () => {
    const f = groupFamilies([
      trial('NCT00000011', pd1, ['PHASE3']),
      trial('NCT00000012', pd1b, ['PHASE3']),
      trial('NCT00000013', pd1, ['PHASE2', 'PHASE3']),
      trial('NCT00000014', pd1, ['PHASE1']), // no shared phase: on its own
      trial('NCT00000015', pd1, ['PHASE3'], ['BREAST']), // another cancer
      trial('NCT00000016', [drug('Osimertinib')], ['PHASE3']),
    ]);
    const fam = f.get('NCT00000011');
    expect(fam).toMatchObject({
      label: 'Immunotherapy (PD-1 or PD-L1) + Platinum chemotherapy',
      size: 3,
    });
    expect(fam?.id).toMatch(/^fam-[0-9a-f]{12}$/);
    expect(f.get('NCT00000012')).toEqual(fam);
    expect(f.get('NCT00000013')).toEqual(fam);
    expect([...f.keys()].sort()).toEqual(['NCT00000011', 'NCT00000012', 'NCT00000013']);
  });

  it('chains phases transitively and keeps the ID stable as members join', () => {
    const before = groupFamilies([
      trial('NCT00000021', pd1, ['PHASE1']),
      trial('NCT00000022', pd1, ['PHASE1', 'PHASE2']),
    ]);
    const after = groupFamilies([
      trial('NCT00000021', pd1, ['PHASE1']),
      trial('NCT00000022', pd1, ['PHASE1', 'PHASE2']),
      trial('NCT00000023', pd1, ['PHASE2']),
    ]);
    expect(after.get('NCT00000023')?.size).toBe(3);
    expect(after.get('NCT00000021')?.id).toBe(before.get('NCT00000021')?.id);
  });

  it('is deterministic whatever the input order', () => {
    const trials = [
      trial('NCT00000031', pd1),
      trial('NCT00000032', pd1b),
      trial('NCT00000033', pd1),
    ];
    expect([...groupFamilies([...trials].reverse())].sort()).toEqual(
      [...groupFamilies(trials)].sort(),
    );
  });
});
