import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  configDefaults,
  DEFAULT_SETTINGS,
  FEATURES,
  featureKey,
  needsUpdate,
  readSettings,
} from './settings';

const TEMPLATE = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../../../../firebase/remoteconfig.template.json'),
    'utf8',
  ),
) as { parameters: Record<string, { defaultValue: { value: string } }> };

describe('Remote Config settings (OPS-05)', () => {
  it('uses the defaults when nothing has been fetched', () => {
    expect(readSettings(() => undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('has in-app defaults identical to the Terraform template for every key both define', () => {
    for (const [key, value] of Object.entries(configDefaults())) {
      const t = TEMPLATE.parameters[key];
      if (!t) continue; // the backend adds new keys to the template; the code default stands
      expect(String(value), key).toBe(t.defaultValue.value);
    }
  });

  it('reads every key from the server', () => {
    const raw: Record<string, string> = {
      cloud_backup_enabled: 'false',
      telemetry_enabled_default: 'true',
      shortlist_size: '12',
      judge_batch_size: '3',
      judge_timeout_ms: '5000',
      judge_prompt_version: 'judge-1',
      judge_cloud_model: 'gemini-x-lite',
      bundle_max_age_days: '30',
      min_app_version_web: '1.2.0',
      feature_report_snap: 'false',
      feature_trial_qa: 'false',
    };
    const s = readSettings((k) => raw[k]);
    expect(s).toMatchObject({
      cloudBackupEnabled: false,
      telemetryEnabledDefault: true,
      shortlistSize: 12,
      judgeBatchSize: 3,
      judgeTimeoutMs: 5000,
      judgeCloudModel: 'gemini-x-lite',
      bundleMaxAgeDays: 30,
      minAppVersionWeb: '1.2.0',
    });
    expect(s.features.report_snap).toBe(false);
    expect(s.features.trial_qa).toBe(false);
    expect(s.features.share_link).toBe(true);
  });

  it('falls back to the default for anything out of range or malformed', () => {
    const raw: Record<string, string> = {
      judge_batch_size: '50',
      shortlist_size: '-1',
      judge_timeout_ms: 'soon',
      judge_prompt_version: 'judge-99',
      judge_cloud_model: 'Bad Model!',
      min_app_version_web: 'latest',
      feature_lens_model: 'maybe',
    };
    const s = readSettings((k) => raw[k]);
    expect(s.judgeBatchSize).toBe(5);
    expect(s.shortlistSize).toBe(30);
    expect(s.judgeTimeoutMs).toBe(8000);
    expect(s.judgePromptVersion).toBe('judge-1');
    expect(s.judgeCloudModel).toBe(DEFAULT_SETTINGS.judgeCloudModel);
    expect(s.minAppVersionWeb).toBe('0.0.0');
    expect(s.features.lens_model).toBe(true);
  });

  it('names a feature_* switch for every feature', () => {
    expect(FEATURES.map(featureKey)).toContain('feature_impact_counters');
    expect(Object.keys(configDefaults())).toHaveLength(9 + FEATURES.length);
  });
});

describe('minimum app version', () => {
  it('compares dotted versions numerically', () => {
    expect(compareVersions('1.10.0', '1.9.3')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.9.9', '1.0.0')).toBe(-1);
  });

  it('asks for an update only below the minimum', () => {
    expect(needsUpdate('1.0.0', '0.0.0')).toBe(false);
    expect(needsUpdate('1.0.0', '1.0.0')).toBe(false);
    expect(needsUpdate('1.0.0', '1.0.1')).toBe(true);
  });
});
