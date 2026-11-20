// Google and Apple sheets for the auth adapter (Auth.swift turns what they return into a Firebase
// credential). Sign in with Apple uses AuthenticationServices with a one-time nonce: Apple sees only
// its SHA-256, Firebase checks the raw value against the ID token. Google uses GoogleSignIn with the
// OAuth client from GoogleService-Info.plist. Neither carries health data.
import AuthenticationServices
import CryptoKit
import Foundation
import GoogleSignIn
import InclusionApplication
import Security
#if canImport(UIKit)
import UIKit
#endif

// MARK: Nonce

/// The characters a nonce is drawn from (letters, digits and `-._`: URL-safe).
let nonceCharset = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-._")

/// A random nonce from the system CSPRNG; rejection sampling keeps every character equally likely.
func randomNonce(length: Int = 32) -> String {
    precondition(length > 0)
    var out = ""
    out.reserveCapacity(length)
    let limit = 256 - 256 % nonceCharset.count
    while out.count < length {
        var bytes = [UInt8](repeating: 0, count: 16)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { continue }
        for b in bytes where out.count < length && Int(b) < limit { out.append(nonceCharset[Int(b) % nonceCharset.count]) }
    }
    return out
}

/// Lower-case hex SHA-256, the form Apple expects in `ASAuthorizationAppleIDRequest.nonce`.
func sha256Hex(_ s: String) -> String { SHA256.hash(data: Data(s.utf8)).map { String(format: "%02x", $0) }.joined() }

// MARK: Error mapping

/// A closed Apple sheet is a cancellation; anything else from Apple is a plain failure.
func appleError(_ e: Error) -> AuthError {
    guard let a = e as? ASAuthorizationError else { return providerError(e) }
    return a.code == .canceled ? .cancelled : .unknown
}

/// A closed Google sheet is a cancellation; a dropped connection is a network error.
func googleError(_ e: Error) -> AuthError {
    let ns = e as NSError
    if ns.domain == kGIDSignInErrorDomain {
        switch GIDSignInError.Code(rawValue: ns.code) {
        case .canceled: return .cancelled
        case .EMM: return .provider_unavailable
        default: return .unknown
        }
    }
    return providerError(e)
}

/// Errors that come from below either SDK (the connection, the system); never the raw text.
private func providerError(_ e: Error) -> AuthError {
    (e as NSError).domain == NSURLErrorDomain ? .network : .unknown
}

// MARK: Google configuration

/// GoogleSignIn throws an Objective-C exception (a crash) when the reversed client ID isn't a URL
/// scheme of the app, so the adapter checks first and reports the provider as unavailable.
func googleURLSchemeRegistered(clientID: String, urlTypes: [[String: Any]]) -> Bool {
    let reversed = clientID.split(separator: ".").reversed().joined(separator: ".")
    return urlTypes.contains { (($0["CFBundleURLSchemes"] as? [String]) ?? []).contains { $0.caseInsensitiveCompare(reversed) == .orderedSame } }
}

/// The Google sign-in redirect back into the app. The scene's `onOpenURL` passes every URL here.
@MainActor public func handleSignInURL(_ url: URL) -> Bool { GIDSignIn.sharedInstance.handle(url) }

// MARK: Sheets

/// What the Apple sheet returns: the identity token, the raw nonce it was issued for, and the
/// name Apple shares on the first sign-in only.
struct AppleIDToken: Sendable {
    let idToken: String
    let rawNonce: String
    let fullName: PersonNameComponents?
}

struct GoogleIDToken: Sendable {
    let idToken: String
    let accessToken: String
}

#if os(iOS)
@MainActor func presentingWindow() -> UIWindow? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let active = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
    return active?.keyWindow ?? active?.windows.first
}

@MainActor func topViewController() -> UIViewController? {
    var top = presentingWindow()?.rootViewController
    while let next = top?.presentedViewController { top = next }
    return top
}

/// One Sign in with Apple request, with a fresh nonce each time.
@MainActor final class AppleSheet: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private var continuation: CheckedContinuation<ASAuthorization, Error>?
    private var controller: ASAuthorizationController?

    func run() async throws(AuthError) -> AppleIDToken {
        let nonce = randomNonce()
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.fullName, .email]
        request.nonce = sha256Hex(nonce)
        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.delegate = self
        controller.presentationContextProvider = self
        self.controller = controller
        defer { self.controller = nil }
        let authorization: ASAuthorization
        do {
            authorization = try await withCheckedThrowingContinuation { c in
                continuation = c
                controller.performRequests()
            }
        } catch { throw appleError(error) }
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken, let token = String(data: data, encoding: .utf8) else { throw .unknown }
        return AppleIDToken(idToken: token, rawNonce: nonce, fullName: credential.fullName)
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        continuation?.resume(returning: authorization); continuation = nil
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        continuation?.resume(throwing: error); continuation = nil
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { presentingWindow() ?? ASPresentationAnchor() }
}

/// The Google account sheet. The client ID comes from GoogleService-Info.plist (`CLIENT_ID`).
@MainActor func googleSheet(clientID: String?) async throws(AuthError) -> GoogleIDToken {
    let urlTypes = Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]] ?? []
    guard let clientID, googleURLSchemeRegistered(clientID: clientID, urlTypes: urlTypes) else { throw .provider_unavailable }
    guard let presenter = topViewController() else { throw .unknown }
    GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientID)
    let result: GIDSignInResult
    do { result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter) } catch { throw googleError(error) }
    guard let idToken = result.user.idToken?.tokenString else { throw .unknown }
    return GoogleIDToken(idToken: idToken, accessToken: result.user.accessToken.tokenString)
}
#endif

/// Forgets the Google account on this device, so the next sign-in offers the account chooser again.
@MainActor func forgetGoogleAccount() { GIDSignIn.sharedInstance.signOut() }
