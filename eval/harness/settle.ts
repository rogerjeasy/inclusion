// The soft-question settler, when the app has one: `settleSoftQuestion` decides some soft
// questions from the facts with no model (apps/web/src/domain/engine/settle.ts, being added
// separately). The evaluation picks it up if it exists, from the domain index or from that file,
// and runs it before any judge; until then the rules arm leaves every soft question open.
//
// Its signature is not fixed yet. The adapter calls it as (question, facts, now) with the app's
// SoftQuestion shape and accepts a Verdict, a Truth, an object carrying either, or nothing. If the
// real signature differs, change `settlerFrom` only; a settler that throws counts as "not settled".
import * as domain from '../../apps/web/src/domain';
import type { Facts, SoftQuestion, Truth, Verdict } from '../../apps/web/src/domain';

export type Settler = (question: SoftQuestion, facts: Facts, now: string) => Verdict | null;

const VERDICTS: readonly string[] = ['APPLIES', 'DOES_NOT_APPLY'];
const TRUTHS: Readonly<Record<string, Verdict>> = { TRUE: 'APPLIES', FALSE: 'DOES_NOT_APPLY' };

/** A definite verdict from whatever the settler returned, or null (open: send it on). */
export function settledVerdict(out: unknown): Verdict | null {
  const v =
    out !== null && typeof out === 'object'
      ? ((out as { verdict?: unknown; truth?: unknown }).verdict ??
        (out as { truth?: unknown }).truth)
      : out;
  if (typeof v !== 'string') return null;
  if (VERDICTS.includes(v)) return v as Verdict;
  return TRUTHS[v as Truth] ?? null;
}

export function settlerFrom(fn: unknown): Settler | null {
  if (typeof fn !== 'function') return null;
  return (question, facts, now) => {
    try {
      return settledVerdict((fn as (...a: unknown[]) => unknown)(question, facts, now));
    } catch {
      return null;
    }
  };
}

/** The app's settler, or null when the checkout does not have one yet. */
export async function loadSettler(): Promise<Settler | null> {
  const fromIndex = settlerFrom((domain as unknown as Record<string, unknown>).settleSoftQuestion);
  if (fromIndex) return fromIndex;
  // A computed specifier, so the type checker does not require the file to exist yet.
  const path = '../../apps/web/src/domain/engine/settle.ts';
  try {
    const mod = (await import(/* @vite-ignore */ path)) as Record<string, unknown>;
    return settlerFrom(mod.settleSoftQuestion);
  } catch {
    return null;
  }
}
