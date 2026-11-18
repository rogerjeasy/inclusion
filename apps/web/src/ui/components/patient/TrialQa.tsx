// Trial Q&A (TRI-10) on the trial page. On the device only; hidden behind a plain explanation when
// this browser has no on-device model. The answer is always shown with the sentences it relied on.
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  QA_MAX_QUESTION,
  useFeature,
  usePatient,
  usePreferences,
  type MessageKey,
  type QaResult,
} from '../../../application';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PATHS } from '../../routing/paths';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { TurnedOff } from '../TurnedOff';

const EXAMPLES: readonly MessageKey[] = [
  'qa.exampleVisits',
  'qa.examplePlacebo',
  'qa.exampleBiopsy',
];

export function TrialQa({ nctId }: { nctId: string }) {
  const { t } = usePreferences();
  const { actions, device } = usePatient();
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<QaResult | null>(null);
  const { run, busy } = useAsyncAction();
  const enabled = useFeature('trial_qa');
  const available = device.availability === 'available';

  const ask = async (q: string) => {
    setResult(null);
    await run(async () => {
      const r = await actions.askTrial(nctId, q);
      // The model went away since the page loaded: refresh, so the explanation shows instead.
      if (r === 'UNAVAILABLE') await actions.refreshModel();
      else if (r !== 'EMPTY') setResult(r);
    });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  return (
    <section className="card stack stack--sm" aria-labelledby="qa-title">
      <h2 id="qa-title" className="title-lg cluster cluster--sm">
        <Icon name="ask" />
        {t('qa.title')}
      </h2>
      <p className="muted">{t('qa.lede')}</p>
      {!enabled ? (
        <TurnedOff />
      ) : !available ? (
        <p className="cluster cluster--sm fine-print">
          <Icon name="device" />
          <span>{t('qa.unavailable')}</span>
          <Link to={PATHS.privacy}>{t('qa.checkModel')}</Link>
        </p>
      ) : (
        <>
          <form className="stack stack--sm" onSubmit={submit}>
            <div className="field">
              <label className="field__label" htmlFor="qa-q">
                {t('qa.label')}
              </label>
              <textarea
                id="qa-q"
                className="field__input field__textarea"
                rows={2}
                maxLength={QA_MAX_QUESTION}
                placeholder={t('qa.hint')}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </div>
            <div className="cluster cluster--sm">
              <Button type="submit" busy={busy} disabled={question.trim().length < 3}>
                {t('qa.ask')}
              </Button>
            </div>
            <div className="stack stack--sm">
              <span className="fine-print muted">{t('qa.examples')}</span>
              <div className="cluster cluster--sm">
                {EXAMPLES.map((k) => (
                  <Button
                    key={k}
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setQuestion(t(k));
                      void ask(t(k));
                    }}
                  >
                    {t(k)}
                  </Button>
                ))}
              </div>
            </div>
          </form>
          <div aria-live="polite">
            {result && result.kind === 'NOT_FOUND' && <Alert>{t('qa.notFound')}</Alert>}
            {result && result.kind === 'ANSWER' && (
              <div className="qa-answer stack stack--sm">
                <p className="fine-print cluster cluster--sm">
                  <Icon name="device" />
                  <strong>{t('qa.answerLabel')}</strong>
                </p>
                <p>{result.answer}</p>
                <p className="fine-print">
                  <strong>{t('qa.sources')}</strong>
                </p>
                <ul className="stack stack--sm">
                  {result.cites.map((c) => (
                    <li key={c.id} className="stack stack--sm">
                      <span className="fine-print muted">{t(`qa.kinds.${c.kind}`)}</span>
                      <blockquote className="rule-quote">{c.text}</blockquote>
                    </li>
                  ))}
                </ul>
                <p className="fine-print muted">{t('qa.caution')}</p>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
