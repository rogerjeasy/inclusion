import { loadFixture, loadPersona } from '@inclusion/conformance';
import type { CriteriaProgram, Facts, ScreenInput } from '../../domain';
import { buildShowcase, pickShowcase, type ShowcaseManifest } from './build';
import { parseShowcase } from './parse';

const NAMES = [
  'NCT99000001',
  'NCT99000002',
  'NCT99000003',
  'NCT99000004',
  'NCT99000005',
  'NCT99000006',
  'NCT99000007',
  'NCT99000008',
  'NCT99000009',
  'NCT99000201',
  'NCT99000202',
  'NCT99000203',
  'NCT99000204',
];
const trials = NAMES.map((n) => loadFixture(`${n}.json`) as CriteriaProgram);
const mei = loadPersona('mei').facts as unknown as Facts;
const MANIFEST: ShowcaseManifest = {
  version: 7,
  trials: 485,
  gzipBytes: 2_143_500,
  builtAt: '2026-11-16T08:00:00.000Z',
};
const NOW = new Date('2026-11-20T09:00:00.000Z');
const input: ScreenInput = {
  facts: mei,
  trials,
  profile: { lat: 39.96, lon: -83.0, radiusKm: 160 },
  verdicts: {},
  now: '2026-11-20',
};
const quotes = { lvef_percent: 'LVEF 60% on echo.', age_years: 'birthDate: 1974-02-01' };
const build = (over: Partial<ScreenInput> = {}, name = 'Mei') =>
  buildShowcase(
    MANIFEST,
    { id: name.toLowerCase(), name, input: { ...input, ...over }, quotes },
    NOW,
  );

describe('buildShowcase', () => {
  const s = build();

  it('reports the engine’s own groups and the published list it used', () => {
    expect(s.patient).toMatchObject({ id: 'mei', name: 'Mei', facts: Object.keys(mei).length });
    const total = Object.values(s.patient.groups).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(0);
    expect(s.patient.groups.POSSIBLE_MATCH).toBeGreaterThanOrEqual(1);
    expect(s.bundle).toEqual({ version: 7, trials: 485, builtAt: MANIFEST.builtAt });
    expect(s.stats).toEqual([
      { id: 'healthData', value: 0 },
      { id: 'trials', value: 485 },
      { id: 'languages', value: 5 },
      { id: 'platforms', value: 3 },
    ]);
  });

  it('shows real trials, possible matches first, never more than six', () => {
    expect(s.trials.length).toBeGreaterThan(0);
    expect(s.trials.length).toBeLessThanOrEqual(6);
    expect(s.trials[0]?.status).toBe('possible');
    expect(s.trials.filter((t) => t.status === 'possible')).toHaveLength(
      Math.min(3, s.patient.groups.POSSIBLE_MATCH),
    );
    for (const t of s.trials) {
      const p = trials.find((x) => x.nctId === t.id);
      expect(p?.title).toBe(t.title);
      expect(t.phase).toEqual(p?.phase);
    }
    const order = s.trials.map((t) => ['possible', 'later', 'unknown'].indexOf(t.status));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const t of s.trials.filter((x) => x.status === 'unknown'))
      expect(t.openQuestions).toBeGreaterThan(0);
  });

  it('takes the preview’s criteria from the trial’s own words', () => {
    expect(s.screening).not.toBeNull();
    const p = trials.find((x) => x.nctId === s.screening?.nctId);
    const words = [
      ...(p?.hard.map((c) => c.span) ?? []),
      ...(p?.soft.map((q) => q.plainQuestion) ?? []),
    ];
    for (const c of s.screening?.criteria ?? []) expect(words).toContain(c.text);
    expect(s.screening?.criteria.filter((c) => c.result === 'met').length).toBeLessThanOrEqual(3);
  });

  it('pairs a record sentence only with a met rule that read it', () => {
    if (s.evidence === null) return;
    expect(Object.values(quotes)).toContain(s.evidence.quote);
    const met = s.screening?.criteria.filter((c) => c.result === 'met').map((c) => c.text);
    expect(met).toContain(s.evidence.criterion);
  });

  it('records what a check moves: the public list in, nothing out', () => {
    expect(s.ledger.map((e) => e.kind)).toEqual(['bundle', 'screening', 'brief']);
    expect(s.ledger.every((e) => e.bytesSent === 0)).toBe(true);
    expect(s.ledger[0]?.bytesReceived).toBe(MANIFEST.gzipBytes);
  });

  it('counts the whole list by phase', () => {
    expect(s.phases).toHaveLength(6);
    expect(s.phases[1]).toBe(trials.filter((p) => p.phase.includes('PHASE1')).length);
  });

  it('survives the trip through JSON and the app’s parser unchanged', () => {
    expect(parseShowcase(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('pickShowcase', () => {
  it('keeps the patient with the most possible matches', () => {
    const none = build({ facts: {} }, 'Nobody');
    const mei = build();
    expect(pickShowcase([none, mei])?.patient.name).toBe('Mei');
    expect(pickShowcase([mei, none])?.patient.name).toBe('Mei');
    expect(pickShowcase([])).toBeNull();
  });
});
