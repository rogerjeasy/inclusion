import { useState, type FormEvent } from 'react';
import { NavLink } from 'react-router-dom';
import {
  hasErrors,
  MIN_PASSWORD_LENGTH,
  useAuthActions,
  useT,
  validateCredentials,
  validateEmail,
  type CredentialErrors,
  type Message,
  type MessageKey,
  type SignInProvider,
} from '../../application';
import {
  Alert,
  Button,
  ButtonLink,
  DemoButton,
  Icon,
  ProviderButtons,
  TextField,
} from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { passwordStrength, STRENGTH_LABEL } from '../lib/password';
import { cn } from '../lib/utils';
import { PATHS } from '../routing/paths';
import { AuthLayout } from './auth/AuthLayout';

type Mode = 'sign-in' | 'create';

const COPY: Record<
  Mode,
  {
    eyebrow: MessageKey;
    title: MessageKey;
    lede: MessageKey;
    submit: MessageKey;
  }
> = {
  'sign-in': {
    eyebrow: 'signin.welcomeBack',
    title: 'auth.signInTitle',
    lede: 'signin.signInLede',
    submit: 'auth.signInSubmit',
  },
  create: {
    eyebrow: 'signin.createEyebrow',
    title: 'auth.createTitle',
    lede: 'signin.createLede',
    submit: 'auth.createSubmit',
  },
};

/** Sign-in and account creation share one screen; only the copy and the submit action differ. */
export function AuthPage({ mode }: { mode: Mode }) {
  const t = useT();
  const auth = useAuthActions();
  const succeed = useGoToDashboard();
  const { run, busy, error } = useAsyncAction();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<CredentialErrors>({});
  const [notice, setNotice] = useState<Message | null>(null);
  const copy = COPY[mode];
  const show = (m: Message | undefined) => (m ? t(m) : undefined);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const errors = validateCredentials(email, password, mode);
    setFieldErrors(errors);
    if (hasErrors(errors)) return;
    succeed(
      await run(() =>
        mode === 'create'
          ? auth.createAccountWithEmail(email, password)
          : auth.signInWithEmail(email, password),
      ),
    );
  };

  const withProvider = async (provider: SignInProvider) =>
    succeed(await run(() => auth.signInWithProvider(provider)));

  /** Runs an email-only action (reset, sign-in link) after checking just the email field. */
  const withEmailOnly = async (action: () => Promise<void>, sent: Message) => {
    const emailError = validateEmail(email);
    setFieldErrors({ email: emailError });
    setNotice(null);
    if (emailError) return;
    if (await run(action)) setNotice(sent);
  };

  const resetPassword = () => withEmailOnly(() => auth.sendPasswordReset(email), 'auth.resetSent');

  const sendSignInLink = () =>
    withEmailOnly(
      () => auth.sendEmailLink(email, new URL(PATHS.finishEmailLink, window.location.origin).href),
      { key: 'auth.linkSent', params: { email: email.trim() } },
    );

  const strength = passwordStrength(password, MIN_PASSWORD_LENGTH);

  return (
    <AuthLayout labelledBy="auth-title">
      <nav className="authx__switch" aria-label={t('signin.tabsLabel')}>
        <NavLink to={PATHS.signIn} end className="authx__switch-link">
          {t('auth.signInLink')}
        </NavLink>
        <NavLink to={PATHS.createAccount} className="authx__switch-link">
          {t('auth.createLink')}
        </NavLink>
      </nav>
      <header className="authx__head">
        <span className="authx__eyebrow">{t(copy.eyebrow)}</span>
        <h1 id="auth-title" className="authx__title">
          {t(copy.title)}
        </h1>
        <p className="authx__lede">{t(copy.lede)}</p>
      </header>
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{t(notice)}</Alert>}
      <div className="authx__providers">
        <ProviderButtons busy={busy} onSelect={withProvider} />
        <ButtonLink to={PATHS.phoneSignIn} variant="secondary" block>
          <Icon name="device" />
          {t('auth.phone')}
        </ButtonLink>
      </div>
      <div className="divider">{t('auth.orEmail')}</div>
      <form className="authx__form" onSubmit={submit} noValidate>
        <TextField
          label={t('auth.email')}
          type="email"
          icon="mail"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={show(fieldErrors.email)}
        />
        <TextField
          label={t('auth.password')}
          type="password"
          icon="key"
          revealable
          autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={show(fieldErrors.password)}
          hint={
            mode === 'create' && password.length > 0 ? (
              <div className="strength" aria-live="polite">
                <span
                  className={cn('strength__bars', `strength__bars--${strength}`)}
                  aria-hidden="true"
                >
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <span className="strength__label">
                  {t('signin.strength', { level: t(STRENGTH_LABEL[strength]) })}
                </span>
              </div>
            ) : undefined
          }
        />
        {mode === 'sign-in' && (
          <button
            type="button"
            className="authx__text-btn authx__forgot"
            onClick={resetPassword}
            disabled={busy}
          >
            {t('auth.forgotPassword')}
          </button>
        )}
        <Button type="submit" block size="lg" busy={busy}>
          {t(copy.submit)}
          <Icon name="arrow-right" className="icon--end" />
        </Button>
      </form>
      <button
        type="button"
        className="authx__text-btn authx__magic"
        onClick={sendSignInLink}
        disabled={busy}
      >
        <Icon name="mail" />
        {t('auth.emailLink')}
      </button>
      <div className="authx__demo">
        <span className="authx__demo-icon">
          <Icon name="sparkles" />
        </span>
        <span className="authx__demo-text">
          <strong>{t('signin.demoTitle')}</strong>
          <span>{t('signin.demoBody')}</span>
        </span>
        <DemoButton label="footer2.tryDemo" variant="secondary" />
      </div>
    </AuthLayout>
  );
}
