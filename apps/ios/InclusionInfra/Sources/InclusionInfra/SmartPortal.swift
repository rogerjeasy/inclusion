// Patient-portal connect (REC-03) and the results re-pull (RBC-02): a SMART on FHIR standalone
// patient launch with PKCE (S256), the iOS twin of apps/android/infra/.../egress/SmartPortal.kt and
// ResultsPortal.kt and of apps/web/src/infra/portal/smart.ts. The patient signs in on the portal's
// own page (ASWebAuthenticationSession, in the app target); the records then come straight from the
// provider to this device, read with the patient's own access token. The access token and the PKCE
// verifier live in memory only, for one sign-in, and are never stored or logged. Every request is
// written to the privacy ledger before it is sent, and sent by the egress module (Egress.swift,
// `PortalHTTP`). What comes back is the patient's own data: it goes to the on-device mapper only.
import CryptoKit
import Foundation
import InclusionApplication
import InclusionDomain

/// The public SMART Health IT sandbox (synthetic patients only), as on the web and Android.
public let SANDBOX_ISS = "https://launch.smarthealthit.org/v/r4/fhir"
public let SANDBOX_NAME = "SMART Health IT"
public let PORTAL_CLIENT_ID = "inclusion-ios"
/// The app's own redirect; ASWebAuthenticationSession listens for the `app.inclusion` scheme.
public let PORTAL_CALLBACK_SCHEME = "app.inclusion"
public let PORTAL_REDIRECT = "app.inclusion://portal/callback"
/// Read-only patient scopes for a standalone launch (no EHR launch token).
public let PORTAL_SCOPE = "launch/patient patient/*.read openid fhirUser"
/// The results inbox's scopes: plus a refresh token for later re-pulls.
public let RESULTS_PORTAL_SCOPE = PORTAL_SCOPE + " offline_access"
/// The resource types read after the Patient, as on the web.
public let PORTAL_TYPES = ["Condition", "Observation", "MedicationRequest", "MedicationStatement",
                           "Procedure", "AllergyIntolerance", "DiagnosticReport", "DocumentReference"]
/// Only what can hold a new result.
public let RESULTS_TYPES = ["Observation", "DiagnosticReport", "DocumentReference"]
public let PORTAL_PAGE_LIMIT = 5
public let PORTAL_MAX_RESPONSE_BYTES = 8 * 1024 * 1024
/// A sign-in left open longer than this must start again.
public let PORTAL_SIGN_IN_TTL: TimeInterval = 10 * 60

// MARK: - Pure parts (unit-tested)

enum Pkce {
    static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// 32 random bytes as base64url: a 43-character verifier (RFC 7636 §4.1).
    static func verifier(_ random: (Int) -> Data) -> String { base64url(random(32)) }
    /// S256: base64url(SHA-256(verifier)) (RFC 7636 §4.2).
    static func challenge(_ verifier: String) -> String { base64url(Data(SHA256.hash(data: Data(verifier.utf8)))) }
    /// An unguessable state value, checked when the portal sends the patient back.
    static func state(_ random: (Int) -> Data) -> String { base64url(random(16)) }
}

/// Random bytes from the system CSPRNG.
@Sendable func secureBytes(_ n: Int) -> Data {
    var d = Data(count: n)
    let ok = d.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, n, $0.baseAddress!) }
    precondition(ok == errSecSuccess, "no system randomness")
    return d
}

/// Equal strings, compared without stopping at the first difference.
func sameState(_ a: String?, _ b: String) -> Bool {
    guard let a else { return false }
    let x = Array(a.utf8), y = Array(b.utf8)
    guard x.count == y.count else { return false }
    var diff: UInt8 = 0
    for i in 0..<x.count { diff |= x[i] ^ y[i] }
    return diff == 0
}

struct SmartEndpoints: Equatable, Sendable { let authorize: String; let token: String }

private func object(_ d: Data) -> [String: JSONValue]? {
    guard let text = String(data: d, encoding: .utf8), let v = try? JSONValue.parse(text) else { return nil }
    return v.objectValue
}

private func isHttps(_ s: String) -> Bool {
    guard let c = URLComponents(string: s) else { return false }
    return c.scheme == "https" && !(c.host ?? "").isEmpty
}

/// Reads `.well-known/smart-configuration`. The portal must offer PKCE with S256.
func parseSmartConfiguration(_ body: Data) throws(PortalError) -> SmartEndpoints {
    guard let o = object(body), let a = o["authorization_endpoint"]?.stringValue, let t = o["token_endpoint"]?.stringValue,
          isHttps(a), isHttps(t) else { throw .FAILED }
    let methods = o["code_challenge_methods_supported"]?.arrayValue?.compactMap(\.stringValue) ?? []
    guard methods.contains("S256") else { throw .FAILED }
    return SmartEndpoints(authorize: a, token: t)
}

