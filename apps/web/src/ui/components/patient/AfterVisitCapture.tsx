// After the visit (Visit Loop): a photo of the printed After-Visit Summary or typed notes, read on
// the device only; then every item, with its verbatim quote, is confirmed one by one before saving.
import { useId, useState, type ReactNode } from 'react';
import {
  usePatient,
  usePreferences,
  useVisitLoop,
  type AvsReading,
  type SummaryError,
  type SummaryReading,
} from '../../../application';
import { enumLabel, factLabel, formatFactValue } from '../../lib/facts';
import { formatNumber } from '../../lib/format';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { DrugExplainer } from './DrugExplainer';
import { longDate } from './VisitLoopCards';

type Pick = { answers: number[]; meds: number[]; procs: number[]; next: boolean };
const NONE: Pick = { answers: [], meds: [], procs: [], next: false };

function Item({
  on,
  onToggle,
  title,
  quote,
  checked,
  notes,
  children,
}: {
  on: boolean;
  onToggle: () => void;
  title: ReactNode;
  quote: string;
  checked: boolean;
  notes: readonly string[];
  /** Extra help under the item (the public drug explainer). */
  children?: ReactNode;
}) {
  const { t } = usePreferences();
  return (
    <li className={`avs-item${on ? ' avs-item--on' : ''}`}>
      <strong>{title}</strong>
      <blockquote className="rule-quote">{quote}</blockquote>
      <p className="fine-print muted cluster cluster--sm">
        <Icon name={checked ? 'check' : 'alert'} />
        {t(checked ? 'visitLoop.quoteChecked' : 'visitLoop.quoteUnchecked')}
      </p>
      {notes.map((n) => (
        <p key={n} className="fine-print muted">
          {n}
        </p>
      ))}
      {children}
      <div>
        <Button variant={on ? 'secondary' : 'primary'} aria-pressed={on} onClick={onToggle}>
          <Icon name="check" />
          {on ? t('visitLoop.confirmed') : t('visitLoop.confirm')}
        </Button>
      </div>
    </li>
  );
}

const toggle = (xs: number[], i: number) =>
  xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i];

function Review({
  reading: r,
  onSaved,
  onDiscard,
}: {
  reading: SummaryReading;
  onSaved: () => void;
  onDiscard: () => void;
}) {
  const { t, language } = usePreferences();
  const { actions } = useVisitLoop();
  const [pick, setPick] = useState<Pick>(NONE);
  const [empty, setEmpty] = useState(false);
  const reading: AvsReading = r.reading;
  const model = (from: boolean) => (from ? [t('visitLoop.fromModel')] : []);
  const save = () => {
    const meds = reading.medications.filter(
      (m, i) => pick.meds.includes(i) && (m.status === 'PLANNED' || m.status === 'NEW'),
    );
    const any =
      pick.answers.length + pick.meds.length + pick.procs.length + (pick.next ? 1 : 0) > 0;
    if (!any) return setEmpty(true);
    actions.saveSummary(r, {
      answers: reading.answers.filter((_, i) => pick.answers.includes(i)).map((a) => a.candidate),
      medications: meds.map((m) => ({
        drug: m.drug,
        therapyClass: m.therapyClass,
        status: m.status as 'PLANNED' | 'NEW',
        quote: m.quote,
        ...(m.startOn !== undefined && { startOn: m.startOn }),
      })),
      procedures: reading.procedures
        .filter((_, i) => pick.procs.includes(i))
        .map((p) => ({ kind: p.kind, quote: p.quote })),
      ...(pick.next && reading.nextVisit && { nextVisit: reading.nextVisit.date }),
    });
    onSaved();
  };
  return (
    <section className="card stack stack--md" aria-labelledby="avs-review">
      <header className="stack stack--sm">
        <h3 id="avs-review" className="title-lg">
          {t('visitLoop.reviewTitle')}
        </h3>
        <p className="muted">{t('visitLoop.reviewLede')}</p>
      </header>
      {reading.answers.length > 0 && (
        <div className="stack stack--sm">
          <h4 className="title-md">{t('visitLoop.groupAnswers')}</h4>
          <ul className="stack stack--sm">
            {reading.answers.map((a, i) => (
              <Item
                key={a.candidate.id}
                on={pick.answers.includes(i)}
                onToggle={() => setPick((p) => ({ ...p, answers: toggle(p.answers, i) }))}
                title={`${factLabel(t, a.candidate.id)}: ${formatFactValue(t, language, a.candidate.id, a.candidate)}`}
                quote={a.candidate.source.quote ?? ''}
                checked={a.checked}
                notes={[
                  ...(a.open ? [t('visitLoop.answersAgenda')] : []),
                  ...model(a.candidate.method === 'DEVICE_MODEL'),
                ]}
              />
            ))}
          </ul>
        </div>
      )}
      {reading.medications.length > 0 && (
        <div className="stack stack--sm">
          <h4 className="title-md">{t('visitLoop.groupMeds')}</h4>
          <ul className="stack stack--sm">
            {reading.medications.map((m, i) => (
              <Item
                key={m.drug}
                on={pick.meds.includes(i)}
                onToggle={() => setPick((p) => ({ ...p, meds: toggle(p.meds, i) }))}
                title={`${m.drug} (${enumLabel(t, m.therapyClass)}) · ${t(`visitLoop.status.${m.status}`)}`}
                quote={m.quote}
                checked={m.checked}
                notes={model(m.fromModel)}
              >
                <DrugExplainer drug={m.drug} />
              </Item>
            ))}
          </ul>
        </div>
      )}
      {(reading.procedures.length > 0 || reading.nextVisit) && (
        <div className="stack stack--sm">
          <h4 className="title-md">{t('visitLoop.groupPlans')}</h4>
          <ul className="stack stack--sm">
            {reading.procedures.map((p, i) => (
              <Item
                key={`${p.kind}-${i}`}
                on={pick.procs.includes(i)}
                onToggle={() => setPick((x) => ({ ...x, procs: toggle(x.procs, i) }))}
                title={t(`visitLoop.procedures.${p.kind}`)}
                quote={p.quote}
                checked={p.checked}
                notes={model(p.fromModel)}
              />
            ))}
            {reading.nextVisit && (
              <Item
                on={pick.next}
                onToggle={() => setPick((x) => ({ ...x, next: !x.next }))}
                title={t('visitLoop.nextVisitLine', {
                  date: longDate(language, reading.nextVisit.date),
                })}
                quote={reading.nextVisit.quote}
                checked={reading.nextVisit.checked}
                notes={[t('visitLoop.nextVisitAdds'), ...model(reading.nextVisit.fromModel)]}
              />
            )}
          </ul>
        </div>
      )}
      {empty && <Alert tone="error">{t('visitLoop.nothingConfirmed')}</Alert>}
      <div className="cluster cluster--sm">
        <Button onClick={save}>
          <Icon name="check" />
          {t('visitLoop.saveConfirmed')}
        </Button>
        <Button variant="ghost" onClick={onDiscard}>
          {t('visitLoop.discard')}
        </Button>
      </div>
      <p className="fine-print muted">{t('visitLoop.careTeamDecides')}</p>
    </section>
  );
}

