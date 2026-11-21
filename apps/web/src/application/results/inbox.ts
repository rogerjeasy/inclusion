// Results Before the Call: the inbox use cases (RBC-02). New resources from any source (portal
// re-pull, Health Connect, HealthKit, a FHIR file, a photo, the demo feed) go through one path:
// LOINC mapping → diff against the vault → narrative reading on the device → a delivery. Nothing is
// added to the patient's facts until they say so; then the engine re-screens and the door changes
// are worked out by the same deterministic code as everywhere else.
import type { FhirResource } from 'fhir/r4';
import {
  diffResults,
  labKey,
  reportKey,
  resultDoorChanges,
  testForFact,
  type HeldResults,
  type LabValue,
  type ResultDoorChanges,
  type ScreenInput,
} from '../../domain';
import {
  confirmFact,
  engineFacts,
  forge,
  type Candidate,
  type FactStore,
} from '../../records/facts';
import { mapFhir } from '../../records/fhir';
import {
  EMPTY_READING,
  readNarrativeRules,
  resultsOf,
  validateNarrative,
  type NarrativeReading,
} from '../../records/results';
import { samplePatient } from '../../records/samples';
import {
  EMPTY_RESULTS,
  HOLD_REMINDER_DAYS,
  MAX_DELIVERIES,
  MAX_HISTORY,
  type Delivery,
  type DeliverySource,
  type ReadReport,
  type ResultsVault,
} from './state';

/** Facts whose stored value is a ratio (× ULN), not the lab's own number: not trend history. */
const RATIO_FACTS = new Set(['bilirubin_x_uln', 'ast_x_uln', 'alt_x_uln']);

/** Every FHIR reference the facts were read from (current values, conflicts, disputed ones). */
function factRefs(facts: FactStore): string[] {
  const out: string[] = [];
  for (const f of Object.values(facts))
    for (const c of [f, ...(f.conflicts ?? []), ...(f.disputed ?? [])])
      if (c.source.ref) out.push(c.source.ref);
  return out;
}

/** What the vault holds, for the diff: the results history plus every source the facts name. */
export function heldOf(results: ResultsVault, facts: FactStore): HeldResults {
  return { labs: results.labs, reports: results.reports, refs: factRefs(facts) };
}

/**
 * The first history: lab values the facts already hold (with their dates), and for a sample patient
 * every coded value and report in its synthetic records. Run once, when the inbox is first opened.
 */
export function seedResults(facts: FactStore, sampleId: string | undefined): ResultsVault {
  const labs: LabValue[] = [];
  const reports: ResultsVault['reports'][number][] = [];
  const sample = sampleId ? samplePatient(sampleId) : undefined;
  if (sample) {
    const r = resultsOf(
      (sample.bundle.entry ?? []).flatMap((e) => (e.resource ? [e.resource as FhirResource] : [])),
    );
    labs.push(...r.labs);
    reports.push(...r.reports.map(({ kind, code, title, date }) => ({ kind, code, title, date })));
  }
  for (const f of Object.values(facts)) {
    const test = testForFact(f.id);
    const date = f.observedAt ?? f.source.date;
    if (!test || RATIO_FACTS.has(f.id) || typeof f.value !== 'number' || !date) continue;
    if (labs.some((l) => l.code === test.id && l.date === date)) continue;
    labs.push({
      code: test.id,
      value: f.value,
      unit: '',
      date,
      ...(f.source.ref !== undefined && { ref: f.source.ref }),
    });
  }
  return { ...EMPTY_RESULTS, labs, reports };
}

export interface IngestInput {
  readonly resources: readonly FhirResource[];
  readonly source: DeliverySource;
  readonly label: string;
  readonly id: string;
  /** ISO timestamp and the device's local date. */
  readonly nowIso: string;
  readonly today: string;
  /**
   * The on-device model's reading of a report with no section headers (ONLY_ON_DEVICE), or null
   * when no device model is available. Its sentences are quote-checked here.
   */
  readonly readWithModel?: (text: string) => Promise<string | null>;
  readonly dropped?: number;
}

export type IngestOutcome =
  | { readonly kind: 'NEW'; readonly delivery: Delivery; readonly results: ResultsVault }
  | { readonly kind: 'NOTHING_NEW'; readonly results: ResultsVault; readonly backfill: number };

async function readReport(
  text: string,
  readWithModel: IngestInput['readWithModel'],
): Promise<NarrativeReading> {
  const rules = readNarrativeRules(text);
  if (rules.method !== 'NONE' || !readWithModel) return rules;
  try {
    const reply = await readWithModel(text);
    return reply === null ? EMPTY_READING : validateNarrative(reply, text);
  } catch {
    // The report is still shown in full; only the highlighting is missing.
    return EMPTY_READING;
  }
}

