// Remote Config controls (OPS-05, architecture §15): kill switches and model settings, with
// bundled defaults so the app works offline and before the first fetch. The fetch is public (the
// same template for everyone) and recorded in the privacy ledger.
import type { FirebaseApp } from 'firebase/app';
import {
  fetchAndActivate,
  getBoolean,
  getNumber,
  getRemoteConfig,
  getString,
  type RemoteConfig,
} from 'firebase/remote-config';
import type { LedgerPort } from '../../application';

export const CONFIG_DEFAULTS = {
  cloud_backup_enabled: true,
  judge_cloud_model: 'gemini-3.5-flash-lite',
  judge_timeout_ms: 8000,
  judge_batch_size: 5,
  shortlist_size: 30,
} as const;

export interface AppConfig {
  cloudBackupEnabled(): boolean;
  judgeCloudModel(): string;
  judgeTimeoutMs(): number;
  /** Fetches the latest template at most once an hour; never throws. */
  refresh(): Promise<void>;
}

export function createRemoteConfig(app: FirebaseApp, ledger: LedgerPort): AppConfig {
  let rc: RemoteConfig | null = null;
  const get = (): RemoteConfig | null => {
    if (rc) return rc;
    try {
      rc = getRemoteConfig(app);
      rc.settings.minimumFetchIntervalMillis = 3_600_000;
      rc.defaultConfig = { ...CONFIG_DEFAULTS };
    } catch {
      rc = null; // unsupported environment (no IndexedDB): defaults apply
    }
    return rc;
  };
  return {
    cloudBackupEnabled: () => {
      const r = get();
      return r ? getBoolean(r, 'cloud_backup_enabled') : CONFIG_DEFAULTS.cloud_backup_enabled;
    },
    judgeCloudModel: () => {
      const r = get();
      const v = r ? getString(r, 'judge_cloud_model') : '';
      return /^[a-z0-9.-]{3,64}$/.test(v) ? v : CONFIG_DEFAULTS.judge_cloud_model;
    },
    judgeTimeoutMs: () => {
      const r = get();
      const v = r ? getNumber(r, 'judge_timeout_ms') : 0;
      return v >= 1000 && v <= 60_000 ? v : CONFIG_DEFAULTS.judge_timeout_ms;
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
    },
  };
}