export function AfterVisitCapture() {
  const { t, language } = usePreferences();
  const { actions, sample, lastSave, loop } = useVisitLoop();
  const { isDemo, now } = usePatient();
  const photoId = useId();
  const notesId = useId();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SummaryError | null>(null);
  const [reading, setReading] = useState<SummaryReading | null>(null);
  // The summary belongs to today's visit, or the latest one before it.
  const visitId = [...loop.visits].reverse().find((v) => v.date <= now)?.id;
  const read = async (input: { text?: string; photo?: File }) => {
    setBusy(true);
    setError(null);
    actions.clearLastSave();
    const r = await actions.readSummary(
      input.photo
        ? { kind: 'photo', image: input.photo, ...(visitId !== undefined && { visitId }) }
        : { kind: 'text', text: input.text ?? '', ...(visitId !== undefined && { visitId }) },
    );
    setBusy(false);
    if (typeof r === 'string') setError(r);
    else setReading(r);
  };
  const n = (x: number) => formatNumber(language, x);
  return (
    <section className="card stack stack--md no-print" aria-labelledby="after-title">
      <header className="stack stack--sm">
        <h2 id="after-title" className="title-lg cluster cluster--sm">
          <Icon name="file" />
          {t('visitLoop.afterTitle')}
        </h2>
        <p className="muted">{t('visitLoop.afterLede')}</p>
      </header>
      {lastSave && (
        <Alert>
          {t('visitLoop.saved', {
            rescreened: n(lastSave.rescreened),
            possible: n(lastSave.nowPossible),
          })}
          {lastSave.medications > 0 &&
            ` ${t('visitLoop.medsSaved', { count: n(lastSave.medications) })}`}
        </Alert>
      )}
      {reading ? (
        <Review
          reading={reading}
          onSaved={() => {
            setReading(null);
            setText('');
            setPhoto(null);
          }}
          onDiscard={() => setReading(null)}
        />
      ) : (
        <>
          {isDemo && sample && (
            <div className="stack stack--sm">
              <p className="fine-print muted">{t('visitLoop.sampleNote')}</p>
              <pre className="scroll-x fine-print">{sample.text}</pre>
              <div>
                <Button onClick={() => void read({ text: sample.text })} busy={busy}>
                  <Icon name="sparkles" />
                  {t('visitLoop.useSample')}
                </Button>
              </div>
            </div>
          )}
          {!isDemo && (
            <>
              <div className="field">
                <label className="field__label" htmlFor={photoId}>
                  {t('visitLoop.photo')}
                </label>
                <input
                  id={photoId}
                  className="field__input"
                  type="file"
                  accept="image/jpeg,image/png"
                  capture="environment"
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
                <p className="fine-print muted">{t('visitLoop.photoHint')}</p>
              </div>
              <div className="field">
                <label className="field__label" htmlFor={notesId}>
                  {t('visitLoop.notes')}
                </label>
                <textarea
                  id={notesId}
                  className="field__input field__textarea"
                  rows={5}
                  maxLength={8000}
                  placeholder={t('visitLoop.notesHint')}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </div>
              <div>
                <Button onClick={() => void read(photo ? { photo } : { text })} busy={busy}>
                  <Icon name="device" />
                  {t('visitLoop.read')}
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {error && <Alert tone="error">{t(`visitLoop.readErrors.${error}`)}</Alert>}
    </section>
  );
}
