// Server-side settings from the Remote Config template (OPS-05, ADR-09). Terraform publishes the
// template (firebase/remoteconfig.template.json); functions read the default values of the few keys
// they act on. Every value is range-checked, and the in-code defaults (identical to the template)
// apply when Remote Config is unreachable, so a config outage never stops the pipeline.
import { getRemoteConfig } from 'firebase-admin/remote-config';
import { adminApp } from './admin.js';

export interface ServerConfig {
  /** Gate G4: below this hard-rule agreement a double-compiled trial goes to review. */
  readonly doubleCompileThreshold: number;
  /** Human audit sample of trials that passed every gate including G4 (single pass: 25% or more). */
  readonly reviewSampleRate: number;
  /** OPS-07: the nightly drift sample runs only when this is on (default off: it spends AI calls). */
  readonly driftMonitorEnabled: boolean;
  /** OPS-07: trials recompiled per night, never more than DRIFT_HARD_CAP. */
  readonly driftSampleSize: number;
}

export const SERVER_DEFAULTS: ServerConfig = {
  doubleCompileThreshold: 0.9,
  reviewSampleRate: 0.1,
  driftMonitorEnabled: false,
  driftSampleSize: 5,
};

/** The drift monitor never queues more recompiles than this per night, whatever the config says. */
export const DRIFT_HARD_CAP = 20;

type Params = Readonly<Record<string, unknown>>;

function defaultOf(params: Params, key: string): string | undefined {
  const p = params[key];
  if (typeof p !== 'object' || p === null) return undefined;
  const d = (p as { defaultValue?: unknown }).defaultValue;
  if (typeof d !== 'object' || d === null) return undefined;
  const v = (d as { value?: unknown }).value;
  return typeof v === 'string' ? v : undefined;
}

function num(params: Params, key: string, min: number, max: number, fallback: number): number {
  const raw = defaultOf(params, key);
  const n = raw === undefined || raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

function bool(params: Params, key: string, fallback: boolean): boolean {
  const raw = defaultOf(params, key)?.trim().toLowerCase();
  return raw === 'true' ? true : raw === 'false' ? false : fallback;
}

/** Reads the server's keys from a template's `parameters`; anything missing or out of range: default. */
export function parseServerConfig(params: Params): ServerConfig {
  const d = SERVER_DEFAULTS;
  return {
    doubleCompileThreshold: num(params, 'double_compile_threshold', 0, 1, d.doubleCompileThreshold),
    reviewSampleRate: num(params, 'review_sample_rate', 0, 1, d.reviewSampleRate),
    driftMonitorEnabled: bool(params, 'drift_monitor_enabled', d.driftMonitorEnabled),
    driftSampleSize: Math.floor(
      num(params, 'drift_sample_size', 0, DRIFT_HARD_CAP, d.driftSampleSize),
    ),
  };
}

/** Caches the template per instance; failures fall back to the defaults (and are retried later). */
export function configLoader(
  fetchParams: () => Promise<Params>,
  now: () => number = Date.now,
  ttlMs = 10 * 60_000,
): () => Promise<ServerConfig> {
  let cached: { at: number; config: ServerConfig } | undefined;
  return async () => {
    if (cached !== undefined && now() - cached.at < ttlMs) return cached.config;
    try {
      cached = { at: now(), config: parseServerConfig(await fetchParams()) };
      return cached.config;
    } catch {
      return SERVER_DEFAULTS;
    }
  };
}

/** The deployed loader: the published client template (read with roles/firebaseremoteconfig.viewer). */
export const serverConfig = configLoader(
  async () => (await getRemoteConfig(adminApp()).getTemplate()).parameters,
);
