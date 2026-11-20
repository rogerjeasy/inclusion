// Google and Apple sign-in through a fake auth port: a closed sheet is silent, failures become the
// plain `errors_<code>` copy, and a second tap while a sheet is open never starts another attempt.
import Foundation
import InclusionApplication
import Testing

/// Answers `signIn(with:)` from a script; everything else is unused here.
final class FakeProviderAuth: AuthPort, @unchecked Sendable {
    var result: Result<SessionUser, AuthError>
    private(set) var calls: [SignInProvider] = []
    /// While set, `signIn(with:)` waits for it, so a test can tap again mid-sign-in.
    var gate: AsyncStream<Void>?
    init(_ result: Result<SessionUser, AuthError>) { self.result = result }

    func signIn(with provider: SignInProvider) async throws(AuthError) -> SessionUser {
        calls.append(provider)
        if let gate { for await _ in gate { break } }
        return try result.get()
    }
    func current() -> SessionUser? { nil }
    func observe(_ listener: @escaping @Sendable (SessionUser?) -> Void) -> AnyObject { NSObject() }
    func startDemo() async throws(AuthError) -> SessionUser { throw .unknown }
    func endDemo() async {}
    func signInEmail(_ email: String, _ password: String) async throws(AuthError) -> SessionUser { throw .unknown }
    func createAccount(_ email: String, _ password: String) async throws(AuthError) -> SessionUser { throw .unknown }
    func sendPasswordReset(_ email: String) async {}
    func sendPhoneCode(_ e164: String) async throws(AuthError) -> String { throw .unknown }
    func confirmPhoneCode(_ verificationId: String, _ code: String) async throws(AuthError) -> SessionUser { throw .unknown }
    func signOut() async {}
    func setLanguage(_ code: String) {}
}

@Suite struct ProviderSignInTests {
    let person = SessionUser(uid: "u1", anonymous: false, email: "a@example.com")

    @Test func googleComesFirstAndAppleSitsNextToIt() {
        #expect(SignInProvider.allCases == [.google, .apple])
    }

    @Test func aSuccessfulSignInReturnsTheAccount() async {
        let auth = FakeProviderAuth(.success(person))
        #expect(await signIn(with: .apple, using: auth) == .signedIn(person))
        #expect(auth.calls == [.apple])
    }

    @Test func aClosedSheetIsSilent() async {
        let outcome = await signIn(with: .google, using: FakeProviderAuth(.failure(.cancelled)))
        #expect(outcome == .cancelled)
        #expect(outcome.messageKey == nil)
    }

    @Test func failuresBecomeThePlainAuthMessages() async {
        for e: AuthError in [.account_exists_with_other_provider, .provider_unavailable, .network, .unknown] {
            let outcome = await signIn(with: .google, using: FakeProviderAuth(.failure(e)))
            #expect(outcome == .failed(e))
            #expect(outcome.messageKey == "errors_\(e.rawValue)")
        }
    }

    @MainActor @Test func theControllerShowsTheErrorAndClearsItOnTheNextTry() async {
        let auth = FakeProviderAuth(.failure(.network))
        let flow = ProviderSignIn(auth: auth)
        await flow.start(.google)
        #expect(flow.errorKey == "errors_network")
        #expect(flow.busy == nil)
        auth.result = .failure(.cancelled)
        await flow.start(.apple)
        #expect(flow.errorKey == nil)
    }

    @MainActor @Test func aSecondTapWhileASheetIsOpenIsIgnored() async {
        let auth = FakeProviderAuth(.success(person))
        let (gate, open) = AsyncStream<Void>.makeStream()
        auth.gate = gate
        let flow = ProviderSignIn(auth: auth)
        let first = Task { await flow.start(.google) }
        while flow.busy == nil { await Task.yield() }
        #expect(flow.busy == .google)
        #expect(await flow.start(.apple) == nil)
        open.yield()
        #expect(await first.value == .signedIn(person))
        #expect(auth.calls == [.google])
        #expect(flow.busy == nil)
    }
}
