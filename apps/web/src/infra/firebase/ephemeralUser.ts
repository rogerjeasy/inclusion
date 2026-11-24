// A throwaway identity for one write (pure orchestration, no SDK imports, so it is unit-testable).
// The clinician viewer (/b/:id) has no account, but the security rules accept writes only from a
// signed-in user. The viewer signs in anonymously just for the write, then deletes that user.

export interface EphemeralUser {
  delete(): Promise<void>;
}

export interface EphemeralAuth {
  /** Signs in a new anonymous user. */
  signIn(): Promise<EphemeralUser>;
  /** Fallback when deletion fails (offline): ends the user on this device. */
  signOut(): Promise<void>;
}

/**
 * Runs `work` as a brand-new anonymous user and deletes the user afterwards, whether the work
 * succeeded or not. If deletion fails, the user is signed out instead (Identity Platform deletes
 * anonymous users after 30 days anyway).
 */
export async function asEphemeralUser<T>(auth: EphemeralAuth, work: () => Promise<T>): Promise<T> {
  const user = await auth.signIn();
  try {
    return await work();
  } finally {
    try {
      await user.delete();
    } catch {
      await auth.signOut().catch(() => undefined);
    }
  }
}
