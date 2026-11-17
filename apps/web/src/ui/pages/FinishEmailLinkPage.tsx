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
import { Alert, Button, Icon, PageStatus, TextField } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { PATHS } from '../routing/paths';
import { AuthLayout } from './auth/AuthLayout';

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

  const signingIn = mayProceed && remembered && !error;

  return (
    <AuthLayout labelledBy="link-title">
      <header className="authx__head">
        <span className={signingIn ? 'envelope envelope--busy' : 'envelope'} aria-hidden="true">
          <Icon name={isLink ? 'mail' : 'alert'} />
        </span>
        <span className="authx__eyebrow">{t('signin.linkEyebrow')}</span>
        <h1 id="link-title" className="authx__title">
          {t('emailLink.title')}
        </h1>
      </header>
      {!isLink && <Alert tone="error">{t('emailLink.invalid')}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {askToReplace && (
        <div className="authx__confirm">
          <p>
            {session.status === 'demo' ? t('emailLink.activeDemo') : t('emailLink.activeAccount')}
          </p>
          <div className="authx__confirm-actions">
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
      {signingIn && (
        <p className="authx__status" role="status">
          <span className="authx__spinner" aria-hidden="true" />
          {t('emailLink.signingIn')}
        </p>
      )}
      {needsEmail && (
        <form className="authx__form" onSubmit={submit} noValidate>
          <p className="authx__note authx__note--warn">
            <Icon name="shield" />
            {t('emailLink.otherDevice')}
          </p>
          <TextField
            label={t('auth.email')}
            type="email"
            icon="mail"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldError && t(fieldError)}
          />
          <Button type="submit" block size="lg" busy={busy}>
            {t('emailLink.submit')}
            <Icon name="arrow-right" className="icon--end" />
          </Button>
        </form>
      )}
      <Link to={PATHS.signIn} className="authx__crumb authx__crumb--end">
        <Icon name="arrow-left" />
        {t('emailLink.back')}
      </Link>
    </AuthLayout>
  );
}
