// Google and Apple sign-in for the screens (mirrors the web's signInWithProvider and the Android
// AuthScreens): one attempt at a time, a closed sheet is silent, and every failure is a plain
// `errors_<code>` message that never says whether an account exists (AGENTS.md §2.7).
import Observation

public enum SignInOutcome: Sendable, Equatable {
    case signedIn(SessionUser)
    /// The person closed the provider's sheet; nothing to show.
    case cancelled
    case failed(AuthError)

    /// The catalog key the screen shows, or nil when there is nothing to say.
    public var messageKey: String? {
        if case .failed(let e) = self { return "errors_\(e.rawValue)" }
        return nil
    }
}

/// Runs one provider sign-in through the auth port and turns the result into what the screen shows.
public func signIn(with provider: SignInProvider, using auth: AuthPort) async -> SignInOutcome {
    do { return .signedIn(try await auth.signIn(with: provider)) } catch .cancelled { return .cancelled } catch { return .failed(error) }
}

/// The state behind the provider buttons: which provider is busy, and the last message key.
@MainActor @Observable
public final class ProviderSignIn {
    private let auth: AuthPort
    /// The provider whose sheet is open; every button is disabled meanwhile.
    public private(set) var busy: SignInProvider?
    /// `errors_<code>` from the last attempt, or nil.
    public private(set) var errorKey: String?

    public init(auth: AuthPort) { self.auth = auth }

    /// Starts a sign-in unless one is already running; a second tap is ignored.
    @discardableResult
    public func start(_ provider: SignInProvider) async -> SignInOutcome? {
        guard busy == nil else { return nil }
        busy = provider; errorKey = nil
        let outcome = await signIn(with: provider, using: auth)
        errorKey = outcome.messageKey
        busy = nil
        return outcome
    }
}
