// Fails the build if a value that must never ship appears in a production bundle.
// Usage: node scripts/check-bundle-secrets.mjs <appDir>   (reads <appDir>/.env.local, scans <appDir>/dist)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const NEVER_SHIP = ['VITE_APPCHECK_DEBUG_TOKEN'];
const appDir = process.argv[2] ?? '.';
const envFile = join(appDir, '.env.local');
const dist = join(appDir, 'dist');

const values = existsSync(envFile)
  ? readFileSync(envFile, 'utf8')
      .split('\n')
      .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
      .filter((m) => m && NEVER_SHIP.includes(m[1]) && m[2].trim().length >= 8)
      .map((m) => ({ name: m[1], value: m[2].trim() }))
  : [];

function* files(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* files(p);
    else yield p;
  }
}

let leaks = 0;
for (const file of files(dist)) {
  const text = readFileSync(file, 'utf8');
  for (const { name, value } of values) {
    if (text.includes(value)) {
      console.error(`LEAK: value of ${name} found in ${file}`);
      leaks++;
    }
  }
}
if (leaks > 0) process.exit(1);
console.log(`bundle secret check: ok (${values.length} value(s) checked)`);
