// Demo pack (cost control): the three demo patients are synthetic and fixed, so the answers to their
// trial questions are computed once per trial bundle on the server (eval/scripts/build-demo-pack.ts)
// and published as public data next to the bundle. A demo screens with them and never calls a cloud
// model. The pack applies only while the demo's confirmed facts are exactly the sample's: as soon as
// the person edits a fact, the remaining questions go to the on-device model only.
import type { Facts, Verdict, Verdicts } from '../../domain';

export const DEMO_PACK_VERSION = 1;
/** A pack older than this is not used (its date-dependent answers may have drifted). */
export const DEMO_PACK_MAX_AGE_DAYS = 14;

export interface DemoPackSample {
  /** factsSignature() of the sample's confirmed facts the answers were computed for. */
  readonly signature: string;
  readonly verdicts: Verdicts;
}

export interface DemoPack {
  readonly v: typeof DEMO_PACK_VERSION;
  readonly bundleVersion: number;
  readonly builtAt: string;
  readonly model: string;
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
    const { signature, verdicts } = s as Record<string, unknown>;
    if (typeof signature !== 'string' || typeof verdicts !== 'object' || verdicts === null)
      continue;
    const v: Record<string, Verdict> = {};
    for (const [q, x] of Object.entries(verdicts as Record<string, unknown>))
      if (typeof x === 'string' && VERDICTS.has(x)) v[q] = x as Verdict;
    samples[id] = { signature, verdicts: v };
  }
  return {
    v: DEMO_PACK_VERSION,
    bundleVersion: p.bundleVersion,
    builtAt: p.builtAt,
    model: typeof p.model === 'string' ? p.model : '',
    samples,
  };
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
 * The pack's answers for this demo, or null when they don't apply: wrong bundle, too old, unknown
 * sample, or facts that differ from the sample's (the person edited them).
 */
export function packVerdicts(
  pack: DemoPack | null,
  sampleId: string | undefined,
  facts: Facts,
  bundleVersion: number | null,
  now: Date,
): Verdicts | null {
  if (!pack || !sampleId || pack.bundleVersion !== bundleVersion) return null;
  if (now.getTime() - Date.parse(pack.builtAt) > DEMO_PACK_MAX_AGE_DAYS * 86_400_000) return null;
  const s = pack.samples[sampleId];
  if (!s || s.signature !== factsSignature(facts)) return null;
  return s.verdicts;
}

/**
 * Whether a pack with answers for this sample exists for this trial list (whatever the facts). A
 * pack that answered nothing for the sample counts as not ready.
 */
export function packAvailable(
  pack: DemoPack | null,
  bundleVersion: number | null,
  now: Date,
  sampleId?: string,
): boolean {
  if (pack === null || pack.bundleVersion !== bundleVersion) return false;
  if (now.getTime() - Date.parse(pack.builtAt) > DEMO_PACK_MAX_AGE_DAYS * 86_400_000) return false;
  if (sampleId === undefined) return true;
  const s = pack.samples[sampleId];
  return s !== undefined && Object.keys(s.verdicts).length > 0;
}
