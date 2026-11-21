// The After-Visit Summary rules reader, shared with Android and iOS: the synthetic summaries and
// the rules' expected reading (packages/conformance/visits/after-visit-rules.json). Regenerate with
// UPDATE_FIXTURES=1 after changing the rules or the samples, and review the diff.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readAvsRules } from './afterVisit';
import { SAMPLE_AFTER_VISITS, SAMPLE_VISIT } from './afterVisitSamples';

const FILE = join(
  import.meta.dirname,
  '../../../../packages/conformance/visits/after-visit-rules.json',
);

const CASES = [
  ...Object.entries(SAMPLE_AFTER_VISITS).map(([id, s]) => ({
    id,
    date: '2026-11-20',
    openFacts: ['lvef_percent', 'ecog', 'anc'],
    title: s.title,
    text: s.text,
  })),
  {
    id: 'typed-notes',
    date: '2026-11-20',
    openFacts: ['lvef_percent'],
    title: 'After-Visit Summary',
    text: 'Echo: LVEF 61%. Started letrozole today; stop tamoxifen.\nRepeat echo before 12/01/2026.\nFollow-up 12/18/2026',
  },
];

function reading(c: (typeof CASES)[number]) {
  const r = readAvsRules(
    { text: c.text, document: 'CLINICAL_NOTE', title: c.title, date: c.date },
    c.openFacts,
  );
  return {
    answers: r.answers.map((a) => ({
      id: a.candidate.id,
      value: a.candidate.value,
      quote: a.candidate.source.quote ?? '',
      open: a.open,
      ...(a.candidate.observedAt !== undefined && { observedAt: a.candidate.observedAt }),
    })),
    medications: r.medications.map((m) => ({
      drug: m.drug,
      therapyClass: m.therapyClass,
      status: m.status,
      quote: m.quote,
      ...(m.startOn !== undefined && { startOn: m.startOn }),
    })),
    procedures: r.procedures.map((p) => ({ kind: p.kind, quote: p.quote })),
    nextVisit: r.nextVisit ? { date: r.nextVisit.date, quote: r.nextVisit.quote } : null,
  };
}

describe('after-visit-rules conformance', () => {
  const content = `${JSON.stringify(
    {
      id: 'visits-after-visit-rules',
      description:
        'The deterministic After-Visit Summary reader (rules only, no model) on the synthetic summaries the demo uses. Every quote is a verbatim substring of the text.',
      sampleVisit: SAMPLE_VISIT,
      cases: CASES.map((c) => ({ ...c, expect: reading(c) })),
    },
    null,
    2,
  )}\n`;
  it('matches the shared file', () => {
    if (process.env.UPDATE_FIXTURES === '1') writeFileSync(FILE, content);
    expect(existsSync(FILE)).toBe(true);
    expect(readFileSync(FILE, 'utf8')).toBe(content);
  });
  it('quotes verbatim', () => {
    for (const c of CASES) {
      const r = reading(c);
      for (const q of [
        ...r.answers.map((a) => a.quote),
        ...r.medications.map((m) => m.quote),
        ...r.procedures.map((p) => p.quote),
      ])
        expect(c.text).toContain(q);
    }
  });
});
