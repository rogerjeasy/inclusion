// Clinician brief viewer (route /b/:id, CARE-02/03, ADR-08). No account, no AI code. The key is read
// from the URL fragment, which browsers never send to a server, and then removed from the address
// bar. The brief is decrypted here with Web Crypto; answers are encrypted here before they are sent,
// by a throwaway anonymous user that is deleted right after (the rules accept only signed-in writes).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import {
  factDef,
  parseBrief,
  usePreferences,
  useRelay,
  validAnswer,
  type Brief,
  type CareTeamAnswer,
  type OpenBriefError,
} from '../application';
import { Alert, AppShell, Button, Icon } from '../ui/components';
import { BriefDocument } from '../ui/components/patient/BriefDocument';
import { enumLabel, factLabel } from '../ui/lib/facts';
import { formatDate } from '../ui/lib/format';

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly error: OpenBriefError }
  | { readonly kind: 'ready'; readonly brief: Brief; readonly expiresAt: string };

function AnswerInput({
  fact,
  value,
  onChange,
}: {
  fact: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { t } = usePreferences();
  const def = factDef(fact);
  const id = `answer-${fact}`;
  if (!def) return null;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {factLabel(t, fact)}
      </label>
      {def.kind === 'enum' || def.kind === 'boolean' ? (
        <select
          id={id}
          className="field__input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{t('viewer.answerNone')}</option>
          {(def.kind === 'boolean' ? ['true', 'false'] : def.domain).map((v) => (
            <option key={v} value={v}>
              {def.kind === 'boolean'
                ? t(v === 'true' ? 'values.yes' : 'values.no')
                : enumLabel(t, v)}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className="field__input"
          type={def.kind === 'date' ? 'date' : 'text'}
          inputMode={def.kind === 'date' ? undefined : 'decimal'}
          value={value}
          placeholder={def.unit ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

export default function BriefViewer() {
  const { id = '' } = useParams();
  const { t, language } = usePreferences();
  const relay = useRelay();
  const key = useRef<string>(location.hash.slice(1));
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [send, setSend] = useState<'idle' | 'busy' | 'sent' | 'failed' | 'empty'>('idle');

  useEffect(() => {
    // Remove the key from the address bar so it isn't left on screen or in screenshots (§11.3).
    if (location.hash) history.replaceState(null, '', location.pathname);
    let live = true;
    void relay.open(id, key.current).then((r) => {
      if (!live) return;
      if ('error' in r) return setState({ kind: 'error', error: r.error });
      const brief = parseBrief(r.brief);
      setState(
        brief
          ? { kind: 'ready', brief, expiresAt: r.expiresAt }
          : { kind: 'error', error: 'BAD_KEY' },
      );
    });
    return () => {
      live = false;
    };
  }, [id, relay]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const answers: CareTeamAnswer[] = [];
    for (const [fact, raw] of Object.entries(values)) {
      if (raw.trim() === '') continue;
      const def = factDef(fact);
      const value =
        def?.kind === 'boolean'
          ? raw === 'true'
          : def?.kind === 'integer' || def?.kind === 'number'
            ? Number(raw.replace(',', '.'))
            : raw;
      const a = validAnswer({ fact, value });
      if (a) answers.push(a);
    }
    // Nothing valid to send: say so instead of reporting an empty reply as sent.
    if (answers.length === 0 && note.trim() === '') {
      setSend('empty');
      return;
    }
    setSend('busy');
    try {
      await relay.reply(id, key.current, {
        v: 1,
        answers,
        answeredAt: new Date().toISOString(),
        ...(note.trim() && { note: note.trim() }),
      });
      setSend('sent');
    } catch {
      setSend('failed');
    }
  };

  return (
    <AppShell>
      <div className="stack stack--lg page">
        <header className="stack stack--sm">
          <span className="eyebrow cluster cluster--sm">
            <Icon name="lock" />
            {t('viewer.title')}
          </span>
          <p className="lede">{t('viewer.lede')}</p>
        </header>
        {state.kind === 'loading' && <p role="status">{t('viewer.decrypting')}</p>}
        {state.kind === 'error' && <Alert tone="error">{t(`viewer.${state.error}`)}</Alert>}
        {state.kind === 'ready' && (
          <>
            <p className="fine-print muted">
              {t('viewer.expires', {
                date: formatDate(language, state.expiresAt, {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }),
              })}
            </p>
            <div className="card print-area">
              <BriefDocument brief={state.brief} />
            </div>
            {state.brief.questions.length > 0 && (
              <form className="card stack stack--sm" onSubmit={submit}>
                <h2 className="title-lg">{t('viewer.answerTitle')}</h2>
                <p className="muted">{t('viewer.answerLede')}</p>
                <div className="grid">
                  {state.brief.questions.map((q) => (
                    <AnswerInput
                      key={q.fact}
                      fact={q.fact}
                      value={values[q.fact] ?? ''}
                      onChange={(v) => setValues((x) => ({ ...x, [q.fact]: v }))}
                    />
                  ))}
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="viewer-note">
                    {t('viewer.note')}
                  </label>
                  <textarea
                    id="viewer-note"
                    className="field__input field__textarea"
                    rows={3}
                    maxLength={1000}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
                {send === 'sent' && <Alert>{t('viewer.sent')}</Alert>}
                {send === 'failed' && <Alert tone="error">{t('viewer.sendFailed')}</Alert>}
                {send === 'empty' && <Alert tone="error">{t('briefPlus.nothingToSend')}</Alert>}
                {send !== 'sent' && (
                  <div>
                    <Button type="submit" busy={send === 'busy'}>
                      <Icon name="lock" />
                      {t('viewer.send')}
                    </Button>
                  </div>
                )}
              </form>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
