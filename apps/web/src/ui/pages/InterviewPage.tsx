// Guided Fact Interview (REC-12): one question at a time, for people without electronic records.
// The person picks an answer (the same editor as Your facts) or types it in their own words, which
// the on-device model reads; nothing is saved until they confirm. Skipped questions stay unknown,
// so they show up in One Fact Away and the questions for the care team.
import { useMemo, useState, type FormEvent } from 'react';
import {
  acceptsFreeText,
  factDef,
  interviewPlan,
  usePatient,
  usePreferences,
  type FactInput,
  type InterviewReading,
  type MessageKey,
} from '../../application';
import { Alert, Button, ButtonLink, Icon } from '../components';
import { PageHeader } from '../components/patient/bits';
import { FactEditor } from '../components/patient/FactEditor';
import { PatientShell } from '../components/patient/PatientShell';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { formatFactValue } from '../lib/facts';
import { formatNumber } from '../lib/format';
import { PATHS } from '../routing/paths';

const ECOG = [0, 1, 2, 3, 4] as const;

function EcogChoices({
  initial,
  onSave,
  onSkip,
}: {
  initial: number | undefined;
  onSave: (v: number) => void;
  onSkip: () => void;
}) {
  const { t } = usePreferences();
  const [value, setValue] = useState<number | undefined>(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value !== undefined) onSave(value);
  };
  return (
    <form className="stack stack--sm" onSubmit={submit}>
      <fieldset className="stack stack--sm option-list">
        <legend className="visually-hidden">{t('interview.q.ecog')}</legend>
        {ECOG.map((n) => (
          <label key={n} className={`option-card${value === n ? ' option-card--on' : ''}`}>
            <input type="radio" name="ecog" checked={value === n} onChange={() => setValue(n)} />
            <span>{t(`interview.ecog${n}` as MessageKey)}</span>
          </label>
        ))}
      </fieldset>
      <div className="cluster cluster--sm">
        <Button type="submit" disabled={value === undefined}>
          {t('interview.save')}
        </Button>
        <Button variant="ghost" onClick={onSkip}>
          {t('interview.skip')}
        </Button>
      </div>
    </form>
  );
}

