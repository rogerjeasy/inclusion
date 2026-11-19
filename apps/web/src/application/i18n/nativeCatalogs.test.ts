// The web catalogs are the single source of user-facing text (AGENTS.md §5). This test generates the
// Android string resources and the iOS string catalog from them, and fails when the files in the
// native apps drift. Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/application/i18n/nativeCatalogs.test.ts
// Keys are flattened with "_" (home.titleSample → home_titleSample); {placeholders} are kept and
// filled at runtime by each app's translator, exactly as on the web.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { enNative as en, NATIVE_CATALOGS as CATALOGS } from './catalogs/native';
import { LANGUAGES } from './locales';

const ROOT = join(import.meta.dirname, '../../../../..');

type Tree = { readonly [k: string]: string | Tree };

function flatten(node: Tree, prefix = ''): [string, string][] {
  return Object.entries(node).flatMap(([k, v]) => {
    const key = `${prefix}${k.replace(/-/g, '_')}`;
    return typeof v === 'string' ? [[key, v] as [string, string]] : flatten(v, `${key}_`);
  });
}

/** Android string-resource escaping (aapt2): XML entities, quotes, a leading @ or ?. */
function androidEscape(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/^([@?])/, '\\$1');
}

function androidXml(entries: readonly [string, string][]): string {
  const lines = entries.map(([k, v]) => {
    const formatted = v.includes('%') ? ' formatted="false"' : '';
    return `    <string name="${k}"${formatted}>${androidEscape(v)}</string>`;
  });
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!-- Generated from apps/web/src/application/i18n/catalogs by nativeCatalogs.test.ts. Do not edit. -->',
    '<resources>',
    ...lines,
    '</resources>',
    '',
  ].join('\n');
}

/** An Xcode string catalog (.xcstrings) with every language; English is the source. */
function xcstrings(): string {
  const english = flatten(en as unknown as Tree);
  const byLang = Object.fromEntries(
    LANGUAGES.map((l) => [l, new Map(flatten(CATALOGS[l] as unknown as Tree))]),
  );
  const strings: Record<string, unknown> = {};
  for (const [key, value] of english) {
    const localizations: Record<string, unknown> = {};
    for (const l of LANGUAGES) {
      const v = l === 'en' ? value : byLang[l]?.get(key);
      if (v !== undefined) localizations[l] = { stringUnit: { state: 'translated', value: v } };
    }
    strings[key] = { extractionState: 'manual', localizations };
  }
  return `${JSON.stringify({ sourceLanguage: 'en', strings, version: '1.0' }, null, 2)}\n`;
}

function files(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of LANGUAGES) {
    const dir = l === 'en' ? 'values' : `values-${l}`;
    out[`apps/android/app/src/main/res/${dir}/strings.xml`] = androidXml(
      flatten(CATALOGS[l] as unknown as Tree),
    );
  }
  out['apps/ios/App/Resources/Localizable.xcstrings'] = xcstrings();
  return out;
}

describe('native string catalogs', () => {
  const update = process.env.UPDATE_FIXTURES === '1';
  for (const [path, content] of Object.entries(files())) {
    it(`${path} matches the web catalogs`, () => {
      const file = join(ROOT, path);
      if (update) {
        mkdirSync(join(file, '..'), { recursive: true });
        writeFileSync(file, content);
      }
      expect(existsSync(file), `${path} is missing: run with UPDATE_FIXTURES=1`).toBe(true);
      expect(readFileSync(file, 'utf8')).toBe(content);
    });
  }

  it('every flattened key is a valid Android resource name', () => {
    for (const [k] of flatten(en as unknown as Tree)) expect(k).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/);
  });
});
