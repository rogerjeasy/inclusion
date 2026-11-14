// Firebase bootstrap. Infrastructure layer: the only place that initializes Firebase SDKs.
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  appCheckDebugToken,
  readFirebaseConfig,
  readRecaptchaSiteKey,
  type EnvLike,
} from './config';

declare global {
  // Read by the App Check SDK before initialization (debug provider).
  var FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean | undefined;
}

export interface FirebaseHandles {
  app: FirebaseApp;
  appCheck: AppCheck;
}

let handles: FirebaseHandles | undefined;

/**
 * Reads each variable by a static property access. Never pass `import.meta.env` as a whole object:
 * Vite then inlines EVERY VITE_* value into the bundle, including the App Check debug token.
 * Here, in a production build `import.meta.env.DEV` is the literal `false`, so the token branch is
 * dead code and the string is dropped (checked against the built bundle).
 */
function viteEnv(): EnvLike {
  return {
    DEV: import.meta.env.DEV,
    VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
    VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
    VITE_RECAPTCHA_ENTERPRISE_SITE_KEY: import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY,
    VITE_APPCHECK_DEBUG_TOKEN: import.meta.env.DEV
      ? import.meta.env.VITE_APPCHECK_DEBUG_TOKEN
      : undefined,
  };
}

/**
 * Initializes Firebase and App Check exactly once. App Check must be up before any call to
 * Firestore, Functions or AI Logic, because enforcement protects all three (architecture §7.3).
 *
 * TODO(ledger, G3): App Check token refreshes are SDK-made network calls; record them in the
 * privacy ledger at this call site once the ledger exists.
 */
export function initFirebase(env: EnvLike = viteEnv()): FirebaseHandles {
  if (handles) return handles;

  const app = initializeApp(readFirebaseConfig(env));

  const debugToken = appCheckDebugToken(env);
  if (debugToken !== undefined) globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;

  const appCheck = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(readRecaptchaSiteKey(env)),
    isTokenAutoRefreshEnabled: true,
  });

  handles = { app, appCheck };
  return handles;
}
