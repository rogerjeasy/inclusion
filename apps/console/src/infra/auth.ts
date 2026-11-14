// Staff sign-in for the console. Access needs a custom claim (`admin` or `reviewer`), set with
// functions/scripts/staff.mjs; the security rules enforce the same claims.
import type { FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';

export interface Staff {
  readonly uid: string;
  readonly email: string | null;
  readonly admin: boolean;
  readonly reviewer: boolean;
}

export type StaffSession =
  | { readonly state: 'loading' }
  | { readonly state: 'signedOut' }
  | { readonly state: 'signedIn'; readonly staff: Staff };

export function consoleAuth(app: FirebaseApp) {
  const auth: Auth = getAuth(app);
  return {
    watch(cb: (s: StaffSession) => void): () => void {
      return onAuthStateChanged(auth, (user) => {
        if (user === null) return cb({ state: 'signedOut' });
        // Force a refresh so a claim granted a moment ago applies without signing out.
        void user.getIdTokenResult(true).then(
          (t) =>
            cb({
              state: 'signedIn',
              staff: {
                uid: user.uid,
                email: user.email,
                admin: t.claims.admin === true,
                reviewer: t.claims.reviewer === true,
              },
            }),
          () => cb({ state: 'signedOut' }),
        );
      });
    },
    signIn: () => signInWithPopup(auth, new GoogleAuthProvider()).then(() => undefined),
    signOut: () => signOut(auth),
  };
}
export type ConsoleAuth = ReturnType<typeof consoleAuth>;
