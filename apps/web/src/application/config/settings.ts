// Remote Config controls (OPS-05, contract C4): kill switches per feature, model and screening
// sizes, the judge prompt variant, and the minimum app version. The defaults here are identical to
// firebase/remoteconfig.template.json, so the app behaves the same offline and before the first
// fetch. Values from the server are untrusted: anything out of range falls back to its default.

/** Features that a kill switch can turn off ("This is turned off for now", never an error). */
export const FEATURES = [
  'report_snap',
  'lens_model',
  'interview_model',
  'trial_qa',
  'share_link',
  'pressure_map',
  'impact_counters',
] as const;
export type Feature = (typeof FEATURES)[number];

/** Judge prompt variants this build knows; an unknown id from the server falls back to the first. */
export const JUDGE_PROMPT_VERSIONS = ['judge-1'] as const;
export type JudgePromptVersion = (typeof JUDGE_PROMPT_VERSIONS)[number];

export interface RemoteSettings {
  readonly cloudBackupEnabled: boolean;
  readonly features: Readonly<Record<Feature, boolean>>;
  /** Default of the "Share anonymous usage counts" toggle (PRV-13). */
  readonly telemetryEnabledDefault: boolean;
  readonly shortlistSize: number;
  readonly judgeBatchSize: number;
  readonly judgeTimeoutMs: number;
  readonly judgePromptVersion: JudgePromptVersion;
  readonly judgeCloudModel: string;
  readonly bundleMaxAgeDays: number;
  /** Below it, the app shows a blocking "Please update" screen. */
  readonly minAppVersionWeb: string;
}

/** The Remote Config parameter names, as in the template. */
export const CONFIG_KEYS = {
  cloudBackupEnabled: 'cloud_backup_enabled',
  telemetryEnabledDefault: 'telemetry_enabled_default',
  shortlistSize: 'shortlist_size',
  judgeBatchSize: 'judge_batch_size',
  judgeTimeoutMs: 'judge_timeout_ms',
  judgePromptVersion: 'judge_prompt_version',
  judgeCloudModel: 'judge_cloud_model',
  bundleMaxAgeDays: 'bundle_max_age_days',
  minAppVersionWeb: 'min_app_version_web',
} as const;

export const featureKey = (f: Feature): string => `feature_${f}`;

export const DEFAULT_SETTINGS: RemoteSettings = {
  cloudBackupEnabled: true,
  features: Object.fromEntries(FEATURES.map((f) => [f, true])) as Record<Feature, boolean>,
  telemetryEnabledDefault: false,
  shortlistSize: 30,
  judgeBatchSize: 5,
  judgeTimeoutMs: 8000,
  judgePromptVersion: 'judge-1',
  judgeCloudModel: 'gemini-3.5-flash-lite',
  bundleMaxAgeDays: 21,
  minAppVersionWeb: '0.0.0',
};

/** Every key with its default as a string, for the Remote Config SDK's in-app defaults. */
export function configDefaults(): Record<string, string | number | boolean> {
  const d = DEFAULT_SETTINGS;
  return {
    [CONFIG_KEYS.cloudBackupEnabled]: d.cloudBackupEnabled,
    [CONFIG_KEYS.telemetryEnabledDefault]: d.telemetryEnabledDefault,
    [CONFIG_KEYS.shortlistSize]: d.shortlistSize,
    [CONFIG_KEYS.judgeBatchSize]: d.judgeBatchSize,
    [CONFIG_KEYS.judgeTimeoutMs]: d.judgeTimeoutMs,
    [CONFIG_KEYS.judgePromptVersion]: d.judgePromptVersion,
    [CONFIG_KEYS.judgeCloudModel]: d.judgeCloudModel,
    [CONFIG_KEYS.bundleMaxAgeDays]: d.bundleMaxAgeDays,
    [CONFIG_KEYS.minAppVersionWeb]: d.minAppVersionWeb,
    ...Object.fromEntries(FEATURES.map((f) => [featureKey(f), d.features[f]])),
  };
}

const bool = (raw: string | undefined, fallback: boolean): boolean => {
  const v = raw?.trim().toLowerCase();
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return fallback;
};

const int = (raw: string | undefined, min: number, max: number, fallback: number): number => {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

const VERSION = /^\d{1,4}(\.\d{1,4}){0,2}$/;
const MODEL = /^[a-z0-9.-]{3,64}$/;

/** Reads every setting through `read` (the raw string Remote Config holds, or undefined). */
export function readSettings(read: (key: string) => string | undefined): RemoteSettings {
  const d = DEFAULT_SETTINGS;
  const prompt = read(CONFIG_KEYS.judgePromptVersion)?.trim() ?? '';
  const model = read(CONFIG_KEYS.judgeCloudModel)?.trim() ?? '';
  const minWeb = read(CONFIG_KEYS.minAppVersionWeb)?.trim() ?? '';
  return {
    cloudBackupEnabled: bool(read(CONFIG_KEYS.cloudBackupEnabled), d.cloudBackupEnabled),
    features: Object.fromEntries(
      FEATURES.map((f) => [f, bool(read(featureKey(f)), d.features[f])]),
    ) as Record<Feature, boolean>,
    telemetryEnabledDefault: bool(
      read(CONFIG_KEYS.telemetryEnabledDefault),
      d.telemetryEnabledDefault,
    ),
    shortlistSize: int(read(CONFIG_KEYS.shortlistSize), 0, 200, d.shortlistSize),
    // The judge never takes more than 5 questions per call (MAT-02), whatever the server says.
    judgeBatchSize: int(read(CONFIG_KEYS.judgeBatchSize), 1, 5, d.judgeBatchSize),
    judgeTimeoutMs: int(read(CONFIG_KEYS.judgeTimeoutMs), 1000, 60_000, d.judgeTimeoutMs),
    judgePromptVersion: (JUDGE_PROMPT_VERSIONS as readonly string[]).includes(prompt)
      ? (prompt as JudgePromptVersion)
      : d.judgePromptVersion,
    judgeCloudModel: MODEL.test(model) ? model : d.judgeCloudModel,
    bundleMaxAgeDays: int(read(CONFIG_KEYS.bundleMaxAgeDays), 1, 365, d.bundleMaxAgeDays),
    minAppVersionWeb: VERSION.test(minWeb) ? minWeb : d.minAppVersionWeb,
  };
}

/** Compares dotted versions numerically ("1.10.0" > "1.9.3"); missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((x) => Number.parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** True when this build is older than the minimum the server requires. */
export function needsUpdate(appVersion: string, minimum: string): boolean {
  return compareVersions(appVersion, minimum) < 0;
}

/** Remote Config, as the application sees it. Implemented in src/infra/config. */
export interface ConfigPort {
  /** This build's version (package.json), compared with `min_app_version_web`. */
  readonly appVersion: string;
  /** The active settings (bundled defaults until a fetch succeeds). */
  settings(): RemoteSettings;
  /** Called after newly fetched values are activated. Returns unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Fetches the latest template (rate-limited by the SDK); never throws. */
  refresh(): Promise<void>;
}
