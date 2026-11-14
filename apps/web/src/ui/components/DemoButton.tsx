import { useAuthActions, useT, type MessageKey } from '../../application';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { Alert } from './Alert';
import { Button, type ButtonVariant } from './Button';

/**
 * Starts a brand-new, isolated demo instance (a new anonymous user) and opens the dashboard.
 * No account, no form. Used on the landing page and to restart a demo.
 */
export function DemoButton({
  label = 'demo.start',
  variant = 'primary',
}: {
  label?: MessageKey;
  variant?: ButtonVariant;
}) {
  const t = useT();
  const auth = useAuthActions();
  const goToDashboard = useGoToDashboard();
  const { run, busy, error } = useAsyncAction();

  const start = async () => {
    goToDashboard(await run(() => auth.startDemo()));
  };

  return (
    <div className="stack stack--sm">
      <Button variant={variant} busy={busy} onClick={start}>
        {busy ? t('demo.starting') : t(label)}
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
