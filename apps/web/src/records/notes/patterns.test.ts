// Pathology Lens rules (REC-07): the errors the first E2 run found (eval/RESULTS.md), each pinned,
// next to the readings that must not change.
import { describe, expect, it } from 'vitest';
import { readNote } from './patterns';

const read = (
  text: string,
  document: Parameters<typeof readNote>[0]['document'] = 'PATHOLOGY_REPORT',
) =>
  Object.fromEntries(readNote({ text, document }).map((c) => [c.id, c.value] as const)) as Record<
    string,
    unknown
  >;
const values = (text: string, id: string) =>
  readNote({ text, document: 'PATHOLOGY_REPORT' })
    .filter((c) => c.id === id)
    .map((c) => c.value);

describe('ER and PR', () => {
  it('reads "<1%" as negative (the comparator is not dropped)', () => {
    expect(read('ER <1%; PR <1%; HER2 1+.')).toMatchObject({
      er_status: 'NEGATIVE',
      pr_status: 'NEGATIVE',
      her2_status: 'LOW',
    });
  });

  it('reads "ER-low positive" as ER-low', () => {
    expect(values('ER-low positive (8%), PR negative.', 'er_status')).toEqual(['LOW']);
    expect(read('ER-low positive (8%), PR negative.').pr_status).toBe('NEGATIVE');
  });

  it('does not read a partial response or the emergency room as a receptor', () => {
    const imaging = read(
      'Restaging CT shows PR, with a 40% decrease in target lesions.',
      'IMAGING_REPORT',
    );
    expect(imaging.pr_status).toBeUndefined();
    expect(imaging.measurable_disease).toBe(true);
    expect(
      read('Presented to the ER with dyspnea; SpO2 88% on room air.', 'CLINICAL_NOTE').er_status,
    ).toBeUndefined();
  });

  it('says nothing for a bound that straddles a cut-off', () => {
    expect(values('ER <5%.', 'er_status')).toEqual([]);
    expect(values('ER >=10%.', 'er_status')).toEqual([]);
    expect(values('ER >50%.', 'er_status')).toEqual(['POSITIVE']);
    expect(values('PR >=1%.', 'pr_status')).toEqual(['POSITIVE']);
  });

  it('keeps the plain readings', () => {
    expect(read('ER 85%, PR 10%, HER2 IHC 2+ with FISH ratio 1.1 (not amplified).')).toMatchObject({
      er_status: 'POSITIVE',
      pr_status: 'POSITIVE',
      her2_status: 'LOW',
    });
    expect(
      read('Estrogen receptor (ER): positive, 95% of cells. Progesterone receptor: 0%.'),
    ).toMatchObject({
      er_status: 'POSITIVE',
      pr_status: 'NEGATIVE',
    });
    expect(read('ER: 5%, PR: negative.')).toMatchObject({
      er_status: 'LOW',
      pr_status: 'NEGATIVE',
    });
    expect(read('ER (SP1) 90%.').er_status).toBe('POSITIVE');
  });
});

describe('PD-L1', () => {
  it('does not record a lower bound as an exact score', () => {
    expect(values('PD-L1 high, TPS >=50%.', 'pdl1_tps_percent')).toEqual([]);
    expect(values('PD-L1 22C3 TPS ≥ 50%.', 'pdl1_tps_percent')).toEqual([]);
  });

  it('keeps exact scores, and "<1%" as 0', () => {
    expect(values('PD-L1 (22C3) TPS 60%.', 'pdl1_tps_percent')).toEqual([60]);
    expect(values('PD-L1 TPS <1%.', 'pdl1_tps_percent')).toEqual([0]);
  });
});

describe('HER2', () => {
  it('never reads a FISH ratio or copy number as an IHC score', () => {
    const t =
      'HER2 (4B5) IHC score 2+ (equivocal). Reflex FISH: HER2/CEP17 ratio 1.3, average HER2 copy number 3.1 signals/cell; not amplified.';
    const her2 = readNote({ text: t, document: 'PATHOLOGY_REPORT' }).filter(
      (c) => c.id === 'her2_status',
    );
    expect(her2.map((c) => [c.value, c.qualifier])).toEqual([['LOW', 'IHC 2+/ISH-negative']]);
    expect(t).toContain(her2[0]?.source.quote);
  });

  it('reads 2+ with a non-amplified FISH ratio written with decimals', () => {
    expect(values('HER2 IHC 2+ with FISH ratio 1.1 (not amplified).', 'her2_status')).toEqual([
      'LOW',
    ]);
    expect(values('HER2 IHC 2+, FISH ratio 2.4, amplified.', 'her2_status')).toEqual(['POSITIVE']);
  });

  it('keeps the plain IHC readings, and a bare 2+ stays unknown', () => {
    expect(values('HER2 (IHC): 1+', 'her2_status')).toEqual(['LOW']);
    expect(values('HER2 IHC 0.', 'her2_status')).toEqual(['NEGATIVE']);
    expect(values('HER2/neu 3+ by IHC.', 'her2_status')).toEqual(['POSITIVE']);
    expect(values('HER2 IHC 2+ (equivocal); ISH pending.', 'her2_status')).toEqual([]);
  });
});
