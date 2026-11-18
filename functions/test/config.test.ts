import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { configLoader, DRIFT_HARD_CAP, parseServerConfig, SERVER_DEFAULTS } from '../src/config.js';

const template = JSON.parse(
  readFileSync(new URL('../../firebase/remoteconfig.template.json', import.meta.url), 'utf8'),
) as { parameters: Record<string, unknown> };
const v = (value: string) => ({ defaultValue: { value } });

describe('parseServerConfig', () => {
  it('reads the published template, whose defaults match the in-code ones', () => {
    expect(parseServerConfig(template.parameters)).toEqual(SERVER_DEFAULTS);
  });

  it('takes valid values and rejects missing, malformed or out-of-range ones', () => {
    expect(
      parseServerConfig({
        double_compile_threshold: v('0.75'),
        review_sample_rate: v('0.2'),
        drift_monitor_enabled: v('true'),
        drift_sample_size: v('3'),
      }),
    ).toEqual({
      doubleCompileThreshold: 0.75,
      reviewSampleRate: 0.2,
      driftMonitorEnabled: true,
      driftSampleSize: 3,
    });
    expect(
      parseServerConfig({
        double_compile_threshold: v('1.5'),
        review_sample_rate: v('lots'),
        drift_monitor_enabled: v('yes'),
        drift_sample_size: v(String(DRIFT_HARD_CAP + 1)),
      }),
    ).toEqual(SERVER_DEFAULTS);
    expect(
      parseServerConfig({ review_sample_rate: { defaultValue: { useInAppDefault: true } } }),
    ).toEqual(SERVER_DEFAULTS);
  });
});

describe('remoteconfig.template.json (contract C4)', () => {
  const t = template as {
    conditions?: { name: string; expression: string }[];
    parameters: Record<
      string,
      {
        defaultValue: { value: string };
        valueType?: string;
        conditionalValues?: Record<string, { value: string }>;
      }
    >;
  };
  it.each([
    ['cloud_backup_enabled', 'BOOLEAN', 'true'],
    ['feature_report_snap', 'BOOLEAN', 'true'],
    ['feature_lens_model', 'BOOLEAN', 'true'],
    ['feature_interview_model', 'BOOLEAN', 'true'],
    ['feature_trial_qa', 'BOOLEAN', 'true'],
    ['feature_share_link', 'BOOLEAN', 'true'],
    ['feature_pressure_map', 'BOOLEAN', 'true'],
    ['feature_impact_counters', 'BOOLEAN', 'true'],
    ['telemetry_enabled_default', 'BOOLEAN', 'false'],
    ['shortlist_size', 'NUMBER', '30'],
    ['judge_batch_size', 'NUMBER', '5'],
    ['judge_timeout_ms', 'NUMBER', '8000'],
    ['judge_prompt_version', 'STRING', 'judge-1'],
    ['min_app_version_web', 'STRING', '0.0.0'],
    ['min_app_version_android', 'STRING', '0.0.0'],
    ['min_app_version_ios', 'STRING', '0.0.0'],
    ['double_compile_enabled', 'BOOLEAN', 'true'],
    ['drift_monitor_enabled', 'BOOLEAN', 'false'],
  ])('%s is a %s defaulting to %s', (key, type, value) => {
    expect(t.parameters[key]?.valueType ?? 'STRING').toBe(type);
    expect(t.parameters[key]?.defaultValue.value).toBe(value);
  });

  it('stages judge_prompt_version through a percent condition that exists', () => {
    const canary = t.conditions?.find((c) => c.name === 'judge_prompt_canary');
    expect(canary?.expression).toMatch(/^percent\b/);
    expect(Object.keys(t.parameters.judge_prompt_version?.conditionalValues ?? {})).toEqual([
      'judge_prompt_canary',
    ]);
    // Every conditional value names a declared condition (the publish fails otherwise).
    const declared = new Set((t.conditions ?? []).map((c) => c.name));
    for (const p of Object.values(t.parameters)) {
      for (const name of Object.keys(p.conditionalValues ?? {})) expect(declared).toContain(name);
    }
  });
});

describe('configLoader', () => {
  it('caches the template and falls back to the defaults when Remote Config fails', async () => {
    let calls = 0;
    let t = 0;
    let fail = false;
    const load = configLoader(
      async () => {
        calls++;
        if (fail) throw new Error('unavailable');
        return { review_sample_rate: v('0.3') };
      },
      () => t,
      1000,
    );
    expect((await load()).reviewSampleRate).toBe(0.3);
    expect((await load()).reviewSampleRate).toBe(0.3);
    expect(calls).toBe(1);
    t = 2000;
    fail = true;
    expect(await load()).toEqual(SERVER_DEFAULTS);
    expect(calls).toBe(2);
  });
});
