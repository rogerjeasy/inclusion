// UX-04: automated accessibility checks (axe-core, WCAG 2.2 A/AA rules) on the main screens, with
// realistic content. Colour contrast needs real layout, which jsdom does not have: it is checked in
// the browser (AGENTS.md §3.8), not here.
import axe from 'axe-core';
import { screen } from '@testing-library/react';
import { fact, store } from '../test/fakeFacts';
import { fakeProgram, FAKE_PROGRAMS } from '../test/fakePrograms';
import { renderPatient } from '../test/renderPatient';

const FACTS = store(
  fact('primary_cancer', 'BREAST'),
  fact('ecog', 1, { observedAt: '2026-11-01' }),
  fact('her2_status', 'LOW', {
    status: 'EXTRACTED',
    method: 'DETERMINISTIC',
    source: { document: 'PATHOLOGY_REPORT', date: '2026-03-14', quote: 'HER2 (IHC): 1+' },
    conflicts: [
      {
        id: 'her2_status',
        value: 'NEGATIVE',
        method: 'DETERMINISTIC',
        source: { document: 'PATHOLOGY_REPORT', date: '2024-05-01', quote: 'HER2 (IHC): 0' },
      },
    ],
  }),
  fact('last_systemic_therapy_date', '2026-11-05'),
);
const PROGRAMS = [
  ...FAKE_PROGRAMS,
  fakeProgram('NCT90000051', {
    title: 'Study after a treatment break',
    hard: [
      {
        id: 'h1',
        kind: 'INCLUSION',
        span: 'At least 28 days since last systemic anticancer therapy',
        op: 'elapsedAtLeast',
        fact: 'last_systemic_therapy_date',
        value: { days: 28 },
      },
    ],
    family: { id: 'fam-x', label: 'Pill studies', size: 2 },
  }),
  fakeProgram('NCT90000052', { family: { id: 'fam-x', label: 'Pill studies', size: 2 } }),
];

async function violations() {
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  return result.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}

const PAGES: [string, string, Parameters<typeof renderPatient>[1]][] = [
  ['dashboard', '/dashboard', { state: { facts: FACTS } }],
  ['records', '/records', { account: true }],
  ['facts', '/facts', { state: { facts: FACTS } }],
  ['results', '/results', { state: { facts: FACTS } }],
  ['trial', '/trials/NCT90000001', { state: { facts: FACTS, saved: ['NCT90000001'] } }],
  ['browse', '/browse', {}],
  ['door check', '/door-check', { state: { facts: FACTS } }],
  ['brief', '/brief', { state: { facts: FACTS } }],
  ['privacy', '/privacy', { account: true, state: { facts: FACTS } }],
  ['public browse', '/explore/trials', { guest: true }],
  ['public trial', '/explore/trials/NCT90000001', { guest: true }],
  ['landing', '/', { guest: true }],
  ['privacy policy', '/privacy-policy', { guest: true }],
  ['terms', '/terms', { guest: true }],
];

describe('accessibility (UX-04)', () => {
  for (const [name, path, options] of PAGES) {
    it(`${name} has no axe violations`, { timeout: 30_000 }, async () => {
      await renderPatient(path, { programs: PROGRAMS, ...options });
      await screen.findAllByRole('heading', { level: 1 });
      expect(await violations()).toEqual([]);
    });
  }
});
