import { AppShell } from './AppShell';

/** Shown while the session or a lazy route loads. */
export function PageStatus({ message = 'Loading…' }: { message?: string }) {
  return (
    <AppShell>
      <p className="muted" role="status">
        {message}
      </p>
    </AppShell>
  );
}
