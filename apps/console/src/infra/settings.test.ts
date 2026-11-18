import { describe, expect, it } from 'vitest';
import { releaseDelayMs, PARK_MS } from './queue';
import { modelErrorCode } from './model';
import { DEFAULT_COMPILER_VERSION } from '@inclusion/trials';
import { settingsFrom } from './settings';

describe('settingsFrom', () => {
  it('uses Remote Config values and derives the concurrency from the rate', () => {
    expect(
      settingsFrom({ model: 'm', version: '2026.11.1', rpm: 20, doubleCompile: false }),
    ).toEqual({
      model: 'm',
      version: '2026.11.1',
      rpm: 20,
      concurrency: 8,
      doubleCompile: false,
    });
    expect(settingsFrom({ rpm: 4 }).concurrency).toBe(2);
  });

  it('falls back to safe defaults for missing or nonsense values', () => {
    expect(settingsFrom({ model: ' ', version: 'nope', rpm: 0 })).toEqual({
      model: 'gemini-4-argon',
      version: DEFAULT_COMPILER_VERSION,
      rpm: 10,
      concurrency: 5,
      // Gate G4 is on unless Remote Config turns it off.
      doubleCompile: true,
    });
    expect(settingsFrom({ rpm: 10_000 }).rpm).toBe(600);
  });
});

describe('releaseDelayMs', () => {
  it('backs off, then parks after the third attempt', () => {
    expect(releaseDelayMs(1)).toBe(2 * 60_000);
    expect(releaseDelayMs(2)).toBe(4 * 60_000);
    expect(releaseDelayMs(3)).toBe(PARK_MS);
  });
});

describe('modelErrorCode', () => {
  it.each([
    ['[429 ] Resource has been exhausted (e.g. check quota).', 'QUOTA'],
    ['RESOURCE_EXHAUSTED', 'QUOTA'],
    ['Deadline exceeded', 'TIMEOUT'],
    ['Response was blocked due to SAFETY', 'BLOCKED'],
    ['fetch failed', 'SDK'],
  ])('%s → %s', (msg, code) => {
    expect(modelErrorCode(new Error(msg))).toBe(code);
  });
});
