// Scripted judge answers for tests and the `fake` backend. They never call a model and their numbers
// are never published: they exist to prove the harness end to end (an oracle that answers every
// question with its label must score 100% after the validator) and to probe the scorers.
import type { DeidentifiedSummary, JudgeBatch, Verdict } from '../../apps/web/src/domain';
import type { ModelReply } from './model';

/**
 * A well-formed judge reply giving `verdictOf(question)` for each question, citing every listed
 * fact that the summary shows as known (what a careful model would cite).
 */
export function judgeReply(
  summary: DeidentifiedSummary,
  batch: JudgeBatch,
  verdictOf: (qhash: string) => Verdict,
): ModelReply {
  const lines = new Map(summary.lines.map((l) => [l.factId, l]));
  const items = batch.questions.map((q) => {
    const verdict = verdictOf(q.qhash);
    const cited =
      verdict === 'UNKNOWN'
        ? []
        : q.facts
            .map((f) => lines.get(f))
            .filter((l) => l !== undefined && !l.unknown)
            .map((l) => l?.label as string);
    return { id: q.label, verdict, facts: cited };
  });
  return { kind: 'TEXT', text: JSON.stringify(items) };
}
