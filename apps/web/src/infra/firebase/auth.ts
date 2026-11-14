// Firebase Authentication adapter: implements the application's AuthPort.
import type { FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type AuthProvider,
} from 'firebase/auth';
import { AuthError, type AuthPort, type SignInProvider } from '../../application';
import { firebaseErrorCode, toAuthErrorCode, toSession } from './authMapping';

function providerFor(id: SignInProvider): AuthProvider {
  if (id === 'google') {
    const google = new GoogleAuthProvider();
    google.setCustomParameters({ prompt: 'select_account' });
    return google;
  }
  const apple = new OAuthProvider('apple.com');
  apple.addScope('email');
  apple.addScope('name');
  return apple;
}

/** Runs an SDK call and rethrows any failure as an AuthError the UI can explain. */
async function guarded<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw new AuthError(toAuthErrorCode(error), error);
  }
}

/**
 * Ends the current session. A demo (anonymous) user is deleted rather than signed out of, so its
 * instance can never be resumed or mixed with the next one; an account is just signed out.
 */
async function endCurrentSession(auth: Auth): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  if (user.isAnonymous) {
    try {
      await user.delete();
      return;
    } catch {
      // Deletion can fail offline; signing out still ends the instance on this device, and
      // Identity Platform deletes anonymous users after 30 days (terraform/auth.tf).
    }
  }
  await signOut(auth);
}

export function createFirebaseAuth(app: FirebaseApp): AuthPort {
  const auth = getAuth(app);
  auth.useDeviceLanguage();

  return {
    onSessionChange: (listener) => onAuthStateChanged(auth, (user) => listener(toSession(user))),

    startDemo: () =>
      guarded(async () => {
        await endCurrentSession(auth);
        await signInAnonymously(auth);
      }),

    // A demo instance is never upgraded into an account: its synthetic data must not follow a
    // real person. Signing in always starts from a clean session.
    signInWithEmail: (email, password) =>
      guarded(async () => {
        await endCurrentSession(auth);
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }),

    createAccountWithEmail: (email, password) =>
      guarded(async () => {
        await endCurrentSession(auth);
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(user);
      }),

    signInWithProvider: (id) =>
      guarded(async () => {
        await endCurrentSession(auth);
        try {
          await signInWithPopup(auth, providerFor(id));
        } catch (error) {
          // Some mobile browsers block popups; fall back to a full-page redirect.
          if (firebaseErrorCode(error) === 'auth/popup-blocked') {
            await signInWithRedirect(auth, providerFor(id));
            return;
          }
          throw error;
        }
      }),

    sendPasswordReset: (email) => guarded(() => sendPasswordResetEmail(auth, email.trim())),

    signOut: () => guarded(() => endCurrentSession(auth)),
  };
}