/// RFC 3986 unreserved characters stay; everything else is percent-encoded (spaces as %20).
private let unreserved = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
func enc(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: unreserved) ?? "" }
func form(_ params: [(String, String)]) -> String { params.map { "\(enc($0.0))=\(enc($0.1))" }.joined(separator: "&") }

/// The sign-in URL: authorization code with PKCE, `aud` naming the FHIR server (SMART App Launch).
func authorizeURL(_ e: SmartEndpoints, iss: String, state: String, challenge: String, scope: String = PORTAL_SCOPE) -> String {
    e.authorize + (e.authorize.contains("?") ? "&" : "?") + form([
        ("response_type", "code"), ("client_id", PORTAL_CLIENT_ID), ("redirect_uri", PORTAL_REDIRECT), ("scope", scope),
        ("state", state), ("aud", iss), ("code_challenge", challenge), ("code_challenge_method", "S256"),
    ])
}

/// The token request body (a public client: no secret, the verifier proves the sign-in).
func tokenForm(code: String, verifier: String) -> String {
    form([("grant_type", "authorization_code"), ("code", code), ("redirect_uri", PORTAL_REDIRECT), ("client_id", PORTAL_CLIENT_ID), ("code_verifier", verifier)])
}

func refreshForm(_ refresh: String) -> String {
    form([("grant_type", "refresh_token"), ("refresh_token", refresh), ("client_id", PORTAL_CLIENT_ID)])
}

/// The query of a redirect to PORTAL_REDIRECT, or nil when it is not such a redirect.
private func redirectQuery(_ redirect: String) -> [String: String]? {
    guard let c = URLComponents(string: redirect), c.user == nil, c.password == nil, c.port == nil,
          "\(c.scheme ?? "")://\(c.percentEncodedHost ?? "")\(c.percentEncodedPath)" == PORTAL_REDIRECT else { return nil }
    var q: [String: String] = [:]
    for item in c.queryItems ?? [] where q[item.name] == nil { q[item.name] = item.value ?? "" }
    return q
}

/// The state a redirect to PORTAL_REDIRECT carries.
func redirectState(_ redirect: String) -> String? { redirectQuery(redirect)?["state"] }

/// Checks the portal's redirect and returns the authorization code. A refusal is only believed
/// when it carries this sign-in's state.
func codeFromRedirect(_ redirect: String, expectedState: String) throws(PortalError) -> String {
    guard let q = redirectQuery(redirect) else { throw .FAILED }
    let stateOk = sameState(q["state"], expectedState)
    if let err = q["error"] { throw stateOk && err == "access_denied" ? .DENIED : .FAILED }
    guard stateOk, let code = q["code"], !code.isEmpty else { throw .FAILED }
    return code
}

struct TokenGrant: Sendable, CustomStringConvertible {
    let accessToken: String, patient: String, refreshToken: String?
    var description: String { "TokenGrant(redacted)" }
}

/// A FHIR id: 1 to 64 of [A-Za-z0-9-.].
private func isFhirId(_ s: String) -> Bool {
    (1...64).contains(s.count) && s.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == ".") }
}

/// Reads the token response: a bearer token and the patient it is for (launch/patient).
func parseToken(_ body: Data) throws(PortalError) -> TokenGrant {
    guard let o = object(body), let token = o["access_token"]?.stringValue, !token.isEmpty,
          o["token_type"]?.stringValue?.lowercased() == "bearer",
          let patient = o["patient"]?.stringValue, isFhirId(patient) else { throw .FAILED }
    return TokenGrant(accessToken: token, patient: patient, refreshToken: o["refresh_token"]?.stringValue)
}

/// The token goes back only to the FHIR server itself: a `next` link elsewhere is not followed.
func onServer(_ url: String, iss: String) -> Bool {
    guard let u = URLComponents(string: url), let b = URLComponents(string: iss) else { return false }
    return u.scheme == "https" && u.host == b.host && u.port == b.port && u.user == nil && u.password == nil
        && u.percentEncodedPath.hasPrefix(b.percentEncodedPath)
}

/// A search page's resources (no OperationOutcome) and its `next` link.
func searchPage(_ body: Data) -> (resources: [JSONValue], next: String?) {
    guard let o = object(body), o["resourceType"]?.stringValue == "Bundle" else { return ([], nil) }
    let resources = (o["entry"]?.arrayValue ?? []).compactMap { $0["resource"] }.filter {
        guard let t = $0["resourceType"]?.stringValue else { return false }
        return t != "OperationOutcome"
    }
    let next = (o["link"]?.arrayValue ?? []).first { $0["relation"]?.stringValue == "next" }?["url"]?.stringValue
    return (resources, next)
}

