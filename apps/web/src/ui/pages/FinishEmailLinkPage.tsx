import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  isActive,
  useAuthActions,
  useSession,
  useT,
  validateEmail,
  type Message,
} from '../../application';
import { Alert, AuthLayout, Button, Icon, PageStatus, TextField } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { PATHS } from '../routing/paths';

/**
 * Where an emailed sign-in link lands.
 * - Signed out, on the device that asked for the link: sign-in completes on its own.
 * - Signed in or in a demo: nothing happens until the person confirms, because completing a link
 *   ends the current session. Without this, anyone could sign a person out by sending them a link.
 * - On another device: the person types the address the link was sent to.
 */
export function FinishEmailLinkPage() {
  const t = useT();
  const auth = useAuthActions();
  const session = useSession();
  const navigate = useNavigate();
  const goToDashboard = useGoToDashboard();
  const { run, busy, error } = useAsyncAction();
  const [url] = useState(() => window.location.href);
  const [isLink] = useState(() => auth.isEmailLink(url));
  const [remembered] = useState(() => auth.rememberedEmailForLink());
  const [confirmed, setConfirmed] = useState(false);
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<Message | undefined>();
  const started = useRef(false);

  const hasSession = isActive(session);
  const mayProceed = isLink && session.status !== 'loading' && (!hasSession || confirmed);

  useEffect(() => {
    if (!mayProceed || !remembered || started.current) return;
    started.current = true; // React StrictMode runs effects twice; a link works only once.
    void run(() => auth.completeEmailLink(remembered, url)).then(goToDashboard);
  }, [auth, mayProceed, remembered, url, run, goToDashboard]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = validateEmail(email);
    setFieldError(invalid);
    if (invalid) return;
    goToDashboard(await run(() => auth.completeEmailLink(email, url)));
  };

  if (isLink && session.status === 'loading') return <PageStatus />;

  const askToReplace = isLink && hasSession && !confirmed;
  const needsEmail = mayProceed && !remembered;

  return (
    <AuthLayout labelledBy="link-title">
      <header className="stack stack--sm">
        <span className="icon-tile">
          <Icon name="link" className="icon--lg" />
        </span>
        <h1 id="link-title" className="title-xl">
          {t('emailLink.title')}
        </h1>
      </header>
      {!isLink && <Alert tone="error">{t('emailLink.invalid')}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {askToReplace && (
        <div className="stack">
          <p>
            {session.status === 'demo' ? t('emailLink.activeDemo') : t('emailLink.activeAccount')}
          </p>
          <div className="cluster">
            <Button onClick={() => setConfirmed(true)}>{t('emailLink.continue')}</Button>
            <Button
              variant="secondary"
              onClick={() => navigate(PATHS.dashboard, { replace: true })}
            >
              {t('emailLink.stay')}
            </Button>
          </div>
        </div>
      )}
      {mayProceed && remembered && !error && <p className="muted">{t('emailLink.signingIn')}</p>}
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
    </AuthLayout>
  );
}
