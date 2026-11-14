import { useNavigate } from 'react-router-dom';
import { useAuthActions } from '../../application';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { PATHS } from '../routing/paths';
import { Alert } from './Alert';
import { Button, type ButtonVariant } from './Button';

/**
 * Starts a brand-new, isolated demo instance (a new anonymous user) and opens the dashboard.
 * No account, no form. Used on the landing page and to restart a demo.
 */
export function DemoButton({
  label = 'Try the demo',
  variant = 'primary',
}: {
  label?: string;
  variant?: ButtonVariant;
}) {
  const auth = useAuthActions();
  const navigate = useNavigate();
  const { run, busy, error } = useAsyncAction();

  const start = async () => {
    if (await run(() => auth.startDemo())) navigate(PATHS.dashboard, { replace: true });
  };

  return (
    <div className="stack stack--sm">
      <Button variant={variant} busy={busy} onClick={start}>
        {busy ? 'Starting the demo…' : label}
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
