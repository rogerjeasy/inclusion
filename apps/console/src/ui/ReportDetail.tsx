// One problem report (OPS-02) next to the trial as patients have it, with the reviewer's three
// decisions: open a review of the trial, mark the report resolved, or dismiss it.
import { useEffect, useState } from 'react';
import type { ProblemReportDetail, ReportAction, ReportsPort } from '../review/types';
import { copy } from './copy';
import { ProgramView } from './ProgramView';

type Done = { action: ReportAction } | 'error';

export function ReportDetailView({
  reports,
  id,
  onBack,
}: {
  reports: ReportsPort;
  id: string;
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<ProblemReportDetail | 'loading' | 'gone'>('loading');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | undefined>();

  useEffect(() => {
    reports.get(id).then(
      (d) => setDetail(d ?? 'gone'),
      () => setDetail('gone'),
    );
  }, [reports, id]);

  const decide = (action: ReportAction) => {
    setBusy(true);
    setDone(undefined);
    reports
      .decide({ id, action, ...(note.trim() ? { note: note.trim() } : {}) })
      .then(
        () => setDone({ action }),
        () => setDone('error'),
      )
      .finally(() => setBusy(false));
  };

  return (
    <section className="card stack" aria-labelledby="report-h">
      <div>
        <button className="btn quiet" onClick={onBack}>
          {copy.review.back}
        </button>
      </div>
      {detail === 'loading' && <p role="status">{copy.loading}</p>}
      {detail === 'gone' && (
        <p role="alert" className="alert">
          {copy.reports.gone}
        </p>
      )}
      {typeof detail === 'object' && (
        <div className="grid wide">
          <div className="stack">
            <div className="stack tight">
              <h2 id="report-h">{copy.reports.detailHeading}</h2>
              <p className="mono">{detail.nctId}</p>
              <p>{copy.reports.category[detail.category]}</p>
              {detail.comment !== undefined ? (
                <q className="span">{detail.comment}</q>
              ) : (
                <p className="muted">{copy.reports.noComment}</p>
              )}
              <p className="muted">{copy.reports.filed(detail.createdAt)}</p>
              {detail.status === 'IN_REVIEW' && <p>{copy.reports.inReviewHelp}</p>}
            </div>

            {done === undefined && detail.status === 'OPEN' && (
              <div className="stack">
                <label className="stack tight">
                  <span>{copy.review.note}</span>
                  <input
                    className="input"
                    value={note}
                    maxLength={500}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <div className="cluster">
                  {detail.program !== undefined && (
                    <button className="btn" disabled={busy} onClick={() => decide('REVIEW')}>
                      {copy.reports.review}
                    </button>
                  )}
                  <button className="btn quiet" disabled={busy} onClick={() => decide('RESOLVE')}>
                    {copy.reports.resolve}
                  </button>
                  <button
                    className="btn quiet danger"
                    disabled={busy}
                    onClick={() => decide('DISMISS')}
                  >
                    {copy.reports.dismiss}
                  </button>
                  {busy && <p role="status">{copy.review.working}</p>}
                </div>
              </div>
            )}
            {done === 'error' && (
              <p role="alert" className="alert">
                {copy.review.error}
              </p>
            )}
            {done !== undefined && done !== 'error' && (
              <p role="status">{copy.reports.outcome[done.action]}</p>
            )}
          </div>

          <div className="stack">
            <h3>{copy.reports.trialHeading}</h3>
            {detail.program === undefined ? (
              <p>{copy.reports.notPublished}</p>
            ) : (
              <>
                <p>{detail.program.title}</p>
                <ProgramView program={detail.program} registryText={detail.registryText} />
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
