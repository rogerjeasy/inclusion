// The iOS SMART on FHIR portal adapter (REC-03, RBC-02), ported from Android's SmartPortalTest.kt
// and the results-portal test in ResultsInfraTest.kt: PKCE (RFC 7636 appendix B), discovery, the
// sign-in URL, redirect and state checks, token parsing, paged FHIR reads against a fake portal,
// the ledger before every request, one-use sign-ins with a TTL, and the refresh-token re-pull.
import Foundation
import InclusionApplication
import InclusionDomain
import Testing
@testable import InclusionInfra

private let ISS = "https://fhir.example-hospital.org/r4"
private let AUTH = "https://auth.example-hospital.org/authorize"
private let TOKEN = "https://auth.example-hospital.org/token"
private let CONFIG = #"{"authorization_endpoint":"\#(AUTH)","token_endpoint":"\#(TOKEN)","code_challenge_methods_supported":["S256"],"capabilities":["launch-standalone"]}"#

private func params(_ url: String) -> [String: String] {
    var out: [String: String] = [:]
    for item in URLComponents(string: url)?.queryItems ?? [] { out[item.name] = item.value ?? "" }
    return out
}

private func formParams(_ form: String) -> [String: String] { params("x://y?" + form) }

private func bundle(_ resources: String..., next: String? = nil) -> String {
    let link = next.map { #","link":[{"relation":"self","url":"\#(ISS)/x"},{"relation":"next","url":"\#($0)"}]"# } ?? ""
    return #"{"resourceType":"Bundle","type":"searchset","entry":["# + resources.map { #"{"resource":\#($0)}"# }.joined(separator: ",") + "]" + link + "}"
}

private func ok(_ body: String) -> SmartResponse { SmartResponse(status: 200, body: Data(body.utf8)) }
private func redirect(_ q: String) -> URL { URL(string: "\(PORTAL_REDIRECT)?\(q)")! }

actor PortalLedger: LedgerPort {
    var entries: [NewLedgerEntry] = []
    func bind(_ vault: VaultPort?) {}
    func append(_ e: NewLedgerEntry) { entries.append(e) }
    func list() -> [LedgerEntry] { entries.enumerated().map { LedgerEntry(id: "\($0.offset)", at: "t", $0.element) } }
}

/// A fake portal: answers by URL (exact, then without the query), records every request in order.
final class FakePortalServer: SmartTransport, @unchecked Sendable {
    var routes: [String: (SmartRequest) -> SmartResponse] = [:]
    var requests: [SmartRequest] = []
    var offline = false
    var onSend: ((SmartRequest) async -> Void)?

    func send(_ r: SmartRequest) async throws -> SmartResponse {
        if offline { throw PortalOffline() }
        await onSend?(r)
        requests.append(r)
        let key = String(r.url.split(separator: "?", maxSplits: 1).first ?? "")
        guard let route = routes[r.url] ?? routes[key] else { return SmartResponse(status: 404, body: Data()) }
        return route(r)
    }

    static func standard(tokenStatus: Int = 200) -> FakePortalServer {
        let s = FakePortalServer()
        s.routes["\(ISS)/.well-known/smart-configuration"] = { _ in ok(CONFIG) }
        s.routes[TOKEN] = { _ in tokenStatus == 200 ? ok(#"{"access_token":"secret-token","token_type":"bearer","patient":"p1"}"#) : SmartResponse(status: tokenStatus, body: Data()) }
        s.routes["\(ISS)/Patient/p1"] = { _ in ok(#"{"resourceType":"Patient","id":"p1","birthDate":"1970-01-01"}"#) }
        s.routes["\(ISS)/Condition"] = { _ in ok(bundle(#"{"resourceType":"Condition","id":"c1","code":{"text":"Breast cancer"}}"#)) }
        s.routes["\(ISS)/Observation"] = { _ in ok(bundle(#"{"resourceType":"Observation","id":"o1"}"#, next: "\(ISS)?_getpages=obs&page=2")) }
        s.routes["\(ISS)?_getpages=obs&page=2"] = { _ in ok(bundle(#"{"resourceType":"Observation","id":"o2"}"#)) }
        // MedicationStatement is not supported here; the others still count.
        s.routes["\(ISS)/MedicationStatement"] = { _ in SmartResponse(status: 400, body: Data()) }
        return s
    }
}

final class TestClock: @unchecked Sendable { var now = Date(timeIntervalSince1970: 0) }

private func expectError(_ e: PortalError, _ body: () async throws -> Void) async {
    do { try await body(); Issue.record("expected \(e)") } catch { #expect(error as? PortalError == e) }
}

private func expectError(_ e: PortalError, _ body: () throws(PortalError) -> Void) {
    do { try body(); Issue.record("expected \(e)") } catch { #expect(error == e) }
}

@Suite struct SmartPortalTests {
    // MARK: PKCE

    @Test func theVerifierIs43Base64urlCharactersAndDiffersEveryTime() {
        let a = Pkce.verifier(secureBytes), b = Pkce.verifier(secureBytes)
        #expect(a.count == 43 && a.allSatisfy { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" })
        #expect(a != b && Pkce.state(secureBytes) != Pkce.state(secureBytes))
    }

    @Test func theS256ChallengeMatchesRFC7636AppendixB() {
        #expect(Pkce.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    }

    @Test func statesCompareWholly() {
        #expect(sameState("abc", "abc") && !sameState("abd", "abc") && !sameState("ab", "abc") && !sameState(nil, "abc"))
    }

    // MARK: discovery and URLs

    @Test func discoveryNeedsHttpsEndpointsAndS256() throws {
        #expect(try parseSmartConfiguration(Data(CONFIG.utf8)) == SmartEndpoints(authorize: AUTH, token: TOKEN))
        for bad in [
            "not json",
            #"{"token_endpoint":"\#(TOKEN)","code_challenge_methods_supported":["S256"]}"#,
            #"{"authorization_endpoint":"http://auth.example/a","token_endpoint":"\#(TOKEN)","code_challenge_methods_supported":["S256"]}"#,
            #"{"authorization_endpoint":"\#(AUTH)","token_endpoint":"\#(TOKEN)","code_challenge_methods_supported":["plain"]}"#,
            #"{"authorization_endpoint":"\#(AUTH)","token_endpoint":"\#(TOKEN)"}"#,
        ] { expectError(.FAILED) { () throws(PortalError) in _ = try parseSmartConfiguration(Data(bad.utf8)) } }
    }

    @Test func theSignInURLIsAStandalonePKCELaunchWithReadOnlyScopes() {
        let url = authorizeURL(SmartEndpoints(authorize: AUTH, token: TOKEN), iss: ISS, state: "st", challenge: "ch")
        #expect(url.hasPrefix("\(AUTH)?"))
        #expect(params(url) == [
            "response_type": "code", "client_id": PORTAL_CLIENT_ID, "redirect_uri": PORTAL_REDIRECT,
            "scope": "launch/patient patient/*.read openid fhirUser", "state": "st", "aud": ISS,
            "code_challenge": "ch", "code_challenge_method": "S256",
        ])
        #expect(!url.contains("launch=") && !url.contains("+"), "standalone, and spaces are %20")
        #expect(authorizeURL(SmartEndpoints(authorize: "\(AUTH)?tenant=1", token: TOKEN), iss: ISS, state: "s", challenge: "c").hasPrefix("\(AUTH)?tenant=1&response_type=code"))
        #expect(params(authorizeURL(SmartEndpoints(authorize: AUTH, token: TOKEN), iss: ISS, state: "s", challenge: "c", scope: RESULTS_PORTAL_SCOPE))["scope"]?.hasSuffix(" offline_access") == true)
    }

    @Test func theTokenFormCarriesTheCodeAndVerifierNeverASecret() {
        let f = tokenForm(code: "c/1", verifier: "v")
        #expect(f == "grant_type=authorization_code&code=c%2F1&redirect_uri=app.inclusion%3A%2F%2Fportal%2Fcallback&client_id=\(PORTAL_CLIENT_ID)&code_verifier=v")
        #expect(!f.contains("secret"))
    }

    // MARK: the redirect

    @Test func aRedirectWithThisSignInsStateGivesItsCode() throws {
        #expect(try codeFromRedirect("\(PORTAL_REDIRECT)?code=abc&state=s1", expectedState: "s1") == "abc")
        #expect(try codeFromRedirect("\(PORTAL_REDIRECT)?state=s1&code=a%20b", expectedState: "s1") == "a b")
    }

    @Test func aWrongMissingOrForeignRedirectIsRefused() {
        for bad in [
            "\(PORTAL_REDIRECT)?code=abc&state=other", "\(PORTAL_REDIRECT)?code=abc", "\(PORTAL_REDIRECT)?state=s1",
            "https://evil.example/portal/callback?code=abc&state=s1", "app.inclusion://elsewhere/callback?code=abc&state=s1",
            "app.inclusion://x@portal/callback?code=abc&state=s1", "::not a uri::",
        ] { expectError(.FAILED) { () throws(PortalError) in _ = try codeFromRedirect(bad, expectedState: "s1") } }
    }

    @Test func aRefusalIsDeniedOnlyWithTheRightState() {
        expectError(.DENIED) { () throws(PortalError) in _ = try codeFromRedirect("\(PORTAL_REDIRECT)?error=access_denied&state=s1", expectedState: "s1") }
        expectError(.FAILED) { () throws(PortalError) in _ = try codeFromRedirect("\(PORTAL_REDIRECT)?error=access_denied&state=x", expectedState: "s1") }
        expectError(.FAILED) { () throws(PortalError) in _ = try codeFromRedirect("\(PORTAL_REDIRECT)?error=server_error&state=s1", expectedState: "s1") }
    }

    // MARK: responses

    @Test func theTokenResponseNeedsABearerTokenAndAPatient() throws {
        let g = try parseToken(Data(#"{"access_token":"tok","token_type":"Bearer","patient":"p-1","scope":"x","expires_in":3600}"#.utf8))
        #expect(g.accessToken == "tok" && g.patient == "p-1")
        #expect("\(g)" == "TokenGrant(redacted)", "the token never prints")
        for bad in [
            #"{"token_type":"Bearer","patient":"p"}"#, #"{"access_token":"t","token_type":"mac","patient":"p"}"#,
            #"{"access_token":"t","token_type":"Bearer"}"#, #"{"access_token":"t","token_type":"Bearer","patient":"../Observation"}"#, "[]",
        ] { expectError(.FAILED) { () throws(PortalError) in _ = try parseToken(Data(bad.utf8)) } }
    }

    @Test func searchPagesGiveResourcesWithoutOperationOutcomeAndTheNextLink() {
        let (res, next) = searchPage(Data(bundle(#"{"resourceType":"Condition","id":"c1"}"#, #"{"resourceType":"OperationOutcome"}"#, #"{"id":"no-type"}"#, next: "\(ISS)?page=2").utf8))
        #expect(res.map { $0["resourceType"]?.stringValue } == ["Condition"])
        #expect(next == "\(ISS)?page=2")
        for empty in [#"{"resourceType":"OperationOutcome"}"#, "garbage"] {
            let (r, n) = searchPage(Data(empty.utf8))
            #expect(r.isEmpty && n == nil)
        }
    }

    @Test func theTokenOnlyEverGoesBackToTheFhirServer() {
        #expect(onServer("\(ISS)?_getpages=1", iss: ISS) && onServer("\(ISS)/Condition?page=2", iss: ISS))
        for bad in ["https://evil.example/r4?x", "http://fhir.example-hospital.org/r4?x", "https://fhir.example-hospital.org/other?x",
                    "https://fhir.example-hospital.org:8443/r4?x", "https://user@fhir.example-hospital.org/r4?x"] {
            #expect(!onServer(bad, iss: ISS), "\(bad)")
        }
    }

    // MARK: the whole flow, with a fake portal

    private func signIn(_ p: SmartPortal) async throws -> (url: String, state: String) {
        let url = try await p.begin().absoluteString
        return (url, params(url)["state"] ?? "")
    }

    @Test func aSignInReadsTheRecordsWithEveryRequestInTheLedgerFirst() async throws {
        let ledger = PortalLedger(), fake = FakePortalServer.standard()
        // The ledger already holds each request when it is sent (plus the sign-in page after discovery).
        fake.onSend = { [fake] _ in
            let n = await ledger.entries.count
            #expect(n == fake.requests.count + 1 + (fake.requests.isEmpty ? 0 : 1))
        }
        let portal = SmartPortal(ledger: ledger, transport: fake, iss: ISS)
        let (url, state) = try await signIn(portal)
        #expect(await ledger.entries.count == 2, "discovery, then the sign-in page")

        let resources = try await portal.complete(redirect("code=the-code&state=\(state)"))
        #expect(resources.map { $0["resourceType"]?.stringValue } == ["Patient", "Condition", "Observation", "Observation"])

        // The token request proves the sign-in with the verifier behind the challenge.
        let tokenReq = try #require(fake.requests.first { $0.url == TOKEN })
        let form = formParams(tokenReq.form ?? "")
        #expect(form["code"] == "the-code")
        #expect(Pkce.challenge(form["code_verifier"] ?? "") == params(url)["code_challenge"])
        #expect(tokenReq.headers["Authorization"] == nil, "no token before there is one")

        // FHIR reads carry the bearer token, to the FHIR server only.
        let reads = fake.requests.filter { $0.url.hasPrefix(ISS) && !$0.url.contains(".well-known") }
        #expect(reads.allSatisfy { $0.headers["Authorization"] == "Bearer secret-token" && onServer($0.url, iss: ISS) })
        #expect(reads.first?.url == "\(ISS)/Patient/p1")
        #expect(reads.count == 1 + PORTAL_TYPES.count + 1, "the patient, each type, and one next page")
        #expect(fake.requests.first { $0.url.hasPrefix("\(ISS)/Condition") }?.url.hasSuffix("?patient=p1&_count=100") == true)

        let entries = await ledger.entries
        #expect(entries.count == fake.requests.count + 1, "every request, plus the sign-in page")
        #expect(entries.allSatisfy { $0.purpose == .RECORDS_PORTAL && !$0.carriesPatientData })
        #expect(entries.first?.dataClass == .PUBLIC && entries.dropFirst().allSatisfy { $0.dataClass == .NONE })
        #expect(entries[1].host == "auth.example-hospital.org")
        #expect(!entries.contains { "\($0)".contains("secret-token") })

        // One use: the same redirect again finds nothing to finish.
        await expectError(.EXPIRED) { _ = try await portal.complete(redirect("code=the-code&state=\(state)")) }
    }

    @Test func aNextLinkOffTheServerIsNotFollowedAndPagingStopsAtTheLimit() async throws {
        let fake = FakePortalServer.standard()
        fake.routes["\(ISS)/Condition"] = { _ in ok(bundle(#"{"resourceType":"Condition","id":"c1"}"#, next: "https://evil.example/steal")) }
        var n = 0
        fake.routes["\(ISS)/Observation"] = { _ in n += 1; return ok(bundle(#"{"resourceType":"Observation","id":"o\#(n)"}"#, next: "\(ISS)/Observation?page=\(n)")) }
        let portal = SmartPortal(ledger: PortalLedger(), transport: fake, iss: ISS)
        let (_, state) = try await signIn(portal)
        let resources = try await portal.complete(redirect("code=c&state=\(state)"))
        #expect(!fake.requests.contains { $0.url.contains("evil") })
        #expect(fake.requests.filter { $0.url.hasPrefix("\(ISS)/Observation") }.count == PORTAL_PAGE_LIMIT)
        #expect(resources.count == 1 + 1 + PORTAL_PAGE_LIMIT)
    }

    @Test func aForgedRedirectNeverReachesTheTokenEndpointAndLeavesTheSignInPending() async throws {
        let fake = FakePortalServer.standard()
        let portal = SmartPortal(ledger: PortalLedger(), transport: fake, iss: ISS)
        let (_, state) = try await signIn(portal)
        #expect(!portal.isOwnRedirect(redirect("code=c&state=forged")))
        #expect(!portal.isOwnRedirect(URL(string: "https://evil.example/cb?code=c&state=\(state)")!))
        #expect(portal.isOwnRedirect(redirect("code=the-code&state=\(state)")))
        await expectError(.FAILED) { _ = try await portal.complete(redirect("code=c&state=forged")) }
        #expect(!fake.requests.contains { $0.url == TOKEN })
        #expect(try await !portal.complete(redirect("code=the-code&state=\(state)")).isEmpty)
        #expect(!portal.isOwnRedirect(redirect("code=the-code&state=\(state)")), "one use")
    }

    @Test func noSignInACancelledOneOrAnOldOneHasExpired() async throws {
        let fake = FakePortalServer.standard(), clock = TestClock()
        let portal = SmartPortal(ledger: PortalLedger(), transport: fake, iss: ISS, now: { clock.now })
        await expectError(.EXPIRED) { _ = try await portal.complete(redirect("code=c&state=s")) }
        let (_, s1) = try await signIn(portal)
        portal.cancel()
        await expectError(.EXPIRED) { _ = try await portal.complete(redirect("code=c&state=\(s1)")) }
        let (_, s2) = try await signIn(portal)
        clock.now = clock.now.addingTimeInterval(PORTAL_SIGN_IN_TTL + 1)
        await expectError(.EXPIRED) { _ = try await portal.complete(redirect("code=c&state=\(s2)")) }
        #expect(!fake.requests.contains { $0.url == TOKEN })
    }

    @Test func offlineAFailedDiscoveryOrARefusedCodeHavePlainErrors() async throws {
        let down = FakePortalServer(); down.offline = true
        await expectError(.OFFLINE) { _ = try await SmartPortal(ledger: PortalLedger(), transport: down, iss: ISS).begin() }
        let broken = FakePortalServer(); broken.routes["\(ISS)/.well-known/smart-configuration"] = { _ in SmartResponse(status: 500, body: Data()) }
        await expectError(.FAILED) { _ = try await SmartPortal(ledger: PortalLedger(), transport: broken, iss: ISS).begin() }
        let refused = SmartPortal(ledger: PortalLedger(), transport: FakePortalServer.standard(tokenStatus: 400), iss: ISS)
        let (_, state) = try await signIn(refused)
        await expectError(.FAILED) { _ = try await refused.complete(redirect("code=c&state=\(state)")) }
    }

    @Test func aDeniedSignInIsDeniedAndReadsNothing() async throws {
        let fake = FakePortalServer.standard()
        let portal = SmartPortal(ledger: PortalLedger(), transport: fake, iss: ISS)
        let (_, state) = try await signIn(portal)
        await expectError(.DENIED) { _ = try await portal.complete(redirect("error=access_denied&state=\(state)")) }
        #expect(fake.requests.count == 1, "only the discovery")
    }

    @Test func theDefaultTargetIsThePublicSandboxWithSyntheticPatients() {
        let portal = SmartPortal(ledger: PortalLedger(), transport: FakePortalServer())
        #expect(portal.synthetic && portal.name == "SMART Health IT")
        #expect(SANDBOX_ISS == "https://launch.smarthealthit.org/v/r4/fhir" && PORTAL_REDIRECT == "app.inclusion://portal/callback")
    }

    // MARK: the response cap

    /// A chunked body with no Content-Length, `n` bytes long.
    private func chunked(_ n: Int) -> AsyncStream<UInt8> {
        AsyncStream { c in
            for _ in 0..<n { c.yield(UInt8(ascii: "x")) }
            c.finish()
        }
    }

    @Test func aStreamedBodyPastTheCapIsRefusedWithoutALength() async throws {
        #expect(try await readCapped(chunked(64), cap: 64).count == 64)
        await expectError(.FAILED) { _ = try await readCapped(chunked(65), cap: 64) }
        // An endless stream stops one byte past the cap.
        let endless = AsyncStream<UInt8> { c in Task { while !Task.isCancelled { c.yield(0); await Task.yield() } } }
        await expectError(.FAILED) { _ = try await readCapped(endless, cap: 1_000) }
    }

    // MARK: the results re-pull

    @Test func theResultsPortalAsksForOfflineAccessKeepsTheRefreshTokenAndRePullsWithIt() async throws {
        let ledger = PortalLedger(), fake = FakePortalServer()
        var refreshed = 0
        fake.routes["\(ISS)/.well-known/smart-configuration"] = { _ in ok(CONFIG) }
        fake.routes[TOKEN] = { r in
            if r.form?.contains("grant_type=refresh_token") == true {
                refreshed += 1
                return ok(#"{"access_token":"fresh","token_type":"bearer","refresh_token":"r2"}"#)
            }
            return ok(#"{"access_token":"secret","token_type":"bearer","patient":"p1","refresh_token":"r1"}"#)
        }
        fake.routes["\(ISS)/Observation"] = { _ in ok(bundle(#"{"resourceType":"Observation","id":"o1"}"#)) }
        let portal = ResultsPortal(ledger: ledger, transport: fake, iss: ISS)
        let q = params(try await portal.begin().absoluteString)
        #expect(q["scope"]?.contains("offline_access") == true)
        let first = try await portal.complete(redirect("code=c&state=\(q["state"] ?? "")"))
        #expect(first.resources.map { $0["id"]?.stringValue } == ["o1"])
        #expect(first.session["refresh"]?.stringValue == "r1")
        #expect(!RecordsJSONText.text(first.session).contains("secret"), "the access token is never kept")
        let again = try #require(try await portal.pull(first.session))
        #expect(refreshed == 1 && again.session["refresh"]?.stringValue == "r2")
        #expect(fake.requests.last { $0.url.hasPrefix("\(ISS)/Observation") }?.headers["Authorization"] == "Bearer fresh")
        #expect(await ledger.entries.allSatisfy { $0.purpose == .RECORDS_PORTAL && !$0.carriesPatientData })
        // No refresh token, or another server: sign in again.
        #expect(try await portal.pull(resultsSession(iss: ISS, token: TOKEN, patient: "p1", refresh: "")) == nil)
        #expect(try await portal.pull(resultsSession(iss: "https://elsewhere.example/r4", token: TOKEN, patient: "p1", refresh: "r2")) == nil)
    }
}
