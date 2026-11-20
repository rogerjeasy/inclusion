// Sign in with Apple's nonce, the Google URL-scheme guard, and how provider errors become the plain
// auth codes (a closed sheet is a cancellation, never an error message).
import AuthenticationServices
import FirebaseAuth
import Foundation
import GoogleSignIn
import InclusionApplication
import Testing
@testable import InclusionInfra

@Suite struct NonceTests {
    @Test func aNonceHasTheAskedLengthAndOnlyUrlSafeCharacters() {
        for n in [1, 32, 64] {
            let nonce = randomNonce(length: n)
            #expect(nonce.count == n)
            #expect(nonce.allSatisfy { nonceCharset.contains($0) })
        }
    }

    @Test func everyNonceIsNew() {
        let nonces = Set((0..<200).map { _ in randomNonce() })
        #expect(nonces.count == 200)
    }

    @Test func theCharsetIsUsedEvenly() {
        // 64 000 draws over 65 characters: each should appear about 985 times; a modulo bias would
        // push the first characters well above the rest.
        var counts: [Character: Int] = [:]
        for c in randomNonce(length: 64_000) { counts[c, default: 0] += 1 }
        #expect(counts.count == nonceCharset.count)
        #expect(counts.values.allSatisfy { (700...1300).contains($0) })
    }

    @Test func theHashIsLowerCaseHexSha256() {
        // FIPS 180-2 test vector.
        #expect(sha256Hex("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        #expect(sha256Hex("").count == 64)
    }
}

@Suite struct ProviderErrorTests {
    @Test func aClosedAppleSheetIsACancellation() {
        #expect(appleError(ASAuthorizationError(.canceled)) == .cancelled)
        #expect(appleError(ASAuthorizationError(.failed)) == .unknown)
        #expect(appleError(ASAuthorizationError(.invalidResponse)) == .unknown)
    }

    @Test func aClosedGoogleSheetIsACancellation() {
        #expect(googleError(NSError(domain: kGIDSignInErrorDomain, code: GIDSignInError.Code.canceled.rawValue)) == .cancelled)
        #expect(googleError(NSError(domain: kGIDSignInErrorDomain, code: GIDSignInError.Code.keychain.rawValue)) == .unknown)
        #expect(googleError(NSError(domain: kGIDSignInErrorDomain, code: GIDSignInError.Code.EMM.rawValue)) == .provider_unavailable)
    }

    @Test func aDroppedConnectionIsANetworkError() {
        let offline = NSError(domain: NSURLErrorDomain, code: NSURLErrorNotConnectedToInternet)
        #expect(googleError(offline) == .network)
        #expect(appleError(offline) == .network)
    }

    @Test func firebaseProviderErrorsKeepTheirPlainCodes() {
        func fb(_ c: AuthErrorCode) -> NSError { NSError(domain: AuthErrorDomain, code: c.rawValue) }
        // The same message whether or not an account exists (AGENTS.md §2.7).
        #expect(authError(fb(.accountExistsWithDifferentCredential)) == .account_exists_with_other_provider)
        #expect(authError(fb(.invalidCredential)) == .invalid_credentials)
        #expect(authError(fb(.operationNotAllowed)) == .provider_unavailable)
        #expect(authError(fb(.webContextCancelled)) == .cancelled)
    }
}

@Suite struct GoogleConfigurationTests {
    let clientID = "123-abc.apps.googleusercontent.com"

    @Test func theReversedClientIdMustBeAUrlScheme() {
        let types: [[String: Any]] = [["CFBundleURLSchemes": ["com.googleusercontent.apps.123-abc"]]]
        #expect(googleURLSchemeRegistered(clientID: clientID, urlTypes: types))
    }

    @Test func aMissingSchemeIsCaughtBeforeGoogleSignInCrashes() {
        #expect(!googleURLSchemeRegistered(clientID: clientID, urlTypes: []))
        #expect(!googleURLSchemeRegistered(clientID: clientID, urlTypes: [["CFBundleURLSchemes": ["com.googleusercontent.apps.other"]]]))
        #expect(!googleURLSchemeRegistered(clientID: clientID, urlTypes: [["CFBundleURLName": "x"]]))
    }
}
