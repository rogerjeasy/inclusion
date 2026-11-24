// Demo pack (cost control): the three demo patients are synthetic and fixed, so the answers to their
// trial questions are computed in advance (eval/scripts/build-demo-pack.ts) and published as public
// data next to the bundle. A demo screens with them first; whatever is left goes to the live judge.
// Answers are keyed by qhash, a hash of the question text, so a pack built for an earlier trial list
// still answers every question that list shares with the current one. An answer applies only while
// the model would see exactly the same input: the demo's confirmed facts are the sample's, and the
// de-identified summary (which counts whole months since each date) is byte-for-byte the one the
// pack was built from. As soon as the person edits a fact, the pack no longer applies.
import { summarize, type Facts, type Verdict, type Verdicts } from '../../domain';

export const DEMO_PACK_VERSION = 1;
/**
 * A pack without the summary it was built from (the first format) is used for this long only,
 * because its date-dependent answers may have drifted.
 */
export const DEMO_PACK_MAX_AGE_DAYS = 14;
/** How many earlier trial lists a demo looks back for a pack when the current one has none. */
export const DEMO_PACK_LOOKBACK = 3;

export interface DemoPackSample {
  /** factsSignature() of the sample's confirmed facts the answers were computed for. */
  readonly signature: string;
  readonly verdicts: Verdicts;
  /** The de-identified summary text the model was given (absent in the first format). */
  readonly summary?: string;
  /** Which model answered each question: an index into the pack's `models`. */
  readonly answeredBy?: Readonly<Record<string, number>>;
}

export interface DemoPack {
  readonly v: typeof DEMO_PACK_VERSION;
  readonly bundleVersion: number;
  readonly builtAt: string;
  readonly model: string;
  /** Every model that answered something in this pack (see DemoPackSample.answeredBy). */
  readonly models?: readonly string[];
  readonly samples: Readonly<Record<string, DemoPackSample>>;
}

/** /bundles/oncology-us-v{N}.demo.json, next to the bundle it was computed for. */
export const demoPackPath = (bundleVersion: number) =>
  `/bundles/oncology-us-v${bundleVersion}.demo.json`;

const VERDICTS: ReadonlySet<string> = new Set<Verdict>(['APPLIES', 'DOES_NOT_APPLY', 'UNKNOWN']);

/** Narrows untrusted JSON; anything off means "no pack". */
export function parseDemoPack(raw: unknown): DemoPack | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (p.v !== DEMO_PACK_VERSION || typeof p.bundleVersion !== 'number') return null;
  if (typeof p.builtAt !== 'string' || Number.isNaN(Date.parse(p.builtAt))) return null;
  if (typeof p.samples !== 'object' || p.samples === null) return null;
  const samples: Record<string, DemoPackSample> = {};
  for (const [id, s] of Object.entries(p.samples as Record<string, unknown>)) {
    if (typeof s !== 'object' || s === null) continue;
    const { signature, verdicts, summary, answeredBy } = s as Record<string, unknown>;
    if (typeof signature !== 'string' || typeof verdicts !== 'object' || verdicts === null)
      continue;
    const v: Record<string, Verdict> = {};
    for (const [q, x] of Object.entries(verdicts as Record<string, unknown>))
      if (typeof x === 'string' && VERDICTS.has(x)) v[q] = x as Verdict;
    const by: Record<string, number> = {};
    if (typeof answeredBy === 'object' && answeredBy !== null)
      for (const [q, i] of Object.entries(answeredBy as Record<string, unknown>))
        if (Number.isInteger(i) && (i as number) >= 0 && Object.hasOwn(v, q)) by[q] = i as number;
    samples[id] = {
      signature,
      verdicts: v,
      ...(typeof summary === 'string' && { summary }),
      ...(Object.keys(by).length > 0 && { answeredBy: by }),
    };
  }
  const models = Array.isArray(p.models)
    ? p.models.filter((m): m is string => typeof m === 'string')
    : undefined;
  return {
    v: DEMO_PACK_VERSION,
    bundleVersion: p.bundleVersion,
    builtAt: p.builtAt,
    model: typeof p.model === 'string' ? p.model : '',
    ...(models !== undefined && { models }),
    samples,
  };
}

/** The trial lists a demo tries, newest first: this one, then a few before it. */
export function demoPackVersions(bundleVersion: number): number[] {
  const out: number[] = [];
  for (let v = bundleVersion; v >= 1 && out.length <= DEMO_PACK_LOOKBACK; v--) out.push(v);
  return out;
}

/** The model that prepared one answer, or the pack's model when the pack doesn't say. */
export function packModel(pack: DemoPack, sampleId: string, qhash: string): string {
  const i = pack.samples[sampleId]?.answeredBy?.[qhash];
  return (i !== undefined ? pack.models?.[i] : undefined) ?? pack.model;
}

/** A pack for a newer trial list than this one is never used. */
const packUsable = (pack: DemoPack, bundleVersion: number | null): boolean =>
  bundleVersion !== null && pack.bundleVersion <= bundleVersion;

function sampleFresh(pack: DemoPack, s: DemoPackSample, now: Date): boolean {
  if (s.summary !== undefined) return true;
  return now.getTime() - Date.parse(pack.builtAt) <= DEMO_PACK_MAX_AGE_DAYS * 86_400_000;
}

/**
 * A canonical text of the confirmed facts: one line per fact, sorted by ID, with everything the
 * de-identified summary reads (value, date, qualifier, completeness). Identical on web, Android and
 * iOS (checked by the shared records fixtures).
 */
export function factsSignature(facts: Facts): string {
  return Object.keys(facts)
    .sort()
    .map((id) => {
      const f = facts[id];
      if (!f) return '';
      return `${id}=${JSON.stringify(f.value)}|${f.observedAt ?? ''}|${f.qualifier ?? ''}|${f.complete === true ? 1 : 0}`;
    })
    .join('\n');
}

/**
 * The pack's answers for this demo, or null when they don't apply: a pack for a newer trial list,
 * an unknown sample, facts that differ from the sample's (the person edited them), or a summary that
 * changed since (a month went by), or, for a pack without summaries, one older than 14 days.
 * `today` is the screening date (YYYY-MM-DD) the summary is computed for.
 */
export function packVerdicts(
  pack: DemoPack | null,
  sampleId: string | undefined,
  facts: Facts,
  bundleVersion: number | null,
  now: Date,
  today: string = now.toISOString().slice(0, 10),
): Verdicts | null {
  if (!pack || !sampleId || !packUsable(pack, bundleVersion)) return null;
  const s = pack.samples[sampleId];
  if (!s || s.signature !== factsSignature(facts) || !sampleFresh(pack, s, now)) return null;
  if (s.summary !== undefined && summarize(facts, today).text !== s.summary) return null;
  return s.verdicts;
}

/**
 * Whether a usable pack with answers for this sample exists (whatever the facts). A pack that
 * answered nothing for the sample counts as not ready.
 */
export function packAvailable(
  pack: DemoPack | null,
  bundleVersion: number | null,
  now: Date,
  sampleId?: string,
): boolean {
  if (pack === null || !packUsable(pack, bundleVersion)) return false;
  if (sampleId === undefined)
    return (
      Object.values(pack.samples).some((s) => s.summary !== undefined) ||
      now.getTime() - Date.parse(pack.builtAt) <= DEMO_PACK_MAX_AGE_DAYS * 86_400_000
    );
  const s = pack.samples[sampleId];
  return s !== undefined && sampleFresh(pack, s, now) && Object.keys(s.verdicts).length > 0;
}