/// The token state kept (sealed) in the vault: never the access token. Same JSON as Android.
func resultsSession(iss: String, token: String, patient: String, refresh: String) -> JSONValue {
    .object(["iss": .string(iss), "token": .string(token), "patient": .string(patient), "refresh": .string(refresh)])
}

// MARK: - Transport

struct SmartRequest: Sendable, CustomStringConvertible {
    let url: String
    let headers: [String: String]
    var form: String? = nil
    var description: String { "SmartRequest(redacted)" }
}

struct SmartResponse: Sendable { let status: Int; let body: Data }

/// Thrown by a transport when there is no network.
struct PortalOffline: Error {}

/// The raw HTTP exchange, separate so tests run without a network. The app's is `PortalHTTP`.
protocol SmartTransport: Sendable {
    func send(_ request: SmartRequest) async throws -> SmartResponse
}

// MARK: - The adapter

/// One SMART launch: discovery, the sign-in URL, the code-for-token trade and paged FHIR reads.
final class SmartSession: @unchecked Sendable {
    private struct Pending { let endpoints: SmartEndpoints; let verifier: String; let state: String; let startedAt: Date }

    let iss: String
    private let ledger: LedgerPort
    private let transport: SmartTransport
    private let scope: String
    private let random: @Sendable (Int) -> Data
    private let now: @Sendable () -> Date
    private let lock = NSLock()
    /// The one sign-in in progress, in memory only.
    private var pending: Pending?

    init(ledger: LedgerPort, transport: SmartTransport, iss: String, scope: String,
         random: @escaping @Sendable (Int) -> Data, now: @escaping @Sendable () -> Date) {
        self.ledger = ledger; self.transport = transport; self.iss = iss; self.scope = scope; self.random = random; self.now = now
    }

    private func host(_ url: String) -> String { URLComponents(string: url)?.host ?? "portal" }

    func send(_ r: SmartRequest, _ dataClass: DataClass = .NONE) async throws(PortalError) -> SmartResponse {
        // Ledger first: a request that fails still shows. Nothing of the patient's goes out.
        await ledger.append(NewLedgerEntry(host: host(r.url), purpose: .RECORDS_PORTAL, bytesOut: r.form?.utf8.count ?? 0, bytesIn: 0,
                                           dataClass: dataClass, carriesPatientData: false))
        do { return try await transport.send(r) } catch is PortalOffline { throw .OFFLINE } catch { throw .FAILED }
    }

    func begin() async throws(PortalError) -> URL {
        lock.withLock { pending = nil }
        let res = try await send(SmartRequest(url: "\(iss)/.well-known/smart-configuration", headers: ["Accept": "application/json"]), .PUBLIC)
        guard (200..<300).contains(res.status) else { throw .FAILED }
        let endpoints = try parseSmartConfiguration(res.body)
        let verifier = Pkce.verifier(random), state = Pkce.state(random)
        lock.withLock { pending = Pending(endpoints: endpoints, verifier: verifier, state: state, startedAt: now()) }
        // The sign-in page opens in the browser sheet: recorded before it leaves.
        await ledger.append(NewLedgerEntry(host: host(endpoints.authorize), purpose: .RECORDS_PORTAL, bytesOut: 0, bytesIn: 0, dataClass: .NONE, carriesPatientData: false))
        guard let url = URL(string: authorizeURL(endpoints, iss: iss, state: state, challenge: Pkce.challenge(verifier), scope: scope)) else { throw .FAILED }
        return url
    }

    /// One use: a replayed redirect finds nothing to finish. A redirect without this sign-in's
    /// state (any app can open the address) leaves the sign-in pending.
    func exchange(_ redirect: String) async throws(PortalError) -> (grant: TokenGrant, tokenEndpoint: String) {
        let taken: Result<Pending, PortalError> = lock.withLock {
            guard let p = pending else { return .failure(.EXPIRED) }
            guard sameState(redirectState(redirect), p.state) else { return .failure(.FAILED) }
            pending = nil
            return .success(p)
        }
        let p = try taken.get()
        guard now().timeIntervalSince(p.startedAt) <= PORTAL_SIGN_IN_TTL else { throw .EXPIRED }
        let code = try codeFromRedirect(redirect, expectedState: p.state)
        let res = try await send(SmartRequest(url: p.endpoints.token, headers: ["Accept": "application/json"], form: tokenForm(code: code, verifier: p.verifier)))
        guard (200..<300).contains(res.status) else { throw .FAILED }
        return (try parseToken(res.body), p.endpoints.token)
    }

