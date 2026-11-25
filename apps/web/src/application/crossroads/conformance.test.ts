// Crossroads, the shared application vectors (packages/conformance/crossroads/crossroads.json):
// the comparison table's cells, the template paragraph, the Keep-doors-open brief JSON, the
// on-device narrative validator (fail closed, in five languages) and the Door Check hand-off. The
// engine itself is covered by vectors/crossroads-*.json. The web code is the source of truth;
// Kotlin and Swift read the same file. Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/application/crossroads/conformance.test.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadFixture, loadPersona } from '@inclusion/conformance';
import { crossroads, type CriteriaProgram, type Facts } from '../../domain';
import { keepDoorsOpen } from './briefSection';
import { FORBIDDEN_WORDS, templateSentences, validateNarrative } from './narrative';
import { parseTherapySeed, toEnginePaths, withTherapy, type PathSpec } from './scenario';
import { CELL_ROWS, buildTable } from './table';

const FILE = join(
  import.meta.dirname,
  '../../../../../packages/conformance/crossroads/crossroads.json',
);

const SETUP = {
  now: '2026-11-20',
  persona: 'rosa',
  profile: { lat: 39.96, lon: -83.0, radiusKm: 160 },
  trials: ['401', '402', '403', '404', '405'].map((n) => `NCT99000${n}.json`),
  stopAfterMonths: 6,
  createdAt: '2026-11-20T10:00:00Z',
  paths: [
    { kind: 'THERAPY', therapyClass: 'ADC_TOPO1', label: 'Sacituzumab govitecan' },
    { kind: 'TRIAL', nctId: 'NCT99000401' },
    { kind: 'TRIAL_ON_DATE', nctId: 'NCT99000405' },
    { kind: 'WATCH' },
  ] satisfies PathSpec[],
};

const reply = (...sentences: readonly unknown[]) => JSON.stringify({ sentences });
const s = (text: string, ...cites: string[]) => ({ text, cites });

/** Model replies and what every platform must keep of them. */
const NARRATIVE_CASES: readonly { id: string; description: string; reply: string }[] = [
  {
    id: 'narrative-001-cited-only',
    description:
      'Cited sentences with the cells’ own numbers stay; advice, prognosis, a wrong number, no cite or an unknown cell are dropped.',
    reply: reply(
      s('Path A would close 3 of the 3 trials open today.', 'A.closed', 'A.open'),
      s('Path D keeps 4 trials open after 6 months.', 'D.after'),
      s('Path B is the best choice.', 'B.closed'),
      s('Path C closes 9 trials.', 'C.closed'),
      s('Nothing cited here.'),
      s('A made-up cell.', 'Z.open'),
      s('Survival is longer on path D.', 'D.after'),
    ),
  },
  {
    id: 'narrative-002-five-languages',
    description:
      'The word lists hold in every app language, including words that start with an accented letter (éligible, Überleben).',
    reply: reply(
      s('Le chemin D garde 4 essais ouverts.', 'D.after'),
      s('Avec le chemin A, vous êtes éligible à 3 essais.', 'A.open'),
      s('Weg D lässt 4 Studien offen.', 'D.after'),
      s('Das Überleben ist auf Weg D länger, 4 Studien bleiben offen.', 'D.after'),
      s('El camino A es mejor: cierra 3 ensayos.', 'A.closed'),
      s('Il percorso D è il migliore.', 'D.after'),
      s('Usted debería elegir el camino D.', 'D.after'),
    ),
  },
  {
    id: 'narrative-003-numbers-and-dates',
    description:
      'Every number must come from a cited cell or the horizon: the trip and visit cells, a date’s parts, a decimal comma; an hour count the cells never hold is dropped.',
    reply: reply(
      s('Path B takes about 208 minutes for each round trip.', 'B.trip'),
      s('Path B takes about 3 hours each round trip.', 'B.trip'),
      s('Path B has about 1.4 study visits a month.', 'B.visits'),
      s('Le chemin B compte environ 1,4 visite par mois.', 'B.visits'),
      s('Path A is assumed to stop working on 2027-05-20.', 'A.stop'),
      s('Path C starts on 2027-01-04.', 'C.start'),
    ),
  },
  {
    id: 'narrative-004-cells-without-a-value',
    description:
      'A sentence that cites a cell with no value (therapy travel), or a cite that is not text, is dropped.',
    reply: reply(
      s('Path A takes 0 minutes of travel.', 'A.trip'),
      { text: 'Path D keeps 4 trials open.', cites: [4] },
      s('  Path D   keeps 4 trials\nopen.  ', 'D.after', 'D.after'),
    ),
  },
  {
    id: 'narrative-005-fenced-json',
    description:
      'A reply wrapped in a ```json fence is read; anything that is not the expected JSON keeps nothing.',
    reply: `\`\`\`json\n${reply(s('Path D keeps 4 trials open.', 'D.after'))}\n\`\`\``,
  },
  {
    id: 'narrative-006-not-json',
    description: 'Not JSON at all.',
    reply: 'Path D keeps 4 trials open.',
  },
  {
    id: 'narrative-007-no-list',
    description: 'JSON without a sentence list.',
    reply: '{"sentences":"Path D"}',
  },
  {
    id: 'narrative-008-at-most-six',
    description: 'At most six sentences are kept, and one longer than 260 characters is dropped.',
    reply: reply(
      s(`Path D keeps 4 trials open${' and that is all'.repeat(16)}.`, 'D.after'),
      ...['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'].map((w) =>
        s(`Path D keeps 4 trials open (sentence ${w}).`, 'D.after'),
      ),
    ),
  },
];

