import { describe, expect, it, vi } from 'vitest';
import { asEphemeralUser, type EphemeralAuth } from './ephemeralUser';

function fakeAuth(deleteFails = false) {
  const calls: string[] = [];
  const auth: EphemeralAuth = {
    signIn: vi.fn(async () => {
      calls.push('signIn');
      return {
        delete: async () => {
          calls.push('delete');
          if (deleteFails) throw new Error('offline');
        },
      };
    }),
    signOut: vi.fn(async () => {
      calls.push('signOut');
    }),
  };
  return { auth, calls };
}

describe('asEphemeralUser (clinician viewer writes)', () => {
  it('signs in before the work and deletes the user after it', async () => {
    const { auth, calls } = fakeAuth();
    const out = await asEphemeralUser(auth, async () => {
      calls.push('work');
      return 42;
    });
    expect(out).toBe(42);
    expect(calls).toEqual(['signIn', 'work', 'delete']);
  });

  it('deletes the user even when the work fails, and rethrows', async () => {
    const { auth, calls } = fakeAuth();
    await expect(
      asEphemeralUser(auth, async () => {
        throw new Error('permission-denied');
      }),
    ).rejects.toThrow('permission-denied');
    expect(calls).toEqual(['signIn', 'delete']);
  });

  it('signs out when deleting the user fails', async () => {
    const { auth, calls } = fakeAuth(true);
    await asEphemeralUser(auth, async () => undefined);
    expect(calls).toEqual(['signIn', 'delete', 'signOut']);
  });

  it('does no work when the sign-in fails', async () => {
    const auth: EphemeralAuth = {
      signIn: async () => {
        throw new Error('network');
      },
      signOut: async () => undefined,
    };
    const work = vi.fn(async () => undefined);
    await expect(asEphemeralUser(auth, work)).rejects.toThrow('network');
    expect(work).not.toHaveBeenCalled();
  });
});
