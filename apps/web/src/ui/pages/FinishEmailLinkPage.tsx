import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuthActions, useT, validateEmail, type Message } from '../../application';
import { Alert, AppShell, Button, TextField } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { PATHS } from '../routing/paths';

/**
 * Where an emailed sign-in link lands. On the device that asked for the link, the email is
 * remembered and sign-in completes on its own; on another device, the person types the email.
 */
export function FinishEmailLinkPage() {
  const t = useT();
  const auth = useAuthActions();
  const goToDashboard = useGoToDashboard();
  const { run, busy, error } = useAsyncAction();
  const [url] = useState(() => window.location.href);
  const [isLink] = useState(() => auth.isEmailLink(url));
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<Message | undefined>();
  const started = useRef(false);

  useEffect(() => {
    const remembered = auth.rememberedEmailForLink();
    if (!isLink || !remembered || started.current) return;
    started.current = true; // React StrictMode runs effects twice; a link works only once.
    void run(() => auth.completeEmailLink(remembered, url)).then(goToDashboard);
  }, [auth, isLink, url, run, goToDashboard]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = validateEmail(email);
    setFieldError(invalid);
    if (invalid) return;
    goToDashboard(await run(() => auth.completeEmailLink(email, url)));
  };

  const needsEmail = isLink && !auth.rememberedEmailForLink();

  return (
    <AppShell>
      <section className="card card--narrow stack" aria-labelledby="link-title">
        <h1 id="link-title" className="title-lg">
          {t('emailLink.title')}
        </h1>
        {!isLink && <Alert tone="error">{t('emailLink.invalid')}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        {isLink && !needsEmail && !error && <p className="muted">{t('emailLink.signingIn')}</p>}
        {needsEmail && (
          <form className="stack" onSubmit={submit} noValidate>
            <p className="muted">{t('emailLink.otherDevice')}</p>
            <TextField
              label={t('auth.email')}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={fieldError && t(fieldError)}
            />
            <Button type="submit" block busy={busy}>
              {t('emailLink.submit')}
            </Button>
          </form>
        )}
        <p className="muted">
          <Link to={PATHS.signIn}>{t('emailLink.back')}</Link>
        </p>
      </section>
    </AppShell>
  );
}
