// A PreferencesPort for UI tests: in-memory storage and a configurable device language.
import { vi } from 'vitest';
import type { PreferencesPort, StoredPreferences } from '../application';

export function fakePreferences(
  initial: StoredPreferences = { language: null, theme: 'system' },
  deviceLanguages: readonly string[] = ['en-US'],
) {
  let stored = initial;
  const port = {
    read: vi.fn(() => stored),
    write: vi.fn((next: StoredPreferences) => {
      stored = next;
    }),
    systemLanguages: vi.fn(() => deviceLanguages),
    apply: vi.fn(),
  } satisfies PreferencesPort;
  return { port, stored: () => stored };
}
