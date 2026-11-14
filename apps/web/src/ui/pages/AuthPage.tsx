import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  hasErrors,
  useAuthActions,
  useT,
  validateCredentials,
  validateEmail,
  type CredentialErrors,
  type Message,
  type MessageKey,
  type SignInProvider,
} from '../../application';
import { Alert, AppShell, Button, ButtonLink, ProviderButtons, TextField } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { PATHS } from '../routing/paths';

type Mode = 'sign-in' | 'create';

const COPY: Record<
  Mode,
  {
    title: MessageKey;
    submit: MessageKey;
    switchText: MessageKey;
    switchLink: MessageKey;
    switchTo: string;
  }
> = {
  'sign-in': {
    title: 'auth.signInTitle',
    submit: 'auth.signInSubmit',
    switchText: 'auth.newHere',
    switchLink: 'auth.createLink',
    switchTo: PATHS.createAccount,
  },
  create: {
    title: 'auth.createTitle',
    submit: 'auth.createSubmit',
    switchText: 'auth.haveAccount',
    switchLink: 'auth.signInLink',
    switchTo: PATHS.signIn,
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

  return (
    <AppShell>
      <section className="card card--narrow stack" aria-labelledby="auth-title">
        <h1 id="auth-title" className="title-lg">
          {t(copy.title)}
        </h1>
        {error && <Alert tone="error">{error}</Alert>}
        {notice && <Alert>{t(notice)}</Alert>}
        <div className="stack stack--sm">
          <ProviderButtons busy={busy} onSelect={withProvider} />
          <ButtonLink to={PATHS.phoneSignIn} variant="secondary" block>
            {t('auth.phone')}
          </ButtonLink>
        </div>
        <div className="divider">{t('auth.orEmail')}</div>
        <form className="stack" onSubmit={submit} noValidate>
          <TextField
            label={t('auth.email')}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={show(fieldErrors.email)}
          />
          <TextField
            label={t('auth.password')}
            type="password"
            autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={show(fieldErrors.password)}
          />
          <Button type="submit" block busy={busy}>
            {t(copy.submit)}
          </Button>
        </form>
        <div className="cluster cluster--between">
          <Button variant="ghost" onClick={sendSignInLink} disabled={busy}>
            {t('auth.emailLink')}
          </Button>
          {mode === 'sign-in' && (
            <Button variant="ghost" onClick={resetPassword} disabled={busy}>
              {t('auth.forgotPassword')}
            </Button>
          )}
        </div>
        <p className="muted">
          {t(copy.switchText)} <Link to={copy.switchTo}>{t(copy.switchLink)}</Link>
        </p>
      </section>
    </AppShell>
  );
}
