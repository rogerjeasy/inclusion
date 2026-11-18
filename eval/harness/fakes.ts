// Scripted judge answers for tests and the `fake` backend. They never call a model and their numbers
// are never published: they exist to prove the harness end to end (an oracle that answers every
// question with its label must score 100% after the validator) and to probe the scorers.
import type { DeidentifiedSummary, JudgeBatch, Verdict } from '../../apps/web/src/domain';
import type { ModelReply, ModelTask } from './model';

/**
 * The same careful answer, built from a judge task alone (its prompt and refs): question `qN`
 * answers `refs[N-1]`, citing the listed F labels that the prompt's FACTS do not show as UNKNOWN.
 */
export function promptOracle(task: ModelTask, verdictOf: (ref: string) => Verdict): ModelReply {
  const lines = task.prompt.split('\n');
  const unknown = new Set(
    lines.flatMap((l) => {
      const m = /^(F\d+) [^=]+=(.*)$/.exec(l);
      return m && (m[2] ?? '').startsWith('UNKNOWN') ? [m[1] as string] : [];
    }),
  );
  const items = lines.flatMap((l) => {
    const m = /^q(\d+) .*\[facts: ([^\]]*)\]$/.exec(l);
    if (!m) return [];
    const ref = task.refs[Number(m[1]) - 1];
    if (ref === undefined) return [];
    const verdict = verdictOf(ref);
    const labels = (m[2] ?? '').split(', ').filter((x) => x !== '' && !unknown.has(x));
    return [{ id: `q${m[1]}`, verdict, facts: verdict === 'UNKNOWN' ? [] : labels }];
  });
  return { kind: 'TEXT', text: JSON.stringify(items) };
}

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
