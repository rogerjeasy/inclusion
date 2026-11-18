// A compiled program as a reviewer reads it: summary, rules, questions and burden items, each with
// its verbatim span, and the registry text the spans come from. Shared by the review queue and
// problem reports.
import type { CriteriaProgram1 } from '@inclusion/trials';
import { copy } from './copy';

export function ProgramView({
  program,
  registryText,
  flagged = [],
}: {
  program: CriteriaProgram1;
  registryText: string;
  /** Rule IDs to label "only one pass found this" (gate G4). */
  flagged?: readonly string[];
}) {
  return (
    <>
      <div className="stack tight">
        <h3>{copy.review.summary}</h3>
        <p>{program.plainSummary || copy.review.none}</p>
      </div>

      <div className="stack tight">
        <h3>{copy.review.rules}</h3>
        {program.hard.length === 0 && <p>{copy.review.none}</p>}
        <ul className="criteria">
          {program.hard.map((h) => (
            <li key={h.id}>
              {flagged.includes(h.id) && <span className="flag">{copy.review.onlyMarker}</span>}
              <span className="mono">
                {copy.review.rule(
                  h.id,
                  h.kind,
                  'fact' in h ? String(h.fact) : '',
                  h.op,
                  JSON.stringify((h as { value?: unknown }).value),
                  h.key !== false,
                )}
              </span>
              <q className="span">{h.span}</q>
            </li>
          ))}
        </ul>
      </div>

      <div className="stack tight">
        <h3>{copy.review.questions}</h3>
        {program.soft.length === 0 && <p>{copy.review.none}</p>}
        <ul className="criteria">
          {program.soft.map((q) => (
            <li key={q.id}>
              <span>
                <span className="mono">
                  {q.id} · {q.kind}
                </span>{' '}
                {q.question}
              </span>
              <span className="muted">{q.plainQuestion}</span>
              <q className="span">{q.span}</q>
            </li>
          ))}
        </ul>
      </div>

      <div className="stack tight">
        <h3>{copy.review.burden}</h3>
        {program.burden.length === 0 && <p>{copy.review.none}</p>}
        <ul className="criteria">
          {program.burden.map((b) => (
            <li key={b.item}>
              <span className="mono">
                {b.item} = {b.value}
              </span>
              <q className="span">{b.span}</q>
            </li>
          ))}
        </ul>
      </div>

      <details>
        <summary>{copy.review.registry}</summary>
        <pre className="scroll-x registry">{registryText}</pre>
      </details>
    </>
  );
}