const SEED_CASES: readonly {
  id: string;
  description: string;
  paths: readonly PathSpec[];
  raw: unknown;
}[] = [
  {
    id: 'seed-001-fills-the-open-therapy',
    description:
      'Outside a demo the therapy path has no class yet: the checked drug takes its place as path A.',
    paths: [
      { kind: 'THERAPY' },
      { kind: 'TRIAL', nctId: 'NCT99000402' },
      { kind: 'TRIAL_ON_DATE', nctId: 'NCT99000405' },
      { kind: 'WATCH' },
    ],
    raw: { therapyClass: 'ADC_TOPO1', label: 'trastuzumab deruxtecan' },
  },
  {
    id: 'seed-002-same-class-as-the-story',
    description:
      'A demo story’s therapy of the same class gives way to the drug the patient checked.',
    paths: [
      { kind: 'THERAPY', therapyClass: 'ADC_TOPO1', label: 'Sacituzumab govitecan' },
      { kind: 'THERAPY', therapyClass: 'CHEMOTHERAPY', label: 'Eribulin' },
      { kind: 'TRIAL', nctId: 'NCT99000402' },
      { kind: 'WATCH' },
    ],
    raw: { therapyClass: 'ADC_TOPO1', label: 'Enhertu' },
  },
  {
    id: 'seed-003-one-path-too-many',
    description:
      'A new class makes five paths: the last other therapy gives way, so the trial and waiting stay.',
    paths: [
      { kind: 'THERAPY', therapyClass: 'ADC_TOPO1', label: 'Sacituzumab govitecan' },
      { kind: 'THERAPY', therapyClass: 'CHEMOTHERAPY', label: 'Eribulin' },
      { kind: 'TRIAL', nctId: 'NCT99000402' },
      { kind: 'WATCH' },
    ],
    raw: { therapyClass: 'PLATINUM', label: '  Carboplatin  ' },
  },
  {
    id: 'seed-004-class-only',
    description: 'A drug type picked from the list, with no name: the class is its label.',
    paths: [{ kind: 'THERAPY' }, { kind: 'WATCH' }],
    raw: { therapyClass: 'PARP_INHIBITOR' },
  },
  {
    id: 'seed-005-unknown-class',
    description: 'Anything but a known drug type is ignored and the paths stay as they are.',
    paths: [{ kind: 'THERAPY' }, { kind: 'WATCH' }],
    raw: { therapyClass: 'MAGIC', label: 'x' },
  },
  {
    id: 'seed-006-not-an-object',
    description: 'No hand-off at all.',
    paths: [{ kind: 'THERAPY' }, { kind: 'WATCH' }],
    raw: null,
  },
];

