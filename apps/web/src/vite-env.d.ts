/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_RECAPTCHA_ENTERPRISE_SITE_KEY?: string;
  /** Development and test builds reach the paid cloud model only when this is "true". */
  readonly VITE_AI_LIVE?: string;
  readonly VITE_APPCHECK_DEBUG_TOKEN?: string;
  /** Hearth push: the project's public Web Push (VAPID) key from the Firebase console. */
  readonly VITE_FIREBASE_VAPID_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** This build's version (apps/web/package.json), set by vite.config.ts. */
declare const __APP_VERSION__: string;
