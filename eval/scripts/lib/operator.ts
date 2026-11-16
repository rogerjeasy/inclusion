// Shared setup for operator scripts that call Firebase AI Logic: the web app's env, the Admin SDK
// (operator credentials) and a client app with an App Check debug token (exchanged once per run).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applicationDefault, initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { initializeApp } from 'firebase/app';
import { CustomProvider, initializeAppCheck } from 'firebase/app-check';

export const repo = join(import.meta.dirname, '..', '..', '..');

const raw: Record<string, string> = Object.fromEntries(
  readFileSync(join(repo, 'apps/web/.env.local'), 'utf8')
    .split('\n')
    .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => [m[1], m[2]]),
);

/** A required variable from apps/web/.env.local. */
export const env = (name: string): string => {
  const v = raw[name];
  if (v === undefined || v === '') throw new Error(`${name} is missing in apps/web/.env.local`);
  return v;
};

const project = env('VITE_FIREBASE_PROJECT_ID');
const admin = initAdmin({ credential: applicationDefault(), projectId: project });
export const db = getFirestore(admin);
export const bundleBucket = () => getStorage(admin).bucket(`${project}-bundles`);

export const clientApp = initializeApp({
  apiKey: env('VITE_FIREBASE_API_KEY'),
  authDomain: env('VITE_FIREBASE_AUTH_DOMAIN'),
  projectId: project,
  appId: env('VITE_FIREBASE_APP_ID'),
});
initializeAppCheck(clientApp, {
  isTokenAutoRefreshEnabled: false,
  provider: new CustomProvider({
    getToken: async () => {
      const url = `https://firebaseappcheck.googleapis.com/v1/projects/${project}/apps/${env('VITE_FIREBASE_APP_ID')}:exchangeDebugToken?key=${env('VITE_FIREBASE_API_KEY')}`;
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ debugToken: env('VITE_APPCHECK_DEBUG_TOKEN') }),
      });
      const d = (await r.json()) as { token?: string };
      if (!d.token) throw new Error('App Check debug exchange failed');
      return { token: d.token, expireTimeMillis: Date.now() + 50 * 60 * 1000 };
    },
  }),
});

/** Token totals from usageMetadata: what a run actually consumed. */
export class Usage {
  calls = 0;
  prompt = 0;
  cached = 0;
  output = 0;
  thoughts = 0;
  add(
    u:
      | {
          promptTokenCount?: number;
          cachedContentTokenCount?: number;
          candidatesTokenCount?: number;
          thoughtsTokenCount?: number;
        }
      | undefined,
  ) {
    this.calls++;
    this.prompt += u?.promptTokenCount ?? 0;
    this.cached += u?.cachedContentTokenCount ?? 0;
    this.output += u?.candidatesTokenCount ?? 0;
    this.thoughts += u?.thoughtsTokenCount ?? 0;
  }
  get total() {
    return this.prompt + this.output + this.thoughts;
  }
  toString() {
    const pct = this.prompt > 0 ? Math.round((this.cached / this.prompt) * 100) : 0;
    return `${this.calls} calls · input ${this.prompt} tokens (${pct}% from Gemini's prompt cache) · output ${this.output} · thinking ${this.thoughts}`;
  }
}
