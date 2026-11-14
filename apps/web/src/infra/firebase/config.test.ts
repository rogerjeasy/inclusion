import { appCheckDebugToken, readFirebaseConfig, readRecaptchaSiteKey } from './config';

const full = {
  VITE_FIREBASE_API_KEY: 'k',
  VITE_FIREBASE_AUTH_DOMAIN: 'p.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'p',
  VITE_FIREBASE_STORAGE_BUCKET: 'p.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '1',
  VITE_FIREBASE_APP_ID: '1:1:web:1',
};

describe('readFirebaseConfig', () => {
  it('maps every variable', () => {
    expect(readFirebaseConfig(full)).toEqual({
      apiKey: 'k',
      authDomain: 'p.firebaseapp.com',
      projectId: 'p',
      storageBucket: 'p.firebasestorage.app',
      messagingSenderId: '1',
      appId: '1:1:web:1',
    });
  });

  it('names every missing or blank variable', () => {
    expect(() =>
      readFirebaseConfig({ ...full, VITE_FIREBASE_API_KEY: ' ', VITE_FIREBASE_APP_ID: undefined }),
    ).toThrow('VITE_FIREBASE_API_KEY, VITE_FIREBASE_APP_ID');
  });
});

describe('readRecaptchaSiteKey', () => {
  it('requires the site key', () => {
    expect(() => readRecaptchaSiteKey({})).toThrow('VITE_RECAPTCHA_ENTERPRISE_SITE_KEY');
    expect(readRecaptchaSiteKey({ VITE_RECAPTCHA_ENTERPRISE_SITE_KEY: 'site' })).toBe('site');
  });
});

describe('appCheckDebugToken', () => {
  const token = 'A1B2C3D4-0000-4000-8000-000000000000';
  it('is used in dev builds', () => {
    expect(appCheckDebugToken({ DEV: true, VITE_APPCHECK_DEBUG_TOKEN: token })).toBe(token);
  });
  it('is never used in production builds', () => {
    expect(appCheckDebugToken({ DEV: false, VITE_APPCHECK_DEBUG_TOKEN: token })).toBeUndefined();
    expect(appCheckDebugToken({ VITE_APPCHECK_DEBUG_TOKEN: token })).toBeUndefined();
  });
  it('is absent when blank', () => {
    expect(appCheckDebugToken({ DEV: true, VITE_APPCHECK_DEBUG_TOKEN: '' })).toBeUndefined();
  });
});
