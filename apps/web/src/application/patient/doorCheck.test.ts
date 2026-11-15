import type { CriteriaProgram, ScreenInput } from '../../domain';
import { runDoorCheck } from './doorCheck';

const program = (
  nctId: string,
  hard: CriteriaProgram['hard'],
  soft: CriteriaProgram['soft'] = [],
): CriteriaProgram => ({
  nctId,
  schemaVersion: 'facts-onc-1',
  programVersion: 'criteria-program-1',
  compilerVersion: 't',
  sourceHash: 'h',
  scope: ['BREAST'],
  phase: ['PHASE2'],
  title: nctId,
  plainSummary: 's',
  sites: [
    { facility: 'f', city: 'c', country: 'United States', lat: 40, lon: -83, status: 'RECRUITING' },
  ],
  hard,
  soft,
  burden: [],
  review: { status: 'AUTO' },
});

const facts = {
  primary_cancer: { value: 'BREAST' },
  prior_therapy_classes: { value: ['TAXANE'], complete: true },
  prior_lines_metastatic: { value: 1 },
};

describe('Door Check', () => {
  it('closes trials that exclude the drug class, with the rule wording', () => {
    const t = program('NCT00000001', [
      {
        id: 'h1',
        kind: 'EXCLUSION',
        span: 'Prior topoisomerase I ADC',
        op: 'exists',
        fact: 'prior_therapy_classes',
        value: ['ADC_TOPO1'],
      },
    ]);
    const input: ScreenInput = {
      facts,
      trials: [t],
      profile: null,
      verdicts: {},
      now: '2026-11-15',
    };
    const r = runDoorCheck(input, [t], { kind: 'drug', text: 'Enhertu' }, 1);
    expect(r?.therapyClass).toBe('ADC_TOPO1');
    expect(r?.closes.map((c) => c.spans)).toEqual([['Prior topoisomerase I ADC']]);
  });

  it('does not report a door as opened when only an AI verdict was dropped', () => {
    const q = {
      id: 's1',
      kind: 'EXCLUSION' as const,
      span: 'Prior chemo for MBC',
      question: 'q',
      plainQuestion: 'q',
      facts: ['prior_therapy_classes'],
      qhash: 'qh1',
    };
    const t = program('NCT00000002', [], [q]);
    // The judge said the exclusion applies: Not a match today.
    const input: ScreenInput = {
      facts,
      trials: [t],
      profile: null,
      verdicts: { qh1: 'APPLIES' },
      now: '2026-11-15',
    };
    const r = runDoorCheck(input, [t], { kind: 'class', therapyClass: 'ADC_TOPO1' }, 0);
    expect(r?.opens).toEqual([]);
  });
});
