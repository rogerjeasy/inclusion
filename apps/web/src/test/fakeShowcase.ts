// A ShowcasePort for UI tests: resolves with the sample content.
import { vi } from 'vitest';
import type { ShowcasePort } from '../application';
import { SAMPLE_SHOWCASE } from '../infra/showcase';

export function fakeShowcase() {
  const port = { load: vi.fn(() => Promise.resolve(SAMPLE_SHOWCASE)) } satisfies ShowcasePort;
  return { port };
}
