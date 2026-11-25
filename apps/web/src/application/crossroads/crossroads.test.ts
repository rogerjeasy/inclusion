import { loadFixture, loadPersona } from '@inclusion/conformance';
import {
  crossroads,
  eligibilityCalendar,
  screen,
  type CriteriaProgram,
  type Facts,
  type ScreenInput,
} from '../../domain';
import { keepDoorsOpen, parseKeepDoorsOpen } from './briefSection';
import { narrativePrompt, templateSentences, validateNarrative } from './narrative';
import {
  addPath,
  canCompare,
  DEMO_COMPARATOR,
  DEMO_THERAPY,
  defaultPaths,
  MAX_PATHS,
  parseScenarios,
  saveScenario,
  toEnginePaths,
  type PathSpec,
} from './scenario';
import { buildTable, cellIndex } from './table';

const trials = ['401', '402', '403', '404', '405'].map(
  (n) => loadFixture(`NCT99000${n}.json`) as CriteriaProgram,
);
const programs = new Map(trials.map((t) => [t.nctId, t]));
const input: ScreenInput = {
  facts: loadPersona('rosa').facts as unknown as Facts,
  trials,
  profile: { lat: 39.96, lon: -83.0, radiusKm: 160 },
  verdicts: {},
  now: '2026-11-20',
};
const specs: PathSpec[] = [
  { kind: 'THERAPY', therapyClass: 'ADC_TOPO1', label: 'Sacituzumab govitecan' },
  { kind: 'TRIAL', nctId: 'NCT99000401' },
  { kind: 'TRIAL_ON_DATE', nctId: 'NCT99000405' },
  { kind: 'WATCH' },
];
const table = buildTable(
  crossroads(input, toEnginePaths(specs), { stopAfterMonths: 6 }),
  specs,
  programs,
);

