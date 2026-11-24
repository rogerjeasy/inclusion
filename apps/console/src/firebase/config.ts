// Mirrors apps/web/src/infra/firebase/config.ts (tested there). Keep the two in sync.
// Pure configuration parsing for Firebase. No SDK imports, so it is unit-testable.
export type EnvLike = Readonly<Record<string, string | boolean | undefined>>;

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

const REQUIRED = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
} as const satisfies Record<keyof FirebaseWebConfig, string>;

function str(env: EnvLike, key: string): string | undefined {
  const v = env[key];
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
}

/** Reads the Firebase web config; throws naming every missing variable (fail fast, fail loud). */
export function readFirebaseConfig(env: EnvLike): FirebaseWebConfig {
  const missing: string[] = [];
  const out = {} as Record<keyof FirebaseWebConfig, string>;
  for (const [field, key] of Object.entries(REQUIRED) as [keyof FirebaseWebConfig, string][]) {
    const v = str(env, key);
    if (v === undefined) missing.push(key);
    else out[field] = v;
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing Firebase config: ${missing.join(', ')} (see apps/console/.env.example)`,
    );
  }
  return out;
}

export function readRecaptchaSiteKey(env: EnvLike): string {
  const v = str(env, 'VITE_RECAPTCHA_ENTERPRISE_SITE_KEY');
  if (v === undefined) throw new Error('Missing VITE_RECAPTCHA_ENTERPRISE_SITE_KEY (App Check)');
  return v;
}

/**
 * The App Check debug token is honoured ONLY in dev builds. In a production build `DEV` is the
 * constant `false`, so this returns undefined and the bundler drops the token string entirely.
 */
export function appCheckDebugToken(env: EnvLike): string | undefined {
  if (env.DEV !== true) return undefined;
  return str(env, 'VITE_APPCHECK_DEBUG_TOKEN');
}
