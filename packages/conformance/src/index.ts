import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const vectorsDir = join(here, '..', 'vectors');
export const fixturesDir = join(here, '..', 'fixtures');

export function loadVectors(): Array<{ id: string; [k: string]: unknown }> {
  return readdirSync(vectorsDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(vectorsDir, f), 'utf8')));
}
