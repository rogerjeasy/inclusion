// The iOS permission prompts (Face ID, Health) are Info.plist strings, localized through
// InfoPlist.xcstrings. Like every other string they come from the web catalogs (ios.infoPlist in
// catalogs/*Ios.ts); this test generates the file and fails when it drifts. Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/application/i18n/iosInfoPlist.test.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { enNative as en, NATIVE_CATALOGS as CATALOGS } from './catalogs/native';
import { LANGUAGES } from './locales';

const ROOT = join(import.meta.dirname, '../../../../..');
const FILE = 'apps/ios/App/Resources/InfoPlist.xcstrings';

function infoPlistStrings(): string {
  const strings: Record<string, unknown> = {};
  for (const key of Object.keys(en.ios.infoPlist).sort()) {
    const localizations: Record<string, unknown> = {};
    for (const l of LANGUAGES) {
      const v = (CATALOGS[l].ios?.infoPlist as Record<string, string> | undefined)?.[key];
      if (v !== undefined) localizations[l] = { stringUnit: { state: 'translated', value: v } };
    }
    strings[key] = { extractionState: 'manual', localizations };
  }
  return `${JSON.stringify({ sourceLanguage: 'en', strings, version: '1.0' }, null, 2)}\n`;
}

describe('iOS Info.plist strings', () => {
  it(`${FILE} matches the web catalogs`, () => {
    const file = join(ROOT, FILE);
    const content = infoPlistStrings();
    if (process.env.UPDATE_FIXTURES === '1') writeFileSync(file, content);
    expect(existsSync(file), `${FILE} is missing: run with UPDATE_FIXTURES=1`).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe(content);
  });

  it('every permission prompt is translated into every language', () => {
    for (const l of LANGUAGES) {
      expect(Object.keys(CATALOGS[l].ios?.infoPlist ?? {}).sort()).toEqual(
        Object.keys(en.ios.infoPlist).sort(),
      );
    }
  });
});