/** One delivery's worth of new results, diffed against the vault. */
export async function ingest(
  results: ResultsVault,
  facts: FactStore,
  calm: ResultsVault['calm'],
  input: IngestInput,
): Promise<IngestOutcome> {
  const incoming = resultsOf(input.resources);
  const diff = diffResults(heldOf(results, facts), incoming);
  const history: ResultsVault = {
    ...results,
    labs: [...results.labs, ...diff.newLabs, ...diff.backfillLabs].slice(-MAX_HISTORY),
    reports: [
      ...results.reports,
      ...[...diff.newReports, ...diff.backfillReports].map(({ kind, code, title, date }) => ({
        kind,
        code,
        title,
        date,
      })),
    ].slice(-MAX_HISTORY),
  };
  const backfill = diff.backfillLabs.length + diff.backfillReports.length;
  if (diff.newLabs.length + diff.newReports.length === 0)
    return { kind: 'NOTHING_NEW', results: history, backfill };
  const reports: ReadReport[] = [];
  for (const r of diff.newReports)
    reports.push({ ...r, reading: await readReport(r.text, input.readWithModel) });
  const refs = new Set(
    [...diff.newLabs, ...diff.newReports].flatMap((x) => (x.ref ? [x.ref] : [])),
  );
  const candidates: Candidate[] = mapFhir(input.resources, input.today).candidates.filter(
    (c) => c.source.ref !== undefined && refs.has(c.source.ref),
  );
  const held = calm === 'AFTER_CALL';
  const delivery: Delivery = {
    id: input.id,
    at: input.nowIso,
    source: input.source,
    label: input.label,
    labs: diff.newLabs,
    reports,
    backfill,
    candidates,
    status: held ? 'HELD' : 'NEW',
    ...(input.dropped !== undefined && input.dropped > 0 && { dropped: input.dropped }),
  };
  const remindAt =
    held && !history.remindAt
      ? new Date(Date.parse(input.nowIso) + HOLD_REMINDER_DAYS * 86_400_000).toISOString()
      : history.remindAt;
  return {
    kind: 'NEW',
    delivery,
    results: {
      ...history,
      deliveries: [delivery, ...history.deliveries].slice(0, MAX_DELIVERIES),
      ...(remindAt !== undefined && { remindAt }),
    },
  };
}

/**
 * Folds an ingest outcome into the vault's latest results (not the snapshot it was read from): new
 * history is appended without repeats, the delivery is added once, and settings that changed in the
 * meantime (calm mode, the portal session) are kept unless the outcome brings a newer session.
 */
export function mergeOutcome(
  latest: ResultsVault,
  snapshot: ResultsVault,
  outcome: IngestOutcome,
): ResultsVault {
  const added = <T>(after: readonly T[], before: readonly T[]) => after.slice(before.length);
  const labKeys = new Set(latest.labs.map(labKey));
  const repKeys = new Set(latest.reports.map(reportKey));
  const labs = added(outcome.results.labs, snapshot.labs).filter((l) => !labKeys.has(labKey(l)));
  const reports = added(outcome.results.reports, snapshot.reports).filter(
    (r) => !repKeys.has(reportKey(r)),
  );
  const delivery = outcome.kind === 'NEW' ? outcome.delivery : null;
  const remindAt = latest.remindAt ?? outcome.results.remindAt;
  const portal =
    outcome.results.portal !== snapshot.portal ? outcome.results.portal : latest.portal;
  return {
    ...latest,
    labs: [...latest.labs, ...labs].slice(-MAX_HISTORY),
    reports: [...latest.reports, ...reports].slice(-MAX_HISTORY),
    deliveries:
      delivery && !latest.deliveries.some((d) => d.id === delivery.id)
        ? [delivery, ...latest.deliveries].slice(0, MAX_DELIVERIES)
        : latest.deliveries,
    ...(remindAt !== undefined && delivery?.status === 'HELD' && { remindAt }),
    ...(portal !== undefined && { portal }),
  };
}

/** The facts after the patient adds a delivery's values: forged from the records, then confirmed. */
export function factsWith(
  facts: FactStore,
  candidates: readonly Candidate[],
  at: string,
): FactStore {
  // A lab value is a measurement in time, not a disagreement: the newest one the patient added
  // becomes the fact, and the older ones live on in the trend (not as conflicts to resolve).
  const labs = new Map<string, Candidate>();
  const others: Candidate[] = [];
  for (const c of candidates) {
    if (!testForFact(c.id)) others.push(c);
    else if ((labs.get(c.id)?.observedAt ?? '') <= (c.observedAt ?? '')) labs.set(c.id, c);
  }
  let next: FactStore = forge(facts, others, at);
  for (const id of new Set(others.map((c) => c.id))) next = confirmFact(next, id, at);
  const out = { ...next };
  for (const [id, c] of labs) {
    const current = out[id];
    // A newer value the vault already holds (entered later by hand) is kept.
    if (current && (current.observedAt ?? '') > (c.observedAt ?? '')) continue;
    out[id] = { ...c, status: 'CONFIRMED', updatedAt: at };
  }
  return out;
}

/**
 * Door changes for adding these values: the engine before and after, on the same trials, location
 * and verdicts. Null when the trial list is not loaded or the engine refuses the input.
 */
export function doorsFor(
  input: ScreenInput,
  facts: FactStore,
  candidates: readonly Candidate[],
  at: string,
): ResultDoorChanges | null {
  if (input.trials.length === 0 || candidates.length === 0) return null;
  try {
    const next = engineFacts(factsWith(facts, candidates, at));
    return resultDoorChanges(input, next, [...new Set(candidates.map((c) => c.id))]);
  } catch {
    return null;
  }
}
