// A TrialsPort for UI tests: a ready bundle by default, or any sync result.
import { vi } from 'vitest';
import type { CriteriaProgram, TrialsPort, TrialsSync } from '../application';

export const READY = {
  status: 'ready',
  bundle: {
    version: 3,
    sha256: 'a'.repeat(64),
    trials: 1142,
    namedQuery: 'oncology-us-trials',
    builtAt: '2026-11-16T08:00:00.000Z',
  },
  updated: false,
  stale: false,
} as const satisfies TrialsSync;

export function fakeTrials(result: TrialsSync = READY, programs: readonly CriteriaProgram[] = []) {
  const port = {
    sync: vi.fn(() => Promise.resolve(result)),
    programs: vi.fn(() => Promise.resolve([...programs])),
  } satisfies TrialsPort;
  return { port };
}
