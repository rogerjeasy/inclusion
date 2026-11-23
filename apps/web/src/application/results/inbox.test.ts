// Results Before the Call: the inbox use cases with the synthetic demo feed, calm mode, adding values
// to facts, the questions, the agenda export and the explainer's public-only prompt.
import type { FhirResource } from 'fhir/r4';
import { cleanExplanation, publicTestPrompt } from '../../domain';
import { forge } from '../../records/facts';
import { mapFhir } from '../../records/fhir';
import { demoFeed, validatePhoto } from '../../records/results';
import { samplePatient } from '../../records/samples';
import { resultsAgendaItems } from './agenda';
import { doorAnnouncements } from './announce';
import { factsWith, ingest, seedResults } from './inbox';
import { deliveryQuestions } from './questions';
import { resultsReminderDue, release, setCalm, type ResultsVault } from './state';

const resourcesOf = (i: number): FhirResource[] =>
  (demoFeed('rosa')[i]?.bundle.entry ?? []).flatMap((e) =>
    e.resource ? [e.resource as FhirResource] : [],
  );

const rosaFacts = () => {
  const s = samplePatient('rosa');
  if (!s) throw new Error('no rosa');
  const imp = mapFhir(
    (s.bundle.entry ?? []).flatMap((e) => (e.resource ? [e.resource as FhirResource] : [])),
    '2026-11-21',
  );
  return forge({}, imp.candidates, '2026-11-21T00:00:00Z');
};

const input = (i: number, id: string, nowIso = '2026-11-21T22:00:00.000Z') => ({
  resources: resourcesOf(i),
  source: 'DEMO' as const,
  label: 'Synthetic portal',
  id,
  nowIso,
  today: nowIso.slice(0, 10),
});

describe('results inbox', () => {
  it('seeds the history from the sample records and shows only what is new', async () => {
    const facts = rosaFacts();
    const seed = seedResults(facts, 'rosa');
    expect(seed.labs.some((l) => l.code === 'anc' && l.value === 2.1)).toBe(true);
    const first = await ingest(seed, facts, undefined, input(0, 'd1'));
    expect(first.kind).toBe('NEW');
    if (first.kind !== 'NEW') return;
    expect(first.delivery.labs.map((l) => l.code).sort()).toEqual([
      'anc',
      'cea',
      'hemoglobin',
      'platelets',
      'wbc',
    ]);
    expect(first.delivery.candidates.map((c) => c.id).sort()).toEqual([
      'anc',
      'hemoglobin',
      'platelets',
    ]);
    // The same delivery again: nothing new.
    const again = await ingest(first.results, facts, undefined, input(0, 'd2'));
    expect(again.kind).toBe('NOTHING_NEW');
  });

  it('reads the CT report verbatim and writes neutral questions', async () => {
    const facts = rosaFacts();
    const one = await ingest(seedResults(facts, 'rosa'), facts, undefined, input(0, 'd1'));
    if (one.kind !== 'NEW') throw new Error('expected new');
    const two = await ingest(one.results, facts, undefined, input(1, 'd2'));
    if (two.kind !== 'NEW') throw new Error('expected new');
    const ct = two.delivery.reports[0];
    expect(ct?.reading.changes[0]).toBe(
      'New 6 mm nodule in the left upper lobe, too small to characterize.',
    );
    const qs = deliveryQuestions(two.delivery, two.results.labs).map((q) => q.key);
    expect(qs).toContain('inbox.q.whatChanged');
    expect(qs).toContain('inbox.q.labChange');
    expect(qs).toContain('inbox.q.term');
  });

  it('calm mode holds new results and reminds later; the team calling releases them', async () => {
    const facts = rosaFacts();
    const seed: ResultsVault = setCalm(seedResults(facts, 'rosa'), 'AFTER_CALL');
    const out = await ingest(seed, facts, seed.calm, input(0, 'd1'));
    if (out.kind !== 'NEW') throw new Error('expected new');
    expect(out.delivery.status).toBe('HELD');
    expect(resultsReminderDue(out.results, new Date('2026-11-22T00:00:00Z'))).toBe(false);
    expect(resultsReminderDue(out.results, new Date('2026-11-24T00:00:00Z'))).toBe(true);
    expect(
      resultsAgendaItems(out.results, new Date('2026-11-22T00:00:00Z')).map((a) => a.messageKey),
    ).toEqual(['inbox.agenda.held']);
    const shown = release(out.results);
    expect(shown.deliveries[0]?.status).toBe('NEW');
    expect(shown.remindAt).toBeUndefined();
  });

  it('adding values makes the newest lab the confirmed fact, without conflicts', async () => {
    const facts = rosaFacts();
    const out = await ingest(seedResults(facts, 'rosa'), facts, undefined, input(1, 'd2'));
    if (out.kind !== 'NEW') throw new Error('expected new');
    const next = factsWith(facts, out.delivery.candidates, '2026-11-21T22:00:00Z');
    expect(next.anc).toMatchObject({ value: 1.8, status: 'CONFIRMED', observedAt: '2026-11-19' });
    expect(next.anc?.conflicts).toBeUndefined();
  });

  it('announces door changes per rule group and exports agenda items', () => {
    const delivery = {
      id: 'd2',
      at: '2026-11-21T22:00:00.000Z',
      source: 'DEMO' as const,
      label: 'Synthetic portal',
      labs: [{ code: 'anc', value: 1.8, unit: '10*3/uL', date: '2026-11-19', low: 1.5, high: 8 }],
      reports: [],
      backfill: 0,
      candidates: [],
      status: 'ADDED' as const,
      doors: {
        opened: [
          { nctId: 'NCT1', from: 'NOT_A_MATCH' as const, to: 'NEEDS_CONVERSATION' as const },
        ],
        closed: [],
        shifted: [],
        rules: [{ category: 'BLOOD_COUNT' as const, nowPass: ['NCT1', 'NCT2'], nowFail: [] }],
      },
    };
    const history = [
      { code: 'anc', value: 0.9, unit: '10*3/uL', date: '2026-11-06', low: 1.5, high: 8 },
      delivery.labs[0] as (typeof delivery.labs)[number],
    ];
    const a = doorAnnouncements(delivery, history);
    expect(a).toEqual([
      expect.objectContaining({ category: 'BLOOD_COUNT', back: true, nowPass: ['NCT1', 'NCT2'] }),
    ]);
    const items = resultsAgendaItems(
      { v: 1, labs: history, reports: [], deliveries: [delivery] },
      new Date('2026-11-22T00:00:00Z'),
    );
    expect(items.map((i) => i.kind)).toContain('door');
    expect(items.every((i) => i.urgency >= 0 && i.urgency <= 3 && i.sourceRef !== '')).toBe(true);
    expect(items[0]?.urgency).toBeGreaterThanOrEqual(items[items.length - 1]?.urgency ?? 0);
    // Older than the agenda window: left off.
    expect(
      resultsAgendaItems(
        { v: 1, labs: [], reports: [], deliveries: [delivery] },
        new Date('2027-03-01'),
      ),
    ).toEqual([]);
  });
});

