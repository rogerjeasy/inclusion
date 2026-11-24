// The app's soft-question settler (apps/web/src/domain/engine/settle.ts): it decides some soft
// questions from the facts with no model, by strict sentence templates, and leaves the rest to
// the judge. The evaluation picks it up from the domain index when the checkout has it, and runs
// it before any judge; without it, the rules arm leaves every soft question open.
//
// Its signature is settleSoftQuestion(question, factIds, facts, now): Verdict | null, where
// `factIds` are the only facts it may read. The adapter keeps the evaluation working against an
// older checkout (no settler) and treats a settler that throws as "not settled".
import * as domain from '../../apps/web/src/domain';
import type { Facts, Verdict } from '../../apps/web/src/domain';

export type Settler = (
  question: string,
  factIds: readonly string[],
  facts: Facts,
  now: string,
) => Verdict | null;

/** A definite verdict, or null (open: send it on). */
export function settledVerdict(out: unknown): Verdict | null {
  return out === 'APPLIES' || out === 'DOES_NOT_APPLY' ? out : null;
}

export function settlerFrom(fn: unknown): Settler | null {
  if (typeof fn !== 'function') return null;
  return (question, factIds, facts, now) => {
    try {
      return settledVerdict((fn as (...a: unknown[]) => unknown)(question, factIds, facts, now));
    } catch {
      return null;
    }
  };
}

/** The app's settler, or null when the checkout does not have one. */
export async function loadSettler(): Promise<Settler | null> {
  return settlerFrom((domain as unknown as Record<string, unknown>).settleSoftQuestion);
}
