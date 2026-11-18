// Remote Config controls (OPS-05, architecture §15): every key of the template, with bundled
// defaults so the app works offline and before the first fetch. The fetch is public (the same
// template for everyone) and recorded in the privacy ledger.
import type { FirebaseApp } from 'firebase/app';
import {
  fetchAndActivate,
  getRemoteConfig,
  getValue,
  type RemoteConfig,
} from 'firebase/remote-config';
import {
  configDefaults,
  DEFAULT_SETTINGS,
  readSettings,
  type ConfigPort,
  type LedgerPort,
  type RemoteSettings,
} from '../../application';

/** At most one template fetch an hour per browser (the SDK enforces it too). */
const FETCH_INTERVAL_MS = 3_600_000;

export function createRemoteConfig(
  app: FirebaseApp,
  ledger: LedgerPort,
  appVersion: string,
): ConfigPort {
  let rc: RemoteConfig | null | undefined;
  let current: RemoteSettings = DEFAULT_SETTINGS;
  const listeners = new Set<() => void>();
  const get = (): RemoteConfig | null => {
    if (rc !== undefined) return rc;
    try {
      rc = getRemoteConfig(app);
      rc.settings.minimumFetchIntervalMillis = FETCH_INTERVAL_MS;
      rc.defaultConfig = configDefaults();
    } catch {
      rc = null; // unsupported environment (no IndexedDB): defaults apply
    }
    return rc;
  };
  const read = (): RemoteSettings => {
    const r = get();
    if (!r) return DEFAULT_SETTINGS;
    return readSettings((key) => {
      try {
        const v = getValue(r, key);
        return v.getSource() === 'static' ? undefined : v.asString();
      } catch {
        return undefined;
      }
    });
  };
  current = read();

  return {
    appVersion,
    settings: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async refresh() {
      const r = get();
      if (!r || !navigator.onLine) return;
      try {
        await ledger.append({
          host: 'firebaseremoteconfig.googleapis.com',
          purpose: 'REMOTE_CONFIG',
          bytesOut: 0,
          bytesIn: 0,
          dataClass: 'PUBLIC',
          carriesPatientData: false,
        });
        await fetchAndActivate(r);
      } catch {
        // Offline or blocked: the last activated values (or the defaults) stay in force.
      }
      // Values activated by an earlier session's fetch count too, so always re-read.
      current = read();
      listeners.forEach((l) => l());
    },
  };
}
