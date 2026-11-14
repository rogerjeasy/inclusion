import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  normalizePhone,
  useAuthActions,
  useT,
  validateCode,
  validatePhone,
  type Message,
  type PhoneVerification,
} from '../../application';
import { Alert, AuthLayout, Button, Icon, TextField } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { PATHS } from '../routing/paths';

const RECAPTCHA_CONTAINER_ID = 'phone-recaptcha';

/** Phone sign-in in two steps: the number, then the 6-digit code sent by SMS. */
export function PhoneSignInPage() {
  const t = useT();
  const auth = useAuthActions();
  const goToDashboard = useGoToDashboard();
  const { run, busy, error, clearError } = useAsyncAction();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState<Message | undefined>();
  const [verification, setVerification] = useState<PhoneVerification | null>(null);

  const sendCode = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = validatePhone(phone);
    setFieldError(invalid);
    if (invalid) return;
    await run(async () => {
      setVerification(await auth.sendPhoneCode(normalizePhone(phone), RECAPTCHA_CONTAINER_ID));
    });
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = validateCode(code);
    setFieldError(invalid);
    if (invalid || !verification) return;
    goToDashboard(await run(() => verification.confirm(code)));
  };

  const changeNumber = () => {
    setVerification(null);
    setCode('');
    setFieldError(undefined);
    clearError();
  };

  return (
    <AuthLayout labelledBy="phone-title">
      <header className="stack stack--sm">
        <span className="icon-tile">
          <Icon name="device" className="icon--lg" />
        </span>
        <h1 id="phone-title" className="title-xl">
          {t('phone.title')}
        </h1>
      </header>
      {error && <Alert tone="error">{error}</Alert>}
      {verification ? (
        <form className="stack" onSubmit={confirm} noValidate>
          <Alert>{t('phone.codeSent', { phone: normalizePhone(phone) })}</Alert>
          <TextField
            label={t('phone.code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            code
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            error={fieldError && t(fieldError)}
          />
          <Button type="submit" block busy={busy}>
            {t('phone.confirm')}
          </Button>
          <Button variant="ghost" onClick={changeNumber} disabled={busy}>
            {t('phone.changeNumber')}
          </Button>
        </form>
      ) : (
        <form className="stack" onSubmit={sendCode} noValidate>
          <TextField
            label={t('phone.number')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder={t('phone.placeholder')}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fieldError && t(fieldError)}
          />
          <p className="muted">{t('phone.hint')}</p>
          <Button type="submit" block busy={busy}>
            {t('phone.send')}
          </Button>
        </form>
      )}
      <div id={RECAPTCHA_CONTAINER_ID} className="recaptcha" />
      <p className="muted">
        <Link to={PATHS.signIn}>{t('phone.otherMethods')}</Link>
      </p>
    </AuthLayout>
  );
}
