import { loadPersona } from '@inclusion/conformance';
import { FACTS } from './catalog';
import {
  estimateTokens,
  formatNumber,
  summarize,
  SUMMARY_TOKEN_BUDGET,
  SUMMARY_TOKEN_CEILING,
} from './summary';
import type { FactInput, Facts } from './types';

const NOW = '2026-11-20';

/** Every fact known, with the longest values its domain allows: the theoretical maximum. */
function worstCase(): Facts {
  const facts: Record<string, FactInput> = {};
  for (const def of FACTS.values()) {
    const longest = [...def.domain].sort((a, b) => b.length - a.length)[0] ?? 'X';
    const observedAt = def.maxAgeMonths !== null ? '2026-09-21' : undefined;
    const value: FactInput['value'] =
      def.kind === 'set'
        ? def.domain
        : def.kind === 'enum'
          ? longest
          : def.kind === 'boolean'
            ? true
            : def.kind === 'date'
              ? '1926-11-20'
              : def.kind === 'integer'
                ? (def.maximum ?? 999)
                : (def.maximum ?? 999) - 0.1234;
    const qualifier = [...def.qualifiers].sort((a, b) => b.length - a.length)[0];
    facts[def.id] = {
      value,
      ...(observedAt ? { observedAt } : {}),
      ...(def.kind === 'set' ? { complete: false } : {}),
      ...(qualifier ? { qualifier } : {}),
    };
  }
  return facts;
}

describe('de-identified summary (§5.3)', () => {
  it.each(['rosa', 'daniel', 'mei'])('fits the %s persona in the 600-token budget', (name) => {
    const s = summarize(loadPersona(name).facts as unknown as Facts, NOW);
    expect(estimateTokens(s.text)).toBeLessThanOrEqual(SUMMARY_TOKEN_BUDGET);
  });

  it('fits a heavily pretreated patient (every fact known, long lists, longest values) in the budget', () => {
    const heavy: Facts = {
      ...worstCase(),
      prior_therapy_classes: {
        value: [
          'PLATINUM',
          'TAXANE',
          'ANTHRACYCLINE',
          'ANTIMETABOLITE',
          'AROMATASE_INHIBITOR',
          'SERD',
          'CDK46_INHIBITOR',
          'PARP_INHIBITOR',
          'PI3K_AKT_MTOR_INHIBITOR',
          'ADC_TOPO1',
          'PD1_PDL1_INHIBITOR',
          'INVESTIGATIONAL',
        ],
        complete: false,
      },
      metastatic_sites: {
        value: ['BONE', 'LIVER', 'LUNG', 'PLEURA', 'BRAIN', 'DISTANT_LYMPH_NODES'],
        complete: false,
      },
      conditions: {
        value: [
          'AUTOIMMUNE_DISEASE_ACTIVE',
          'INTERSTITIAL_LUNG_DISEASE',
          'CARDIAC_DISEASE_SIGNIFICANT',
        ],
        complete: false,
      },
      allergies: { value: ['MONOCLONAL_ANTIBODY', 'CONTRAST_MEDIA'], complete: false },
    };
    expect(estimateTokens(summarize(heavy, NOW).text)).toBeLessThanOrEqual(SUMMARY_TOKEN_BUDGET);
  });

  it('keeps even the theoretical maximum (every list full) under the hard ceiling', () => {
    expect(estimateTokens(summarize(worstCase(), NOW).text)).toBeLessThanOrEqual(
      SUMMARY_TOKEN_CEILING,
    );
  });

  it('has one line per fact, in fixed order, numbered from the schema', () => {
    const s = summarize({}, NOW);
    expect(s.lines.map((l) => l.label)).toEqual([...FACTS.values()].map((d) => `F${d.n}`));
    expect(s.lines.every((l) => l.unknown && l.text.endsWith('=UNKNOWN'))).toBe(true);
  });

  it('never contains a calendar date: dates become whole months', () => {
    const s = summarize(loadPersona('rosa').facts as unknown as Facts, NOW);
    expect(s.text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(s.text).toContain('F10 months_since_diagnosis=32');
    expect(s.text).toContain('F30 months_since_last_chemotherapy=1');
    expect(s.text).not.toContain('diagnosis_date');
  });

  it('drops qualifiers that are not on the closed list, so no free text can leak', () => {
    const s = summarize(
      { her2_status: { value: 'LOW', qualifier: 'Report by Dr Smith, MRN 12345' } },
      NOW,
    );
    expect(s.text).toContain('F13 her2_status=LOW\n');
    expect(s.text).not.toContain('Smith');
  });

  it('ignores fields outside facts-onc-1', () => {
    const s = summarize(
      { name: { value: 'Rosa Diaz' }, zip: { value: '43210' } } as unknown as Facts,
      NOW,
    );
    expect(s.text).not.toMatch(/Rosa|43210/);
  });

  it('marks incomplete lists, empty confirmed lists and lab age', () => {
    const s = summarize(
      {
        conditions: { value: [], complete: true },
        metastatic_sites: { value: ['BONE'] },
        anc: { value: 1.75, observedAt: '2026-09-01' },
      },
      NOW,
    );
    expect(s.text).toContain('F43 conditions=NONE');
    expect(s.text).toContain('F7 metastatic_sites=BONE (incomplete list)');
    expect(s.text).toContain('F35 anc=1.75 (2 months old)');
  });

  it('is deterministic', () => {
    const f = loadPersona('daniel').facts as unknown as Facts;
    expect(summarize(f, NOW).text).toBe(summarize({ ...f }, NOW).text);
  });

  it('formats numbers identically on every platform', () => {
    expect(formatNumber(2)).toBe('2');
    expect(formatNumber(1.5)).toBe('1.5');
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(11.40001)).toBe('11.4');
    expect(formatNumber(1.23456)).toBe('1.2346');
  });
});
