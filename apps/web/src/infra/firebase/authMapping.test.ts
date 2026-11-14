import { toAuthErrorCode, toSession, type UserLike } from './authMapping';

const user = (over: Partial<UserLike> = {}): UserLike => ({
  uid: 'u1',
  isAnonymous: false,
  email: 'rosa@example.com',
  displayName: 'Rosa',
  emailVerified: true,
  providerData: [{ providerId: 'password' }],
  ...over,
});

describe('toSession', () => {
  it('maps phone accounts', () => {
    expect(toSession(user({ email: null, providerData: [{ providerId: 'phone' }] }))).toMatchObject(
      { status: 'account', providers: ['phone'] },
    );
  });
  it('maps no user to signed-out', () => {
    expect(toSession(null)).toEqual({ status: 'signed-out' });
  });
  it('maps an anonymous user to an isolated demo instance', () => {
    expect(toSession(user({ uid: 'anon-7', isAnonymous: true }))).toEqual({
      status: 'demo',
      uid: 'anon-7',
    });
  });
  it('maps an account and its providers, dropping unknown ones', () => {
    const s = toSession(
      user({
        providerData: [
          { providerId: 'google.com' },
          { providerId: 'apple.com' },
          { providerId: 'oidc.other' },
        ],
      }),
    );
    expect(s).toMatchObject({ status: 'account', uid: 'u1', providers: ['google', 'apple'] });
  });
});

describe('toAuthErrorCode', () => {
  it('maps Firebase codes', () => {
    expect(toAuthErrorCode({ code: 'auth/email-already-in-use' })).toBe('email-in-use');
    expect(toAuthErrorCode({ code: 'auth/popup-closed-by-user' })).toBe('popup-closed');
    expect(toAuthErrorCode({ code: 'auth/invalid-verification-code' })).toBe('invalid-code');
    expect(toAuthErrorCode({ code: 'auth/expired-action-code' })).toBe('invalid-link');
  });
  it('never reveals whether an email has an account', () => {
    expect(toAuthErrorCode({ code: 'auth/user-not-found' })).toBe('invalid-credentials');
    expect(toAuthErrorCode({ code: 'auth/wrong-password' })).toBe('invalid-credentials');
  });
  it('falls back to unknown', () => {
    expect(toAuthErrorCode(new Error('boom'))).toBe('unknown');
    expect(toAuthErrorCode(null)).toBe('unknown');
  });
});
