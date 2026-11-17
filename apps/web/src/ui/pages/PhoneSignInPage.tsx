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
import { Alert, Button, Icon, TextField } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { cn } from '../lib/utils';
import { PATHS } from '../routing/paths';
import { AuthLayout } from './auth/AuthLayout';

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

  const step = verification ? 2 : 1;

  return (
    <AuthLayout labelledBy="phone-title">
      <Link to={PATHS.signIn} className="authx__crumb">
        <Icon name="arrow-left" />
        {t('phone.otherMethods')}
      </Link>
      <header className="authx__head">
        <span className="authx__badge-tile">
          <Icon name={step === 1 ? 'device' : 'sms'} />
        </span>
        <span className="authx__eyebrow">{t('signin.phoneEyebrow')}</span>
        <h1 id="phone-title" className="authx__title">
          {t('phone.title')}
        </h1>
      </header>
      <ol className="stepper" aria-label={t('signin.phoneSteps')}>
        {(['signin.phoneStep1', 'signin.phoneStep2'] as const).map((label, i) => (
          <li
            key={label}
            className={cn(
              'stepper__item',
              i + 1 < step && 'stepper__item--done',
              i + 1 === step && 'stepper__item--current',
            )}
            aria-current={i + 1 === step ? 'step' : undefined}
          >
            <span className="stepper__dot" aria-hidden="true">
              {i + 1 < step ? <Icon name="check" /> : i + 1}
            </span>
            <span className="stepper__label">{t(label)}</span>
          </li>
        ))}
      </ol>
      {error && <Alert tone="error">{error}</Alert>}
      {verification ? (
        <form className="authx__form" onSubmit={confirm} noValidate key="code">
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
          <Button type="submit" block size="lg" busy={busy}>
            {t('phone.confirm')}
            <Icon name="arrow-right" className="icon--end" />
          </Button>
          <button type="button" className="authx__text-btn" onClick={changeNumber} disabled={busy}>
            <Icon name="restart" />
            {t('phone.changeNumber')}
          </button>
        </form>
      ) : (
        <form className="authx__form" onSubmit={sendCode} noValidate key="number">
          <TextField
            label={t('phone.number')}
            type="tel"
            inputMode="tel"
            icon="device"
            autoComplete="tel"
            placeholder={t('phone.placeholder')}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fieldError && t(fieldError)}
          />
          <p className="authx__note">
            <Icon name="info" />
            {t('phone.hint')}
          </p>
          <Button type="submit" block size="lg" busy={busy}>
            {t('phone.send')}
            <Icon name="arrow-right" className="icon--end" />
          </Button>
        </form>
      )}
      <div id={RECAPTCHA_CONTAINER_ID} className="recaptcha" />
    </AuthLayout>
  );
}
