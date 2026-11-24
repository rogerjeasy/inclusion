// Firebase bootstrap. Infrastructure layer: the only place that initializes Firebase SDKs.
import {
  initializeAppCheck,
  onTokenChanged,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import { initializeApp, type FirebaseApp } from 'firebase/app';
import type { LedgerPort } from '../../application';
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
 * Its token refreshes are network calls the SDK makes on its own: `recordAppCheckRefreshes`
 * puts each one in the privacy ledger.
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

/** The second Firebase app's name: the clinician viewer's own, separate identity. */
export const VIEWER_APP_NAME = 'brief-viewer';
let viewerApp: FirebaseApp | undefined;

/**
 * A second Firebase app, made only when the clinician viewer sends answers. Its Auth instance is
 * separate from the patient app's, so the viewer's throwaway anonymous user never replaces or
 * becomes the session of whoever uses this browser. App Check attests it like the main app.
 */
export function initViewerApp(env: EnvLike = viteEnv()): FirebaseApp {
  if (viewerApp) return viewerApp;
  const { app } = initFirebase(env);
  const viewer = initializeApp(app.options, VIEWER_APP_NAME);
  initializeAppCheck(viewer, {
    provider: new ReCaptchaEnterpriseProvider(readRecaptchaSiteKey(env)),
    isTokenAutoRefreshEnabled: false,
  });
  viewerApp = viewer;
  return viewer;
}

/** App Check's token exchange host (reCAPTCHA Enterprise attestation, no app data). */
export const APP_CHECK_HOST = 'content-firebaseappcheck.googleapis.com';

/**
 * Records every App Check token the SDK obtains (the first one and each automatic refresh) in the
 * privacy ledger (G3). The exchange carries a device attestation, never anything about the
 * patient. Returns unsubscribe.
 */
export function recordAppCheckRefreshes(appCheck: AppCheck, ledger: LedgerPort): () => void {
  let last: string | null = null;
  return onTokenChanged(
    appCheck,
    (result) => {
      // The SDK may replay the current token to a new listener: count each token once.
      if (result.token === last) return;
      last = result.token;
      void ledger.append({
        host: APP_CHECK_HOST,
        purpose: 'APP_CHECK',
        bytesOut: 0,
        bytesIn: 0,
        dataClass: 'NONE',
        carriesPatientData: false,
      });
    },
    () => undefined,
  );
}
