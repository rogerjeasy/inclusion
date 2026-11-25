// Visit Loop conformance (packages/conformance/visits): the agenda ranking and the proactive Door
// Check trigger, checked identically on web, Android and iOS. The expectations are generated from
// this (reference) implementation with UPDATE_FIXTURES=1 and reviewed by hand.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { publicDrugPrompt } from '../../records/drugExplainer';
import type { AgendaContribution } from './agendaContribution';
import { polishPrompt, validatePolish, type AgendaLine } from './agendaPolish';
import type { DoorCheckSummary } from './doorCheck';
import {
  buildAgenda,
  doorAlert,
  nearestClosingKm,
  proactiveDoorChecks,
  type DoorAlert,
  type MedicationMention,
  type VisitAgendaInput,
} from './visitLoop';

const DIR = join(import.meta.dirname, '../../../../../packages/conformance/visits');
const update = process.env.UPDATE_FIXTURES === '1';

interface Suite<I> {
  id: string;
  description: string;
  cases: { id: string; description: string; input: I; expect?: unknown }[];
}

function run<I>(file: string, compute: (input: I) => unknown) {
  const path = join(DIR, file);
  const suite = JSON.parse(readFileSync(path, 'utf8')) as Suite<I>;
  describe(suite.id, () => {
    for (const c of suite.cases) {
      it(c.id, () => {
        const out = compute(c.input);
        if (update) c.expect = out;
        else expect(out).toEqual(c.expect);
      });
    }
    afterAll(() => {
      if (update) writeFileSync(path, `${JSON.stringify(suite, null, 2)}\n`);
    });
  });
}

type AgendaInput = VisitAgendaInput & { extra: AgendaContribution[] };
run<AgendaInput>('agenda-ranking.json', (input) => buildAgenda(input, input.extra));

interface DoorInput {
  today: string;
  startOn?: string;
  meds: MedicationMention[];
  alerted: string[];
  closesByClass: Record<string, string[]>;
  distances: Record<string, number>;
}
run<DoorInput>('proactive-door-check.json', (input) => {
  const checks = proactiveDoorChecks(input.meds, input.alerted);
  const alerts: (Pick<DoorAlert, 'therapyClass' | 'drug' | 'closes' | 'expiresOn'> & {
    nearestKm: number | null;
  })[] = [];
  for (const c of checks) {
    const summary: DoorCheckSummary = {
      label: c.drug,
      therapyClass: c.therapyClass,
      closes: (input.closesByClass[c.therapyClass] ?? []).map((nctId) => ({
        nctId,
        title: nctId,
        spans: [],
      })),
      opens: [],
      shifts: 0,
      before: 0,
    };
    const a = doorAlert(
      summary,
      c.drug,
      new Map(Object.entries(input.distances)),
      input.today,
      'AT',
      input.startOn,
    );
    if (a)
      alerts.push({
        therapyClass: a.therapyClass,
        drug: a.drug,
        closes: a.closes,
        expiresOn: a.expiresOn,
        nearestKm: nearestClosingKm(a),
      });
  }
  return { checks, alerts };
});

run<{ drug: string; language: string }>('drug-explainer.json', (input) => {
  const p = publicDrugPrompt(input.drug, input.language);
  return p ? { drug: p.drug, therapyClass: p.therapyClass, text: p.text } : null;
});

run<{ language: string; lines: AgendaLine[]; reply: unknown }>('agenda-polish.json', (input) => ({
  prompt: polishPrompt(input.lines, input.language),
  accepted: validatePolish(input.lines, input.reply),
}));
