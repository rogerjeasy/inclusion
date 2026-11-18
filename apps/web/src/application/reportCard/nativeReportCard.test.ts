// The Model Report Card (contract C6) ships to Android and iOS as a resource copy of
// eval/results/report-card.json, generated the same way as the string catalogs. Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/application/reportCard/nativeReportCard.test.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '../../../../..');
const SOURCE = join(ROOT, 'eval/results/report-card.json');
const COPIES = [
  'apps/android/app/src/main/res/raw/report_card.json',
  'apps/ios/App/Resources/report-card.json',
];

describe('native Model Report Card copies', () => {
  const update = process.env.UPDATE_FIXTURES === '1';
  const content = readFileSync(SOURCE, 'utf8');
  for (const path of COPIES) {
    it(`${path} matches eval/results/report-card.json`, () => {
      const file = join(ROOT, path);
      if (update) {
        mkdirSync(join(file, '..'), { recursive: true });
        writeFileSync(file, content);
      }
      expect(existsSync(file), `${path} is missing: run with UPDATE_FIXTURES=1`).toBe(true);
      expect(readFileSync(file, 'utf8')).toBe(content);
    });
  }
});
