// PRV-05 egress sweep and UX-01 calm-language check, over the source tree.
// - Only src/infra may open network connections or import Firebase / FHIR SDKs; everything that
//   leaves the device passes an infra adapter that records it in the privacy ledger.
// - User-facing copy never calls a patient "eligible" and never promises a cure (invariant I7).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { en } from './application/i18n/catalogs/en';

const root = join(__dirname);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && !p.includes('/test/')
      ? [p]
      : [];
  });
}

const NETWORK = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bnew\s+WebSocket\b/,
  /\bnavigator\.sendBeacon\b/,
  /\bEventSource\b/,
  /from\s+['"]firebase(\/[^'"]*)?['"]/,
  /from\s+['"]fhirclient(\/[^'"]*)?['"]/,
  /import\(\s*['"](firebase|fhirclient)/,
];

describe('egress sweep (PRV-05)', () => {
  it('finds network calls and SDK imports only under src/infra', () => {
    const offenders: string[] = [];
    for (const f of files(root)) {
      const rel = relative(root, f);
      if (rel.startsWith('infra/') || rel === 'main.tsx' || rel.startsWith('vite-env')) continue;
      const text = readFileSync(f, 'utf8');
      for (const re of NETWORK) if (re.test(text)) offenders.push(`${rel}: ${re}`);
    }
    expect(offenders).toEqual([]);
  });
});

describe('calm language (UX-01)', () => {
  const strings = (node: unknown, path = ''): [string, string][] =>
    typeof node === 'string'
      ? [[path, node]]
      : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
          strings(v, path ? `${path}.${k}` : k),
        );

  it('never tells a patient they are eligible, and never promises a cure or a percentage chance', () => {
    const bad = strings(en).filter(([, s]) => {
      const t = s.replace(/[“”"]eligible[“”"]/gi, ''); // quoting the banned word to forbid it is fine
      return (
        /\beligib(le|ility)\b(?! criteria)/i.test(t) ||
        /\bwill (cure|work)\b|\bguarantee/i.test(t) ||
        /\d+\s*% (chance|match)/i.test(t)
      );
    });
    expect(bad).toEqual([]);
  });
});
