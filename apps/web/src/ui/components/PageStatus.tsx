import { useT, type Message } from '../../application';
import { AppShell } from './AppShell';

/** Shown while the session or a lazy route loads. */
export function PageStatus({ message = 'app.loading' }: { message?: Message }) {
  const t = useT();
  return (
    <AppShell>
      <p className="muted" role="status">
        {t(message)}
      </p>
    </AppShell>
  );
}
