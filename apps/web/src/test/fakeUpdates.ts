// An AppUpdatePort for UI tests: call announce() to simulate a downloaded new version.
import { vi } from 'vitest';
import type { AppUpdatePort } from '../application';

export function fakeUpdates() {
  const listeners = new Set<() => void>();
  const port = {
    onUpdateReady: vi.fn((listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
    applyUpdate: vi.fn(async () => {}),
  } satisfies AppUpdatePort;
  return { port, announce: () => listeners.forEach((l) => l()) };
}
