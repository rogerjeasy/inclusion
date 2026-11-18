// Compiler settings from Remote Config (architecture §15). Bundled defaults are used when Remote
// Config is unreachable.
import type { FirebaseApp } from 'firebase/app';
import { fetchAndActivate, getRemoteConfig, getValue } from 'firebase/remote-config';
import { resolveCompilerVersion } from '@inclusion/trials';
import type { CompilerSettings } from '../compile/worker';

export const DEFAULT_SETTINGS: CompilerSettings = {
  model: 'gemini-4-argon',
  version: resolveCompilerVersion(undefined),
  rpm: 10,
  concurrency: 3,
  doubleCompile: true,
};

export function settingsFrom(values: {
  model?: string;
  version?: string;
  rpm?: number;
  doubleCompile?: boolean;
}): CompilerSettings {
  const rpm =
    values.rpm !== undefined && Number.isFinite(values.rpm) && values.rpm >= 1
      ? Math.min(values.rpm, 600)
      : DEFAULT_SETTINGS.rpm;
  return {
    model: values.model?.trim() || DEFAULT_SETTINGS.model,
    version: resolveCompilerVersion(values.version),
    rpm,
    // Enough parallel calls to use the rate at ~30 s per compile, never more than 8.
    concurrency: Math.max(1, Math.min(8, Math.ceil(rpm / 2))),
    doubleCompile: values.doubleCompile ?? DEFAULT_SETTINGS.doubleCompile,
  };
}

export async function loadSettings(app: FirebaseApp): Promise<CompilerSettings> {
  const rc = getRemoteConfig(app);
  rc.settings.minimumFetchIntervalMillis = 10 * 60_000;
  rc.defaultConfig = {
    compiler_model: DEFAULT_SETTINGS.model,
    compiler_prompt_version: DEFAULT_SETTINGS.version,
    compile_rpm: DEFAULT_SETTINGS.rpm,
    double_compile_enabled: DEFAULT_SETTINGS.doubleCompile,
  };
  try {
    await fetchAndActivate(rc);
  } catch {
    // Offline or blocked: the defaults above apply.
  }
  return settingsFrom({
    model: getValue(rc, 'compiler_model').asString(),
    version: getValue(rc, 'compiler_prompt_version').asString(),
    rpm: getValue(rc, 'compile_rpm').asNumber(),
    doubleCompile: getValue(rc, 'double_compile_enabled').asBoolean(),
  });
}
