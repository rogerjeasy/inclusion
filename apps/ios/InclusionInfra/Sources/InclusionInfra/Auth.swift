// The auth adapter (AGENTS.md §2.8): the only code that talks to Firebase Auth. Identity is its own
// network path, next to the egress module; it carries no health data.
import FirebaseAuth
import FirebaseCore
import Foundation
import InclusionApplication

func authError(_ e: Error) -> AuthError {
    let ns = e as NSError
    switch AuthErrorCode(rawValue: ns.code) {
    case .wrongPassword, .userNotFound, .invalidCredential: return .invalid_credentials
    case .invalidEmail: return .invalid_email
    case .weakPassword: return .weak_password
    case .emailAlreadyInUse: return .email_in_use
    case .accountExistsWithDifferentCredential: return .account_exists_with_other_provider
    case .invalidPhoneNumber: return .invalid_phone
    case .invalidVerificationCode: return .invalid_code
    case .sessionExpired: return .code_expired
    case .tooManyRequests: return .too_many_requests
    case .networkError: return .network
    case .webContextCancelled: return .cancelled
    case .operationNotAllowed: return .provider_unavailable
    default: return .unknown
    }
}

public final class FirebaseAuthAdapter: AuthPort, @unchecked Sendable {
    public init() {}
    private var auth: Auth { Auth.auth() }
    private func user(_ u: User) -> SessionUser { SessionUser(uid: u.uid, anonymous: u.isAnonymous, email: u.email) }

    public func current() -> SessionUser? { auth.currentUser.map(user) }

    public func observe(_ listener: @escaping @Sendable (SessionUser?) -> Void) -> AnyObject {
        auth.addStateDidChangeListener { [weak self] _, u in listener(u.flatMap { self?.user($0) }) } as AnyObject
    }

    /// Ends any session first: a demo's anonymous user is deleted, never linked into an account.
    private func clean() async {
        if let u = auth.currentUser, u.isAnonymous { try? await u.delete() }
        try? auth.signOut()
        await forgetGoogleAccount()
    }

    private func run(_ f: () async throws -> AuthDataResult) async throws(AuthError) -> SessionUser {
        do { return user(try await f().user) } catch { throw authError(error) }
    }

    public func startDemo() async throws(AuthError) -> SessionUser { await clean(); return try await run { try await auth.signInAnonymously() } }
    public func endDemo() async { await clean() }
    public func signInEmail(_ email: String, _ password: String) async throws(AuthError) -> SessionUser {
        await clean(); return try await run { try await auth.signIn(withEmail: email.trimmingCharacters(in: .whitespaces), password: password) }
    }
    public func createAccount(_ email: String, _ password: String) async throws(AuthError) -> SessionUser {
        await clean(); return try await run { try await auth.createUser(withEmail: email.trimmingCharacters(in: .whitespaces), password: password) }
    }
    /// The same message whether or not an account exists.
    public func sendPasswordReset(_ email: String) async { try? await auth.sendPasswordReset(withEmail: email.trimmingCharacters(in: .whitespaces)) }
    public func sendPhoneCode(_ e164: String) async throws(AuthError) -> String {
        #if os(iOS)
        do { return try await PhoneAuthProvider.provider().verifyPhoneNumber(e164, uiDelegate: nil) } catch { throw authError(error) }
        #else
        throw .provider_unavailable
        #endif
    }
    public func confirmPhoneCode(_ id: String, _ code: String) async throws(AuthError) -> SessionUser {
        #if os(iOS)
        await clean()
        let credential = PhoneAuthProvider.provider().credential(withVerificationID: id, verificationCode: code)
        return try await run { try await auth.signIn(with: credential) }
        #else
        throw .provider_unavailable
        #endif
    }
    /// The provider's sheet comes first, so closing it leaves the current session as it was. Then
    /// the session ends (a demo is deleted, never linked) and the credential signs in fresh.
    public func signIn(with provider: SignInProvider) async throws(AuthError) -> SessionUser {
        #if os(iOS)
        let credential: AuthCredential
        switch provider {
        case .google:
            let g = try await googleSheet(clientID: FirebaseApp.app()?.options.clientID)
            credential = GoogleAuthProvider.credential(withIDToken: g.idToken, accessToken: g.accessToken)
        case .apple:
            let a = try await AppleSheet().run()
            credential = OAuthProvider.appleCredential(withIDToken: a.idToken, rawNonce: a.rawNonce, fullName: a.fullName)
        }
        await clean()
        return try await run { try await auth.signIn(with: credential) }
        #else
        throw .provider_unavailable
        #endif
    }
    public func signOut() async { await clean() }
    public func setLanguage(_ code: String) { auth.languageCode = code }
}

