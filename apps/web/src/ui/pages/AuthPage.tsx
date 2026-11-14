import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  hasErrors,
  useAuthActions,
  validateCredentials,
  type CredentialErrors,
  type SignInProvider,
} from '../../application';
import { Alert, AppShell, Button, ProviderButtons, TextField } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { PATHS } from '../routing/paths';

type Mode = 'sign-in' | 'create';

const COPY: Record<
  Mode,
  { title: string; submit: string; switchText: string; switchLink: string; switchTo: string }
> = {
  'sign-in': {
    title: 'Sign in',
    submit: 'Sign in',
    switchText: 'New to Inclusion?',
    switchLink: 'Create an account',
    switchTo: PATHS.createAccount,
  },
  create: {
    title: 'Create an account',
    submit: 'Create account',
    switchText: 'Already have an account?',
    switchLink: 'Sign in',
    switchTo: PATHS.signIn,
  },
};

/** Sign-in and account creation share one screen; only the copy and the submit action differ. */
export function AuthPage({ mode }: { mode: Mode }) {
  const auth = useAuthActions();
  const navigate = useNavigate();
  const { run, busy, error } = useAsyncAction();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<CredentialErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const copy = COPY[mode];

  const succeed = (ok: boolean) => ok && navigate(PATHS.dashboard, { replace: true });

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

  const resetPassword = async () => {
    const errors = validateCredentials(email, 'x', 'sign-in');
    setFieldErrors(errors);
    if (hasErrors(errors)) return;
    if (await run(() => auth.sendPasswordReset(email)))
      setNotice('If an account exists for this email, we sent a link to reset the password.');
  };

  return (
    <AppShell>
      <section className="card card--narrow stack" aria-labelledby="auth-title">
        <h1 id="auth-title" className="title-lg">
          {copy.title}
        </h1>
        {error && <Alert tone="error">{error}</Alert>}
        {notice && <Alert>{notice}</Alert>}
        <ProviderButtons busy={busy} onSelect={withProvider} />
        <div className="divider">or with email</div>
        <form className="stack" onSubmit={submit} noValidate>
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />
          <Button type="submit" block busy={busy}>
            {copy.submit}
          </Button>
        </form>
        {mode === 'sign-in' && (
          <Button variant="ghost" onClick={resetPassword} disabled={busy}>
            Forgot your password?
          </Button>
        )}
        <p className="muted">
          {copy.switchText} <Link to={copy.switchTo}>{copy.switchLink}</Link>
        </p>
      </section>
    </AppShell>
  );
}
