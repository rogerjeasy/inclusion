// The auth adapter: the only code that talks to Firebase Auth (AGENTS.md §2.8). Every demo is its
// own anonymous user; ending it deletes the user. Signing in always starts from a clean session, so
// a demo is never upgraded into an account. Error messages never reveal whether an email exists.
package app.inclusion.infra

import android.app.Activity
import android.content.Context
import app.inclusion.application.AuthError
import app.inclusion.application.AuthException
import app.inclusion.application.AuthPort
import app.inclusion.application.SessionUser
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.FirebaseTooManyRequestsException
import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.FirebaseAuthInvalidCredentialsException
import com.google.firebase.auth.FirebaseAuthInvalidUserException
import com.google.firebase.auth.FirebaseAuthUserCollisionException
import com.google.firebase.auth.FirebaseAuthWeakPasswordException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.OAuthProvider
import com.google.firebase.auth.PhoneAuthCredential
import com.google.firebase.auth.PhoneAuthOptions
import com.google.firebase.auth.PhoneAuthProvider
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.tasks.await
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

internal fun toUser(u: FirebaseUser) = SessionUser(u.uid, u.isAnonymous, u.email, u.phoneNumber, u.displayName)

/** Maps Firebase errors to codes; wrong password and unknown user read the same. */
internal fun authError(e: Throwable): AuthError = when (e) {
    is FirebaseAuthWeakPasswordException -> AuthError.WEAK_PASSWORD
    is FirebaseAuthUserCollisionException -> if (e.errorCode == "ERROR_EMAIL_ALREADY_IN_USE") AuthError.EMAIL_IN_USE else AuthError.OTHER_PROVIDER
    is FirebaseAuthInvalidUserException -> AuthError.INVALID_CREDENTIALS
    is FirebaseAuthInvalidCredentialsException -> when (e.errorCode) {
        "ERROR_INVALID_EMAIL" -> AuthError.INVALID_EMAIL
        "ERROR_INVALID_PHONE_NUMBER" -> AuthError.INVALID_PHONE
        "ERROR_INVALID_VERIFICATION_CODE" -> AuthError.INVALID_CODE
        "ERROR_SESSION_EXPIRED" -> AuthError.CODE_EXPIRED
        else -> AuthError.INVALID_CREDENTIALS
    }
    is FirebaseTooManyRequestsException -> AuthError.TOO_MANY_REQUESTS
    is FirebaseNetworkException -> AuthError.NETWORK
    is GetCredentialCancellationException -> AuthError.POPUP_CLOSED
    is FirebaseAuthException -> if (e.errorCode == "ERROR_OPERATION_NOT_ALLOWED") AuthError.PROVIDER_UNAVAILABLE else AuthError.UNKNOWN
    else -> AuthError.UNKNOWN
}

class FirebaseAuthAdapter(private val context: Context, private val webClientId: String?) : AuthPort {
    private val auth = FirebaseAuth.getInstance()

    override val current: SessionUser? get() = auth.currentUser?.let(::toUser)

    override fun observe(listener: (SessionUser?) -> Unit): () -> Unit {
        val l = FirebaseAuth.AuthStateListener { listener(it.currentUser?.let(::toUser)) }
        auth.addAuthStateListener(l)
        return { auth.removeAuthStateListener(l) }
    }

    private suspend fun <T> guard(block: suspend () -> T): T = try {
        block()
    } catch (e: AuthException) {
        throw e
    } catch (e: Exception) {
        throw AuthException(authError(e))
    }

    /** Ends any session first: a demo's anonymous user is deleted, never linked. */
    private suspend fun clean() {
        val u = auth.currentUser ?: return
        if (u.isAnonymous) runCatching { u.delete().await() }
        auth.signOut()
    }

    override suspend fun startDemo(): SessionUser = guard {
        clean()
        toUser(auth.signInAnonymously().await().user ?: throw AuthException(AuthError.UNKNOWN))
    }

    override suspend fun endDemo() { clean() }

    private suspend fun signInWith(credential: AuthCredential): SessionUser = guard {
        clean()
        toUser(auth.signInWithCredential(credential).await().user ?: throw AuthException(AuthError.UNKNOWN))
    }

    override suspend fun signInEmail(email: String, password: String) = guard {
        clean()
        toUser(auth.signInWithEmailAndPassword(email.trim(), password).await().user ?: throw AuthException(AuthError.UNKNOWN))
    }

    override suspend fun createAccount(email: String, password: String) = guard {
        clean()
        toUser(auth.createUserWithEmailAndPassword(email.trim(), password).await().user ?: throw AuthException(AuthError.UNKNOWN))
    }

    override suspend fun sendPasswordReset(email: String) {
        // The same message whether or not an account exists.
        runCatching { auth.sendPasswordResetEmail(email.trim()).await() }
    }

    override suspend fun signInGoogle(activity: Any): SessionUser = guard {
        val clientId = webClientId ?: throw AuthException(AuthError.PROVIDER_UNAVAILABLE)
        val request = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(clientId).build()).build()
        val result = CredentialManager.create(activity as Context).getCredential(activity, request)
        val c = result.credential
        if (c !is CustomCredential || c.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) throw AuthException(AuthError.UNKNOWN)
        signInWith(GoogleAuthProvider.getCredential(GoogleIdTokenCredential.createFrom(c.data).idToken, null))
    }

    override suspend fun signInApple(activity: Any): SessionUser = guard {
        clean()
        val provider = OAuthProvider.newBuilder("apple.com").setScopes(listOf("email", "name")).build()
        toUser(auth.startActivityForSignInWithProvider(activity as Activity, provider).await().user ?: throw AuthException(AuthError.UNKNOWN))
    }

    override suspend fun sendPhoneCode(activity: Any, e164: String): String = guard {
        suspendCancellableCoroutine { cont ->
            val options = PhoneAuthOptions.newBuilder(auth)
                .setPhoneNumber(e164)
                .setTimeout(60L, TimeUnit.SECONDS)
                .setActivity(activity as Activity)
                .setCallbacks(object : PhoneAuthProvider.OnVerificationStateChangedCallbacks() {
                    override fun onVerificationCompleted(credential: PhoneAuthCredential) {
                        // Instant verification: the code is still asked for, to keep one flow.
                    }
                    override fun onVerificationFailed(e: com.google.firebase.FirebaseException) {
                        if (cont.isActive) cont.resumeWithException(AuthException(authError(e)))
                    }
                    override fun onCodeSent(verificationId: String, token: PhoneAuthProvider.ForceResendingToken) {
                        if (cont.isActive) cont.resume(verificationId)
                    }
                })
                .build()
            PhoneAuthProvider.verifyPhoneNumber(options)
        }
    }

    override suspend fun confirmPhoneCode(verificationId: String, code: String) =
        signInWith(PhoneAuthProvider.getCredential(verificationId, code))

    override suspend fun signOut() { clean() }

    override fun setLanguage(language: String) { auth.setLanguageCode(language) }
}
