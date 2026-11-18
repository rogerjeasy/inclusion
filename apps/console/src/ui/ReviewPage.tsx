import { useCallback, useEffect, useState } from 'react';
import { editableJson, findingLabel, parseEdits } from '../review/edits';
import type {
  GateFinding,
  ReviewDecision,
  ReviewDetail,
  ReviewPort,
  ReviewResult,
  ReviewSummary,
} from '../review/types';
import { copy } from './copy';

type ListState = ReviewSummary[] | 'loading' | 'failed';

export function ReviewPage({ review }: { review: ReviewPort }) {
  const [list, setList] = useState<ListState>('loading');
  const [open, setOpen] = useState<string | undefined>();

  const refresh = useCallback(() => {
    setList('loading');
    review.listOpen().then(
      (l) => setList([...l]),
      () => setList('failed'),
    );
  }, [review]);
  useEffect(refresh, [refresh]);

  if (open !== undefined) {
    return (
      <ReviewDetailView
        review={review}
        nctId={open}
        onBack={() => {
          setOpen(undefined);
          refresh();
        }}
      />
    );
  }

  return (
    <section className="card stack" aria-labelledby="review-h">
      <div className="cluster spread">
        <h2 id="review-h">{copy.review.heading}</h2>
        <button className="btn quiet" onClick={refresh}>
          {copy.review.refresh}
        </button>
      </div>
      {list === 'loading' && <p role="status">{copy.loading}</p>}
      {list === 'failed' && (
        <p role="alert" className="alert">
          {copy.review.failed}
        </p>
      )}
      {Array.isArray(list) && list.length === 0 && <p>{copy.review.empty}</p>}
      {Array.isArray(list) && list.length > 0 && (
        <ul className="list">
          {list.map((r) => (
            <li key={r.nctId} className="row">
              <div className="stack tight">
                <span className="mono">{r.nctId}</span>
                <span>{r.title}</span>
                <span className="muted">
                  {copy.review.reason[r.reason]}
                  {r.failures.length > 0 &&
                    ` · ${r.failures.map(findingLabel).slice(0, 3).join(', ')}`}
                </span>
              </div>
              <button className="btn" onClick={() => setOpen(r.nctId)}>
                {copy.review.open}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Findings({ title, items }: { title: string; items: readonly GateFinding[] }) {
  if (items.length === 0) return null;
  return (
    <div className="stack tight">
      <h3>{title}</h3>
      <ul className="findings">
        {items.map((f, i) => (
          <li key={`${f.gate}-${f.code}-${i}`} className="mono">
            {findingLabel(f)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReviewDetailView({
  review,
  nctId,
  onBack,
}: {
  review: ReviewPort;
  nctId: string;
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<ReviewDetail | 'loading' | 'gone'>('loading');
  const [editing, setEditing] = useState<string | undefined>();
  const [badEdits, setBadEdits] = useState(false);
  const [note, setNote] = useState('');
  const [override, setOverride] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReviewResult | 'error' | undefined>();

  useEffect(() => {
    review.get(nctId).then(
      (d) => setDetail(d ?? 'gone'),
      () => setDetail('gone'),
    );
  }, [review, nctId]);

  const send = (input: Omit<ReviewDecision, 'nctId' | 'note' | 'overrideWarnings'>) => {
    setBusy(true);
    setResult(undefined);
    review
      .decide({
        nctId,
        ...input,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(override ? { overrideWarnings: true } : {}),
      })
      .then(setResult, () => setResult('error'))
      .finally(() => setBusy(false));
  };

  const saveEdit = () => {
    if (editing === undefined) return;
    const parsed = parseEdits(editing);
    setBadEdits(!parsed.ok);
    if (parsed.ok) send({ action: 'EDIT', edits: parsed.edits });
  };

  const done =
    result !== undefined &&
    result !== 'error' &&
    ['PUBLISH', 'REJECTED', 'STALE'].includes(result.outcome);

  return (
    <section className="card stack" aria-labelledby="detail-h">
      <div>
        <button className="btn quiet" onClick={onBack}>
          {copy.review.back}
        </button>
      </div>
      {detail === 'loading' && <p role="status">{copy.loading}</p>}
      {detail === 'gone' && (
        <p role="alert" className="alert">
          {copy.review.gone}
        </p>
      )}
      {typeof detail === 'object' && (
        <>
          <div className="stack tight">
            <h2 id="detail-h" className="mono">
              {detail.nctId}
            </h2>
            <p>{detail.program.title}</p>
            <p className="muted">{copy.review.reason[detail.reason]}</p>
          </div>

          <div className="stack tight">
            <h3>{copy.review.findings}</h3>
            {detail.failures.length === 0 ? (
              <p>{copy.review.noFindings}</p>
            ) : (
              <ul className="findings">
                {detail.failures.map((f, i) => (
                  <li key={i} className="mono">
                    {findingLabel(f)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {detail.doubleCompile !== undefined && (
            <div className="stack tight">
              <h3>{copy.review.doubleCompile}</h3>
              <p>
                {copy.review.agreement(
                  detail.doubleCompile.agreement,
                  detail.doubleCompile.threshold,
                )}
              </p>
              {detail.doubleCompile.onlyA.length > 0 && (
                <p>
                  {copy.review.onlyA}{' '}
                  <span className="mono">{detail.doubleCompile.onlyA.join(', ')}</span>
                </p>
              )}
              {detail.doubleCompile.onlyB.length > 0 && (
                <>
                  <p>{copy.review.onlyB}</p>
                  <ul className="findings">
                    {detail.doubleCompile.onlyB.map((l, i) => (
                      <li key={`${l}-${i}`} className="mono">
                        {l}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          <div className="stack tight">
            <h3>{copy.review.summary}</h3>
            <p>{detail.program.plainSummary || copy.review.none}</p>
          </div>

          <div className="stack tight">
            <h3>{copy.review.rules}</h3>
            {detail.program.hard.length === 0 && <p>{copy.review.none}</p>}
            <ul className="criteria">
              {detail.program.hard.map((h) => (
                <li key={h.id}>
                  {detail.doubleCompile?.onlyA.includes(h.id) && (
                    <span className="flag">{copy.review.onlyMarker}</span>
                  )}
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
            {detail.program.soft.length === 0 && <p>{copy.review.none}</p>}
            <ul className="criteria">
              {detail.program.soft.map((q) => (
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
            {detail.program.burden.length === 0 && <p>{copy.review.none}</p>}
            <ul className="criteria">
              {detail.program.burden.map((b) => (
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
            <pre className="scroll-x registry">{detail.registryText}</pre>
          </details>

          {!done && (
            <div className="stack">
              {editing !== undefined && (
                <label className="stack tight">
                  <span className="muted">{copy.review.editHelp}</span>
                  <textarea
                    className="mono editor"
                    value={editing}
                    onChange={(e) => setEditing(e.target.value)}
                    rows={18}
                    spellCheck={false}
                  />
                </label>
              )}
              {badEdits && (
                <p role="alert" className="alert">
                  {copy.review.badEdits}
                </p>
              )}
              <label className="stack tight">
                <span>{copy.review.note}</span>
                <input
                  className="input"
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              {result !== undefined && result !== 'error' && result.warnings.length > 0 && (
                <label className="cluster">
                  <input
                    type="checkbox"
                    checked={override}
                    onChange={(e) => setOverride(e.target.checked)}
                  />
                  <span>{copy.review.override}</span>
                </label>
              )}
              <div className="cluster">
                {editing === undefined ? (
                  <>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => send({ action: 'ACCEPT' })}
                    >
                      {copy.review.accept}
                    </button>
                    <button
                      className="btn quiet"
                      disabled={busy}
                      onClick={() => setEditing(editableJson(detail.program))}
                    >
                      {copy.review.edit}
                    </button>
                    <button
                      className="btn quiet danger"
                      disabled={busy}
                      onClick={() => send({ action: 'REJECT' })}
                    >
                      {copy.review.reject}
                    </button>
                  </>
                ) : (
                  <>
                    <button className="btn" disabled={busy} onClick={saveEdit}>
                      {copy.review.saveEdit}
                    </button>
                    <button
                      className="btn quiet"
                      disabled={busy}
                      onClick={() => setEditing(undefined)}
                    >
                      {copy.review.cancelEdit}
                    </button>
                  </>
                )}
                {busy && <p role="status">{copy.review.working}</p>}
              </div>
            </div>
          )}

          {result === 'error' && (
            <p role="alert" className="alert">
              {copy.review.error}
            </p>
          )}
          {result !== undefined && result !== 'error' && (
            <div className="stack tight" role="status">
              <p>{copy.review.outcome[result.outcome]}</p>
              <Findings title={copy.review.problems} items={result.failures} />
              <Findings title={copy.review.warnings} items={result.warnings} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