    /// Reads each type for the patient, following `next` links on the FHIR server only.
    func read(_ types: [String], token: String, patient: String) async -> [JSONValue] {
        let headers = ["Accept": "application/fhir+json", "Authorization": "Bearer \(token)"]
        var out: [JSONValue] = []
        for type in types {
            var url: String? = "\(iss)/\(type)?patient=\(patient)&_count=100"
            var pages = 0
            while let u = url, pages < PORTAL_PAGE_LIMIT {
                // A server may not support every type; the others still count.
                guard let page = try? await send(SmartRequest(url: u, headers: headers)), (200..<300).contains(page.status) else { break }
                let (found, next) = searchPage(page.body)
                out += found
                pages += 1
                url = next.flatMap { onServer($0, iss: iss) ? $0 : nil }
            }
        }
        return out
    }

    func headers(_ token: String) -> [String: String] { ["Accept": "application/fhir+json", "Authorization": "Bearer \(token)"] }

    func isOwn(_ redirect: String) -> Bool { lock.withLock { pending.map { sameState(redirectState(redirect), $0.state) } ?? false } }
    func cancel() { lock.withLock { pending = nil } }
}

/// The Records screen's portal (REC-03).
public final class SmartPortal: PortalPort, @unchecked Sendable {
    public let name: String
    public let synthetic: Bool
    let session: SmartSession

    init(ledger: LedgerPort, transport: SmartTransport, iss: String = SANDBOX_ISS, name: String = SANDBOX_NAME, synthetic: Bool = true,
         random: @escaping @Sendable (Int) -> Data = secureBytes, now: @escaping @Sendable () -> Date = { Date() }) {
        self.name = name; self.synthetic = synthetic
        session = SmartSession(ledger: ledger, transport: transport, iss: iss, scope: PORTAL_SCOPE, random: random, now: now)
    }

    public func begin() async throws -> URL { try await session.begin() }

    public func complete(_ redirect: URL) async throws -> [InclusionDomain.JSONValue] {
        let (grant, _) = try await session.exchange(redirect.absoluteString)
        let iss = session.iss
        let patient = try await session.send(SmartRequest(url: "\(iss)/Patient/\(grant.patient)", headers: session.headers(grant.accessToken)))
        guard (200..<300).contains(patient.status), let p = String(data: patient.body, encoding: .utf8).flatMap({ try? JSONValue.parse($0) }),
              p["resourceType"]?.stringValue == "Patient" else { throw PortalError.FAILED }
        return [p] + (await session.read(PORTAL_TYPES, token: grant.accessToken, patient: grant.patient))
    }

    public func isOwnRedirect(_ redirect: URL) -> Bool { session.isOwn(redirect.absoluteString) }
    public func cancel() { session.cancel() }
}

/// The results inbox's portal (RBC-02): `offline_access`, and re-pulls with the refresh token.
public final class ResultsPortal: ResultsPortalPort, @unchecked Sendable {
    public let name: String
    public let synthetic: Bool
    let session: SmartSession
    private let transport: SmartTransport

    init(ledger: LedgerPort, transport: SmartTransport, iss: String = SANDBOX_ISS, name: String = SANDBOX_NAME, synthetic: Bool = true,
         random: @escaping @Sendable (Int) -> Data = secureBytes, now: @escaping @Sendable () -> Date = { Date() }) {
        self.name = name; self.synthetic = synthetic; self.transport = transport
        session = SmartSession(ledger: ledger, transport: transport, iss: iss, scope: RESULTS_PORTAL_SCOPE, random: random, now: now)
    }

    public func begin() async throws -> URL { try await session.begin() }

    public func complete(_ redirect: URL) async throws -> PortalPull {
        let (grant, token) = try await session.exchange(redirect.absoluteString)
        let resources = await session.read(RESULTS_TYPES, token: grant.accessToken, patient: grant.patient)
        return PortalPull(resources: resources, session: resultsSession(iss: session.iss, token: token, patient: grant.patient, refresh: grant.refreshToken ?? ""))
    }

    public func pull(_ s: InclusionDomain.JSONValue) async throws -> PortalPull? {
        guard let refresh = s["refresh"]?.stringValue, !refresh.isEmpty, let token = s["token"]?.stringValue,
              let patient = s["patient"]?.stringValue, s["iss"]?.stringValue == session.iss, token.hasPrefix("https://") else { return nil }
        guard let res = try? await session.send(SmartRequest(url: token, headers: ["Accept": "application/json"], form: refreshForm(refresh))),
              (200..<300).contains(res.status), let o = String(data: res.body, encoding: .utf8).flatMap({ try? JSONValue.parse($0) }),
              let access = o["access_token"]?.stringValue, !access.isEmpty else { return nil }
        // A portal may rotate the refresh token: keep the newest one.
        let next = resultsSession(iss: session.iss, token: token, patient: patient, refresh: o["refresh_token"]?.stringValue ?? refresh)
        return PortalPull(resources: await session.read(RESULTS_TYPES, token: access, patient: patient), session: next)
    }

    public func isOwnRedirect(_ redirect: URL) -> Bool { session.isOwn(redirect.absoluteString) }
    public func cancel() { session.cancel() }
}