describe('Crossroads paths', () => {
  it('offers a therapy, the top possible match, a calendar door and waiting', () => {
    const results = screen(input);
    const paths = defaultPaths({ results, calendar: eligibilityCalendar(input, results) });
    expect(paths.map((p) => p.kind)).toEqual(['THERAPY', 'TRIAL', 'TRIAL_ON_DATE', 'WATCH']);
    // The app never picks a therapy for the patient outside a demo story.
    expect(paths[0]?.therapyClass).toBeUndefined();
    expect(canCompare(paths)).toBe(false);
  });

  it("opens a demo on its story's two standard options, then a trial and waiting", () => {
    const results = screen(input);
    const paths = defaultPaths({
      results,
      calendar: eligibilityCalendar(input, results),
      therapy: DEMO_THERAPY.mei ?? null,
      comparator: DEMO_COMPARATOR.mei ?? null,
    });
    expect(paths.map((p) => p.kind)).toEqual(['THERAPY', 'THERAPY', 'TRIAL', 'WATCH']);
    expect(paths.map((p) => p.therapyClass)).toEqual([
      'ADC_TOPO1',
      'ADC_OTHER',
      undefined,
      undefined,
    ]);
    expect(canCompare(paths)).toBe(true);
    // The topoisomerase-I ADC closes more of these doors than the other ADC; waiting closes none.
    const t = crossroads(input, toEnginePaths(paths), { stopAfterMonths: 6 });
    const closed = t.paths.map((p) => p.closed.length);
    expect(closed[0]).toBeGreaterThan(closed[1] ?? 0);
    expect(closed[3]).toBe(0);
  });

  it('never offers a comparator without the story therapy', () => {
    const results = screen(input);
    const paths = defaultPaths({
      results,
      calendar: [],
      therapy: null,
      comparator: DEMO_COMPARATOR.rosa ?? null,
    });
    expect(paths.filter((p) => p.kind === 'THERAPY')).toEqual([{ kind: 'THERAPY' }]);
    expect(Object.keys(DEMO_COMPARATOR).every((id) => id in DEMO_THERAPY)).toBe(true);
  });

  it('keeps two to four complete paths', () => {
    expect(canCompare([{ kind: 'WATCH' }])).toBe(false);
    expect(canCompare(specs)).toBe(true);
    expect(addPath(specs, { kind: 'WATCH' })).toHaveLength(MAX_PATHS);
  });

  it('reads saved scenarios back without trusting them', () => {
    const saved = saveScenario([], {
      id: 's1',
      name: 'After the scan',
      savedAt: '2026-11-20T10:00:00Z',
      stopAfterMonths: 6,
      paths: specs,
    });
    expect(parseScenarios(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(
      parseScenarios([
        { id: 'x', savedAt: 'now', paths: [{ kind: 'WATCH' }, { kind: 'HACK' }] },
        'junk',
      ]),
    ).toEqual([]);
  });
});

describe('Crossroads table', () => {
  it('has a cited cell for each measure of each path', () => {
    const a = table.columns[0];
    expect(a?.cells.closed).toEqual({ id: 'A.closed', row: 'closed', value: '3' });
    expect(a?.closed[0]?.spans[0]).toMatch(/topoisomerase-I/);
    expect(table.columns[1]?.cells.travel.value).toBe('297');
    // Each round trip, not only the month: 104 km each way at 60 km/h.
    expect(table.columns[1]?.cells.trip).toEqual({ id: 'B.trip', row: 'trip', value: '208' });
    expect(table.columns[0]?.cells.trip.value).toBeNull();
    expect(table.columns[1]?.cells.biopsy.value).toBe('REQUIRED');
    expect(table.columns[3]?.cells.after.value).toBe('4');
  });
});

describe('Crossroads narrative', () => {
  it('shows the model only the table', () => {
    const prompt = narrativePrompt(table, 'en');
    expect(prompt).toContain('A.closed (of those, trials that would close): 3');
    expect(prompt).not.toMatch(/Rosa|NEGATIVE|2026-10-02/);
  });

  it('keeps cited sentences and drops the rest (fail closed)', () => {
    const reply = JSON.stringify({
      sentences: [
        { text: 'Path A would close 3 of the 3 trials open today.', cites: ['A.closed', 'A.open'] },
        { text: 'Path D keeps 4 trials open after 6 months.', cites: ['D.after'] },
        { text: 'Path B is the best choice.', cites: ['B.closed'] },
        { text: 'Path C closes 9 trials.', cites: ['C.closed'] },
        { text: 'Nothing cited here.', cites: [] },
        { text: 'A made-up cell.', cites: ['Z.open'] },
        { text: 'Survival is longer on path D.', cites: ['D.after'] },
      ],
    });
    expect(validateNarrative(reply, table).map((s) => s.text)).toEqual([
      'Path A would close 3 of the 3 trials open today.',
      'Path D keeps 4 trials open after 6 months.',
    ]);
    expect(validateNarrative('not json', table)).toEqual([]);
  });

  it('drops advice and prognosis words that start with an accented letter', () => {
    const reply = JSON.stringify({
      sentences: [
        { text: 'Avec le chemin A, vous êtes éligible à 3 essais.', cites: ['A.open'] },
        { text: 'Das Überleben ist auf Weg D länger.', cites: ['D.after'] },
        { text: 'Le chemin D garde 4 essais ouverts.', cites: ['D.after'] },
      ],
    });
    expect(validateNarrative(reply, table).map((s) => s.text)).toEqual([
      'Le chemin D garde 4 essais ouverts.',
    ]);
  });

  it('has a template that cites real cells', () => {
    const cells = cellIndex(table);
    const sentences = templateSentences(table);
    expect(sentences.length).toBeGreaterThan(0);
    for (const s of sentences) for (const c of s.cites) expect(cells.has(c)).toBe(true);
  });
});

describe('Keep-doors-open brief', () => {
  it('round-trips through the share link and drops junk', () => {
    const b = keepDoorsOpen(table, '2026-11-20T10:00:00Z');
    expect(b.paths).toHaveLength(4);
    expect(parseKeepDoorsOpen(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(parseKeepDoorsOpen({ paths: [{ letter: 'A', kind: 'NOPE' }] })).toBeNull();
  });
});