describe('results on the visit agenda', () => {
  it('asks about each test once, from the newest delivery, so an older value never repeats', async () => {
    const facts = rosaFacts();
    const one = await ingest(seedResults(facts, 'rosa'), facts, undefined, input(0, 'd1'));
    const two = await ingest(
      one.results,
      facts,
      undefined,
      input(1, 'd2', '2026-11-22T22:00:00.000Z'),
    );
    const items = resultsAgendaItems(two.results, new Date('2026-11-23T00:00:00Z'));
    const outside = items.filter((i) => i.messageKey === 'inbox.q.labOutside');
    const tests = outside.map((i) => i.params.test);
    // No test twice (CEA and Hb were outside the range in both deliveries).
    expect(new Set(tests).size).toBe(tests.length);
    // ANC is back inside its range in the newest delivery: no "outside the range" question for it.
    expect(tests).not.toContain('ANC');
    expect(items.filter((i) => i.messageKey === 'inbox.q.labTrials').length).toBeLessThanOrEqual(1);
  });
});

describe('public test explainer prompt', () => {
  it('is built only from the public table', () => {
    const p = publicTestPrompt('cea', 'fr');
    expect(p?.text).toContain('carcinoembryonic antigen (CEA)');
    expect(p?.text).toContain('French');
    expect(p?.text).toContain('2039-6');
    expect(publicTestPrompt('my CEA was 4.1', 'en')).toBeNull();
    // @ts-expect-error: a plain string is not a PublicTestPrompt
    const notAPrompt: import('../../domain').PublicTestPrompt = 'What is CEA? Mine is 4.1';
    expect(notAPrompt).toBeTruthy();
  });

  it('cleans a model reply', () => {
    expect(cleanExplanation('**CEA** is a protein.')).toBeNull();
    expect(cleanExplanation('**CEA** is a protein some cancers make, measured in blood.')).toBe(
      'CEA is a protein some cancers make, measured in blood.',
    );
  });
});

describe('photo of a paper report', () => {
  const reply = JSON.stringify({
    title: 'CBC',
    date: '2026-11-19',
    labs: [
      { name: 'Absolute neutrophils', value: 1.8, unit: '10*3/uL', low: 1.5, high: 8 },
      { name: 'Mystery marker', value: 3, unit: 'x' },
      { name: 'Platelets', value: 999, unit: '10*3/uL' },
    ],
    impression: ['New 6 mm nodule.', 'You will be fine.'],
    comparison: [],
  });

  it('keeps values printed on the photo and sentences found on it', () => {
    const words = 'CBC Absolute neutrophils 1.8 10*3/uL Platelets 165 IMPRESSION New 6 mm nodule.';
    const r = validatePhoto(reply, words, '2026-11-21', 'p1');
    expect(r.labs).toBe(1);
    expect(r.sentences).toBe(1);
    expect(r.dropped).toBe(3);
  });

  it('drops every sentence when the photo’s words cannot be checked', () => {
    const r = validatePhoto(reply, null, '2026-11-21', 'p1');
    expect(r.sentences).toBe(0);
    expect(r.labs).toBe(2);
  });
});
