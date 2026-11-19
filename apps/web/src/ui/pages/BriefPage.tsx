import { useEffect, useMemo, useState } from 'react';
import { useFeature, usePatient, usePreferences, type SharedBrief } from '../../application';
import { Alert, Button, EmptyState, Icon } from '../components';
import { BriefDocument, questionNote } from '../components/patient/BriefDocument';
import { BriefPdfButton } from '../components/patient/BriefPdfButton';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { TurnedOff } from '../components/TurnedOff';
import { factLabel, formatFactValue } from '../lib/facts';
import { useScrollToHash } from '../hooks/useScrollToHash';
import { formatDate, formatNumber } from '../lib/format';
import { PATHS } from '../routing/paths';

const linkOf = (s: SharedBrief) => `${location.origin}/b/${s.id}#${s.key}`;

export function BriefPage() {
  const { t, language } = usePreferences();
  const { actions, state, answers, now, counts, ready } = usePatient();
  const brief = useMemo(() => actions.buildBrief(), [actions]);
  const [busy, setBusy] = useState<'share' | 'answers' | null>(null);
  const [error, setError] = useState(false);
  const [created, setCreated] = useState<SharedBrief | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [approved, setApproved] = useState<string[]>([]);
  const shareEnabled = useFeature('share_link');
  useScrollToHash();
  const d = (iso: string) =>
    formatDate(language, iso, { day: 'numeric', month: 'long', year: 'numeric' });

  // Once the workspace has loaded (its shares come from the vault), look for the care team's answers.
  useEffect(() => {
    if (ready && state.shares.length > 0) void actions.checkAnswers().then(() => setChecked(true));
  }, [ready]);

  const share = async () => {
    setBusy('share');
    setError(false);
    try {
      setCreated(await actions.shareBrief());
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  };
  const copy = async (s: SharedBrief) => {
    try {
      await navigator.clipboard.writeText(linkOf(s));
      setCopied(s.id);
    } catch {
      setCopied(null);
    }
  };

  return (
    <PatientShell>
      <PageHeader eyebrow={t('brief.eyebrow')} title={t('brief.title')} lede={t('brief.lede')} />

      {answers.length > 0 && (
        <section className="card card--accent stack stack--sm" aria-labelledby="answers-title">
          <h2 id="answers-title" className="title-lg cluster cluster--sm">
            <Icon name="stethoscope" />
            {t('brief.answersTitle')}
          </h2>
          <p className="muted">{t('brief.answersLede')}</p>
          {answers.map(({ share: s, reply }) => (
            <div key={`${s.id}-${reply.answeredAt}`} className="stack stack--sm">
              <ul className="stack stack--sm">
                {reply.answers.map((a) => {
                  const key = `${s.id}:${reply.answeredAt}:${a.fact}`;
                  const done = approved.includes(key);
                  return (
                    <li key={key} className="cluster cluster--between answer-row">
                      <span>
                        {t('brief.answerLine', {
                          fact: factLabel(t, a.fact),
                          value: formatFactValue(t, language, a.fact, { value: a.value }),
                        })}
                      </span>
                      <Button
                        variant={done ? 'ghost' : 'primary'}
                        disabled={done}
                        onClick={() => {
                          actions.applyAnswer(s, a);
                          setApproved((xs) => [...xs, key]);
                        }}
                      >
                        <Icon name="check" />
                        {done ? t('brief.approved') : t('brief.approve')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
              {reply.note && (
                <p>
                  <strong>{t('brief.clinicianNote')}:</strong> {reply.note}
                </p>
              )}
            </div>
          ))}
          {approved.length > 0 && (
            <div>
              <Button onClick={() => void actions.runScreening()}>{t('brief.rescreen')}</Button>
            </div>
          )}
        </section>
      )}

      {brief === null && (
        <EmptyState
          icon="stethoscope"
          title={t('empty.briefTitle')}
          body={t('empty.briefBody')}
          actions={
            counts.confirmed === 0
              ? [
                  counts.total > 0
                    ? { to: PATHS.facts, icon: 'checklist', label: t('empty.reviewFacts') }
                    : { to: PATHS.records, icon: 'file', label: t('facts.addRecords') },
                ]
              : [{ to: PATHS.results, icon: 'flask', label: t('empty.checkTrials') }]
          }
        />
      )}

      {brief !== null && (
        <section className="stack stack--sm no-print" aria-labelledby="q-title">
          <h2 id="q-title" className="title-lg">
            {t('brief.questions')}
          </h2>
          <p className="muted">{t('brief.questionsLede')}</p>
          {brief && brief.questions.length > 0 ? (
            <ol className="numbered">
              {brief.questions.map((q) => (
                <li key={q.fact}>
                  {t('brief.question', { fact: factLabel(t, q.fact) })}{' '}
                  <span className="muted">
                    {questionNote(t, (x) => formatNumber(language, x), q)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">{t('brief.noQuestions')}</p>
          )}
        </section>
      )}

      {brief ? (
        <>
          <div className="cluster cluster--sm no-print">
            <BriefPdfButton brief={brief} />
            <Button variant="secondary" onClick={() => window.print()}>
              <Icon name="file" />
              {t('brief.printBrief')}
            </Button>
          </div>
          <div className="card print-area">
            <BriefDocument brief={brief} />
          </div>

          <section className="card stack stack--sm no-print" aria-labelledby="share-title">
            <h2 id="share-title" className="title-lg cluster cluster--sm">
              <Icon name="lock" />
              {t('brief.share')}
            </h2>
            <p className="muted">{t('brief.shareLede')}</p>
            {shareEnabled ? (
              <div>
                <Button busy={busy === 'share'} onClick={share}>
                  {t('brief.shareButton')}
                </Button>
              </div>
            ) : (
              <TurnedOff />
            )}
            {error && <Alert tone="error">{t('brief.shareFailed')}</Alert>}
            {created && (
              <Alert>
                {t('brief.shareCreated', { date: d(created.expiresAt) })}
                <div className="share-link">
                  <label className="field__label" htmlFor="share-link">
                    {t('brief.linkLabel')}
                  </label>
                  <input
                    id="share-link"
                    className="field__input"
                    readOnly
                    value={linkOf(created)}
                    onFocus={(e) => e.target.select()}
                  />
                  <Button variant="secondary" onClick={() => void copy(created)}>
                    {copied === created.id ? t('common.copied') : t('common.copy')}
                  </Button>
                </div>
              </Alert>
            )}
            {state.shares.length > 0 && (
              <div className="stack stack--sm">
                <h3 className="title-md">{t('brief.shares')}</h3>
                <ul className="stack stack--sm">
                  {state.shares.map((s) => {
                    const expired =
                      Date.parse(s.expiresAt) <= Date.parse(`${now}T23:59:59Z`) &&
                      Date.parse(s.expiresAt) < Date.now();
                    return (
                      <li key={s.id} className="cluster cluster--between">
                        <span className="muted">
                          {t('brief.shareLine', { date: d(s.createdAt), expires: d(s.expiresAt) })}
                          {expired && ` · ${t('brief.expired')}`}
                        </span>
                        {!expired && (
                          <Button variant="ghost" onClick={() => void copy(s)}>
                            {copied === s.id ? t('common.copied') : t('common.copy')}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <div className="cluster cluster--sm">
                  <Button
                    variant="secondary"
                    busy={busy === 'answers'}
                    onClick={async () => {
                      setBusy('answers');
                      await actions.checkAnswers();
                      setChecked(true);
                      setBusy(null);
                    }}
                  >
                    {t('brief.checkAnswers')}
                  </Button>
                  {checked && answers.length === 0 && (
                    <span className="muted">{t('brief.answersNone')}</span>
                  )}
                </div>
              </div>
            )}
          </section>
        </>
      ) : null}
    </PatientShell>
  );
}