function OwnWords({ id, onConfirm }: { id: string; onConfirm: (r: InterviewReading) => void }) {
  const { t, language } = usePreferences();
  const { actions, device, isDemo } = usePatient();
  const [text, setText] = useState('');
  const [reading, setReading] = useState<InterviewReading | 'NOT_FOUND' | 'UNAVAILABLE' | null>(
    null,
  );
  const { run, busy } = useAsyncAction();
  if (device.availability !== 'available')
    return <p className="fine-print muted">{t('interview.noModel')}</p>;
  const read = async (e: FormEvent) => {
    e.preventDefault();
    setReading(null);
    await run(async () => setReading(await actions.readInterviewAnswer(id, text)));
  };
  return (
    <form className="stack stack--sm own-words" onSubmit={read}>
      <div className="field">
        <label className="field__label" htmlFor={`own-${id}`}>
          {t('interview.ownWords')}
        </label>
        <textarea
          id={`own-${id}`}
          className="field__input field__textarea"
          rows={2}
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="fine-print muted">
          {t('interview.ownWordsHint')} {isDemo && t('interview.demoHint')}
        </p>
      </div>
      <div>
        <Button type="submit" variant="secondary" busy={busy} disabled={text.trim() === ''}>
          <Icon name="device" />
          {t('interview.read')}
        </Button>
      </div>
      <div aria-live="polite">
        {(reading === 'NOT_FOUND' || reading === 'UNAVAILABLE') && (
          <Alert>{t('interview.notUnderstood')}</Alert>
        )}
        {reading && typeof reading === 'object' && (
          <div className="confirm-box stack stack--sm">
            <p>
              <strong>
                {t('interview.understood', {
                  value: formatFactValue(t, language, id, { value: reading.value }),
                })}
              </strong>
            </p>
            <p className="fine-print muted">{t('interview.basedOn', { quote: reading.quote })}</p>
            <div className="cluster cluster--sm">
              <Button onClick={() => onConfirm(reading)}>{t('interview.confirm')}</Button>
              <Button variant="ghost" onClick={() => setReading(null)}>
                {t('interview.notRight')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </form>
  );
}

function Interview() {
  const { t, language } = usePreferences();
  const { state, actions, now } = usePatient();
  const plan = useMemo(() => interviewPlan(state.facts), [state.facts]);
  // Questions already answered when the interview opened are skipped; going back reaches them.
  const [startKnown] = useState(() => new Set(plan.filter((s) => s.known).map((s) => s.id)));
  const [visited, setVisited] = useState<readonly string[]>([]);
  const [answered, setAnswered] = useState(0);
  const n = (x: number) => formatNumber(language, x);

  const asked = plan.filter((s) => !startKnown.has(s.id));
  const current = asked.find((s) => !visited.includes(s.id)) ?? null;
  const next = (id: string) => setVisited((v) => [...v.filter((x) => x !== id), id]);
  const save = (id: string, input: FactInput, quote?: string) => {
    actions.answerInterview(id, input, quote);
    setAnswered((a) => a + 1);
    next(id);
  };

  if (!current) {
    return (
      <section className="card stack stack--sm" aria-labelledby="done-title">
        <h2 id="done-title" className="title-lg cluster cluster--sm">
          <Icon name="circle-check" />
          {t('interview.doneTitle')}
        </h2>
        <p>{t('interview.doneBody')}</p>
        <p className="fine-print muted">{t('interview.answered', { count: n(answered) })}</p>
        <div className="cluster cluster--sm">
          <ButtonLink to={PATHS.facts}>{t('interview.toFacts')}</ButtonLink>
          <ButtonLink to={PATHS.results} variant="secondary">
            {t('interview.toResults')}
          </ButtonLink>
          {visited.length > 0 && (
            <Button variant="ghost" onClick={() => setVisited([])}>
              {t('interview.restart')}
            </Button>
          )}
        </div>
      </section>
    );
  }

  const id = current.id;
  const existing = state.facts[id];
  const position = asked.findIndex((s) => s.id === id) + 1;
  return (
    <section className="card stack stack--md" aria-labelledby="q-title" key={id}>
      <div className="stack stack--sm">
        <p className="fine-print muted" aria-live="polite">
          {t('interview.progress', { n: n(position), total: n(asked.length) })}
        </p>
        <progress className="progress" max={asked.length} value={position - 1} />
      </div>
      <div className="stack stack--sm">
        <h2 id="q-title" className="title-lg">
          {t(`interview.q.${id}` as MessageKey)}
        </h2>
        <p className="muted">{t(`interview.help.${id}` as MessageKey)}</p>
        {existing?.status === 'CONFIRMED' && (
          <div className="cluster cluster--sm">
            <span className="chip">
              <Icon name="check" />
              {t('interview.known', { value: formatFactValue(t, language, id, existing) })}
            </span>
            <Button variant="ghost" onClick={() => next(id)}>
              {t('interview.keep')}
            </Button>
          </div>
        )}
      </div>
      {id === 'ecog' ? (
        <EcogChoices
          initial={typeof existing?.value === 'number' ? existing.value : undefined}
          onSave={(v) => save(id, { value: v, observedAt: now })}
          onSkip={() => next(id)}
        />
      ) : (
        <FactEditor
          id={id}
          initial={existing}
          today={now}
          onSave={(input) => save(id, input)}
          onCancel={() => next(id)}
          saveLabel={t('interview.save')}
          cancelLabel={t('interview.skip')}
        />
      )}
      {acceptsFreeText(id) && (
        <OwnWords
          id={id}
          onConfirm={(r) =>
            save(
              id,
              { value: r.value, ...(factDef(id)?.maxAgeMonths != null && { observedAt: now }) },
              r.quote,
            )
          }
        />
      )}
      {visited.length > 0 && (
        <div>
          <Button variant="ghost" onClick={() => setVisited((v) => v.slice(0, -1))}>
            {t('interview.back')}
          </Button>
        </div>
      )}
    </section>
  );
}

export function InterviewPage() {
  const { t } = usePreferences();
  const { profiles } = usePatient();
  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('interview.eyebrow')}
        title={t('interview.title')}
        lede={t('interview.lede')}
      />
      {/* A new person starts their own interview: nothing carries over between workspaces. */}
      <Interview key={profiles.active ?? 'self'} />
    </PatientShell>
  );
}
