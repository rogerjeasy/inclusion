// Service-worker registration (vite-plugin-pwa, registerType 'prompt'). Implements AppUpdatePort.
import { registerSW } from 'virtual:pwa-register';
import type { AppUpdatePort } from '../../application';

/** How often an open tab checks for a new deploy. */
const CHECK_EVERY_MS = 60 * 60 * 1000;

export function createPwaUpdates(): AppUpdatePort {
  const listeners = new Set<() => void>();
  let ready = false;

  const updateSW = registerSW({
    onNeedRefresh() {
      ready = true;
      listeners.forEach((listener) => listener());
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      setInterval(() => {
        registration.update().catch(() => {
          // Offline or server unreachable: try again at the next interval.
        });
      }, CHECK_EVERY_MS);
    },
  });

  return {
    onUpdateReady(listener) {
      listeners.add(listener);
      if (ready) listener();
      return () => {
        listeners.delete(listener);
      };
    },
    applyUpdate: () => updateSW(true),
  };
}