function content(): string {
  const trials = SETUP.trials.map((n) => loadFixture(n) as CriteriaProgram);
  const input = {
    facts: loadPersona(SETUP.persona).facts as unknown as Facts,
    trials,
    profile: SETUP.profile,
    verdicts: {},
    now: SETUP.now,
  };
  const table = buildTable(
    crossroads(input, toEnginePaths(SETUP.paths), { stopAfterMonths: SETUP.stopAfterMonths }),
    SETUP.paths,
    new Map(trials.map((t) => [t.nctId, t])),
  );
  const cells: Record<string, string | null> = {};
  for (const c of table.columns)
    for (const row of CELL_ROWS) cells[c.cells[row].id] = c.cells[row].value;
  const doc = {
    _note:
      'Crossroads application conformance. Generated from apps/web by src/application/crossroads/conformance.test.ts. Do not edit.',
    setup: SETUP,
    rows: CELL_ROWS,
    cells,
    template: templateSentences(table),
    brief: keepDoorsOpen(table, SETUP.createdAt),
    forbiddenWords: FORBIDDEN_WORDS,
    narrative: NARRATIVE_CASES.map((c) => ({ ...c, expect: validateNarrative(c.reply, table) })),
    seed: SEED_CASES.map((c) => {
      const seed = parseTherapySeed(c.raw);
      return { ...c, expect: { seed, paths: seed ? withTherapy(c.paths, seed) : c.paths } };
    }),
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

describe('Crossroads application conformance vectors', () => {
  const c = content();
  it('packages/conformance/crossroads/crossroads.json matches the web logic', () => {
    if (process.env.UPDATE_FIXTURES === '1') {
      mkdirSync(dirname(FILE), { recursive: true });
      writeFileSync(FILE, c);
    }
    expect(existsSync(FILE), 'crossroads.json is missing: run with UPDATE_FIXTURES=1').toBe(true);
    expect(readFileSync(FILE, 'utf8')).toBe(c);
  });

  const doc = JSON.parse(c) as {
    cells: Record<string, string | null>;
    narrative: { id: string; expect: { text: string; cites: string[] }[] }[];
    seed: { id: string; expect: { seed: unknown; paths: PathSpec[] } }[];
  };
  const kept = (id: string) => doc.narrative.find((n) => n.id === id)?.expect.map((x) => x.text);
  const seeded = (id: string) => doc.seed.find((n) => n.id === id)?.expect;

  it('cells: one per measure of each path, travel only for a trial path', () => {
    expect(Object.keys(doc.cells)).toHaveLength(4 * CELL_ROWS.length);
    expect(doc.cells['B.trip']).toBe('208');
    expect(doc.cells['A.trip']).toBeNull();
  });

  it('narrative: only cited sentences without advice or prognosis, in every language', () => {
    expect(kept('narrative-001-cited-only')).toEqual([
      'Path A would close 3 of the 3 trials open today.',
      'Path D keeps 4 trials open after 6 months.',
    ]);
    expect(kept('narrative-002-five-languages')).toEqual([
      'Le chemin D garde 4 essais ouverts.',
      'Weg D lässt 4 Studien offen.',
    ]);
    expect(kept('narrative-003-numbers-and-dates')).not.toContain(
      'Path B takes about 3 hours each round trip.',
    );
    expect(kept('narrative-004-cells-without-a-value')).toEqual(['Path D keeps 4 trials open.']);
    expect(kept('narrative-005-fenced-json')).toHaveLength(1);
    expect(kept('narrative-006-not-json')).toEqual([]);
    expect(kept('narrative-007-no-list')).toEqual([]);
    expect(kept('narrative-008-at-most-six')).toHaveLength(6);
  });

  it('seed: the checked drug leads, duplicates give way, waiting stays', () => {
    expect(seeded('seed-001-fills-the-open-therapy')?.paths.map((p) => p.kind)).toEqual([
      'THERAPY',
      'TRIAL',
      'TRIAL_ON_DATE',
      'WATCH',
    ]);
    expect(seeded('seed-002-same-class-as-the-story')?.paths.map((p) => p.label)).toEqual([
      'Enhertu',
      'Eribulin',
      undefined,
      undefined,
    ]);
    expect(
      seeded('seed-003-one-path-too-many')?.paths.map((p) => p.therapyClass ?? p.kind),
    ).toEqual(['PLATINUM', 'ADC_TOPO1', 'TRIAL', 'WATCH']);
    expect(seeded('seed-004-class-only')?.seed).toEqual({
      therapyClass: 'PARP_INHIBITOR',
      label: 'PARP_INHIBITOR',
    });
    expect(seeded('seed-005-unknown-class')?.seed).toBeNull();
  });
});
