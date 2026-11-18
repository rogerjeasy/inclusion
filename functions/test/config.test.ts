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
