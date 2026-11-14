import { useAuthActions, useT, type MessageKey } from '../../application';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useGoToDashboard } from '../hooks/useGoToDashboard';
import { Alert } from './Alert';
import { Button, type ButtonVariant } from './Button';
import { Icon } from './Icon';

/**
 * Starts a brand-new, isolated demo instance (a new anonymous user) and opens the dashboard.
 * No account, no form. Used on the landing page and to restart a demo.
 */
export function DemoButton({
  label = 'demo.start',
  variant = 'accent',
  size,
  block,
}: {
  label?: MessageKey;
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  block?: boolean;
}) {
  const t = useT();
  const auth = useAuthActions();
  const goToDashboard = useGoToDashboard();
  const { run, busy, error } = useAsyncAction();
  const restart = label === 'demo.restart';

  const start = async () => {
    goToDashboard(await run(() => auth.startDemo()));
  };

  return (
    <div className="stack stack--sm">
      <Button variant={variant} size={size} block={block} busy={busy} onClick={start}>
        {!busy && restart && <Icon name="restart" />}
        {busy ? t('demo.starting') : t(label)}
        {!busy && !restart && <Icon name="arrow-right" className="icon--end" />}
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
