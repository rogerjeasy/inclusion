import { describe, expect, it, vi } from 'vitest';
import type { AppCheck } from 'firebase/app-check';
import { createLedger } from '../ledger';

type Listener = (r: { token: string }) => void;
const listeners: Listener[] = [];
vi.mock('firebase/app-check', async (orig) => ({
  ...(await orig<typeof import('firebase/app-check')>()),
  onTokenChanged: (_ac: unknown, next: Listener) => {
    listeners.push(next);
    return () => undefined;
  },
}));

describe('App Check in the privacy ledger (G3)', () => {
  it('records each new token once, as carrying no patient data', async () => {
    const { recordAppCheckRefreshes, APP_CHECK_HOST } = await import('./app');
    const ledger = createLedger();
    recordAppCheckRefreshes({} as AppCheck, ledger);
    const emit = listeners[0] as Listener;
    emit({ token: 'a' });
    emit({ token: 'a' }); // replayed to a new listener: not a new request
    emit({ token: 'b' }); // automatic refresh
    await Promise.resolve();
    const entries = await ledger.list();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      host: APP_CHECK_HOST,
      purpose: 'APP_CHECK',
      dataClass: 'NONE',
      carriesPatientData: false,
    });
  });
});
