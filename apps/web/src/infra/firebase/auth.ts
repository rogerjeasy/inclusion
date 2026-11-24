// Firebase Authentication adapter: implements the application's AuthPort.
import type { FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  isSignInWithEmailLink,
  OAuthProvider,
  onAuthStateChanged,
  PhoneAuthProvider,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  sendSignInLinkToEmail,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type AuthProvider,
} from 'firebase/auth';
import {
  AuthError,
  type AuthPort,
  type PhoneVerification,
  type SignInProvider,
} from '../../application';
import { firebaseErrorCode, toAuthErrorCode, toSession } from './authMapping';
import { asEphemeralUser } from './ephemeralUser';

/** Runs Firestore work as a throwaway signed-in user of its own Firebase app. */
export interface ViewerSession {
  run<T>(work: (app: FirebaseApp) => Promise<T>): Promise<T>;
}

/**
 * The clinician viewer's identity (/b/:id has no account). The security rules accept writes only
 * from a signed-in user, so each reply signs in a new anonymous user of the viewer's own app
 * (memory only, never persisted), writes, and deletes that user. The patient app's session in the
 * same browser is never touched. The app is created on first use, so opening a brief costs nothing.
 */
export function createViewerSession(viewerApp: () => FirebaseApp): ViewerSession {
  let handle: { app: FirebaseApp; auth: Auth } | undefined;
  return {
    run(work) {
      if (!handle) {
        const app = viewerApp();
        handle = { app, auth: initializeAuth(app, { persistence: inMemoryPersistence }) };
      }
      const { app, auth } = handle;
      return asEphemeralUser(
        {
          signIn: async () => (await signInAnonymously(auth)).user,
          signOut: () => signOut(auth),
        },
        () => work(app),
      );
    },
  };
}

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

// Firebase's recommended pattern: remember the address on this device, so the person doesn't have
// to type it again when they open the link here. It's an email address, not health data.
const EMAIL_FOR_LINK_KEY = 'inclusion.emailForSignInLink';

const emailStore = {
  get(): string | null {
    try {
      return window.localStorage.getItem(EMAIL_FOR_LINK_KEY);
    } catch {
      return null;
    }
  },
  set(email: string): void {
    try {
      window.localStorage.setItem(EMAIL_FOR_LINK_KEY, email);
    } catch {
      // Storage blocked (private window): the person types the email again when they return.
    }
  },
  clear(): void {
    try {
      window.localStorage.removeItem(EMAIL_FOR_LINK_KEY);
    } catch {
      // Nothing to clear.
    }
  },
};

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
  auth.useDeviceLanguage(); // replaced by setLanguage() once preferences load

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

    setLanguage: (language) => {
      auth.languageCode = language;
    },

    sendPasswordReset: (email) => guarded(() => sendPasswordResetEmail(auth, email.trim())),

    sendPhoneCode: (phoneNumber, recaptchaContainerId) =>
      guarded(async (): Promise<PhoneVerification> => {
        const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, { size: 'invisible' });
        try {
          const { verificationId } = await signInWithPhoneNumber(auth, phoneNumber, verifier);
          return {
            // Ends the current session (a demo is deleted, never linked), then signs in. Firebase
            // checks the code only at sign-in, so a wrong code also ends a demo; someone signing
            // in from a demo is leaving it anyway.
            confirm: (code) =>
              guarded(async () => {
                const credential = PhoneAuthProvider.credential(verificationId, code.trim());
                await endCurrentSession(auth);
                await signInWithCredential(auth, credential);
              }),
          };
        } finally {
          verifier.clear();
        }
      }),

    sendEmailLink: (email, continueUrl) =>
      guarded(async () => {
        await sendSignInLinkToEmail(auth, email.trim(), {
          url: continueUrl,
          handleCodeInApp: true,
        });
        emailStore.set(email.trim());
      }),

    isEmailLink: (url) => isSignInWithEmailLink(auth, url),

    rememberedEmailForLink: () => emailStore.get(),

    completeEmailLink: (email, url) =>
      guarded(async () => {
        await endCurrentSession(auth);
        await signInWithEmailLink(auth, email.trim(), url);
        emailStore.clear();
      }),

    signOut: () => guarded(() => endCurrentSession(auth)),
  };
}
