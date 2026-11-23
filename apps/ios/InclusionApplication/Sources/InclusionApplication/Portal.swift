// Patient-portal connect (REC-03) on iOS, the twin of Android's PortalPort and portal flow
// (apps/android/application/.../PatientController.kt) and the web's apps/web/src/infra/portal. A
// SMART on FHIR standalone patient launch with PKCE: the patient signs in on the portal's own page
// (ASWebAuthenticationSession), and the records come straight from the provider to this device,
// read with the patient's own access token, which lives in memory for that one read only. The flow
// leaves the app and comes back with a redirect, so its state lives here, not in a screen.
import Foundation
import InclusionDomain

/// Why connecting a patient portal brought no records; the UI shows each with a plain next step.
public enum PortalError: String, Error, Sendable, Equatable {
    case CANCELLED, DENIED, EXPIRED, OFFLINE, NO_BROWSER, FAILED, NOTHING_FOUND, DEMO_ONLY
}

/**
 Reading a patient portal (authorization code + PKCE, S256). Every request is in the privacy
 ledger before it is sent; nothing of the patient's goes out.
 */
public protocol PortalPort: Sendable {
    /// The portal's name, kept with the facts as their source (stays on the device).
    var name: String { get }
    /// A test server with synthetic patients only: the one kind a demo may use (AGENTS.md §2.4).
    var synthetic: Bool { get }
    /// Finds the portal's sign-in and prepares a new PKCE verifier and state. Throws `PortalError`.
    func begin() async throws -> URL
    /// Checks the redirect's state, trades the code for a token and reads the patient's resources.
    func complete(_ redirect: URL) async throws -> [JSONValue]
    /// True only while a sign-in is pending and `redirect` carries its state.
    func isOwnRedirect(_ redirect: URL) -> Bool
    /// Forgets a pending sign-in (closed, or the workspace changed).
    func cancel()
}

/// One portal read for the results inbox: the resources, and the token state to keep, sealed.
public struct PortalPull: Sendable, Equatable {
    public let resources: [JSONValue]
    /// `{iss, token, patient, refresh}`: never an access token. Same JSON as Android and the web.
    public let session: JSONValue
    public init(resources: [JSONValue], session: JSONValue) { self.resources = resources; self.session = session }
}

/**
 Re-pulling the portal for new results (RBC-02): the same launch plus `offline_access`, so the portal
 can give a refresh token. `pull` returns nil when there is no usable refresh token: sign in again.
 */
public protocol ResultsPortalPort: Sendable {
    var name: String { get }
    var synthetic: Bool { get }
    func begin() async throws -> URL
    func complete(_ redirect: URL) async throws -> PortalPull
    func pull(_ session: JSONValue) async throws -> PortalPull?
    func isOwnRedirect(_ redirect: URL) -> Bool
    func cancel()
}

/// What the Records screen's portal card shows.
public enum PortalStatus: Sendable, Equatable {
    case idle
    /// Finding the portal's sign-in.
    case opening
    /// The portal's sign-in is open.
    case inBrowser
    /// Back from the sign-in: reading the records.
    case reading
    /// Records read; the facts found wait for the patient to confirm them.
    case done(ImportSummary)
    case failed(PortalError)

    public var busy: Bool { self == .opening || self == .inBrowser || self == .reading }
}

/// What an import problem means for a portal read.
public func portalErrorOf(_ e: ImportError) -> PortalError {
    switch e {
    case .EMPTY, .NOTHING_FOUND: .NOTHING_FOUND
    case .DEMO_ONLY: .DEMO_ONLY
    default: .FAILED
    }
}

/**
 The portal connect flow on the patient workspace. The workspace generation is captured when the
 sign-in starts: if the person, profile or demo changes meanwhile, the sign-in is forgotten and no
 record lands in another workspace. A status from another workspace reads as idle.
 */
@MainActor @Observable
public final class PortalConnect {
    private let patient: PatientController
    private var current: PortalStatus = .idle
    private var statusGeneration = -1
    private var signInGeneration = -1

    public init(patient: PatientController) { self.patient = patient }

    private var port: PortalPort? { patient.services.portal }

    /// Whether this build has a portal to connect to.
    public var available: Bool { port != nil }

    public var status: PortalStatus { statusGeneration == patient.generation ? current : .idle }

    private func set(_ s: PortalStatus) { current = s; statusGeneration = patient.generation }

    @discardableResult private func fail(_ e: PortalError) -> URL? { set(.failed(e)); return nil }

    /// Starts the sign-in. Returns the URL to open, or nil (the status says why).
    public func connect() async -> URL? {
        guard let port else { return fail(.FAILED) }
        if status == .reading { return nil }
        if patient.isDemo && !port.synthetic { return fail(.DEMO_ONLY) }
        let gen = patient.generation
        signInGeneration = gen
        set(.opening)
        do {
            let url = try await port.begin()
            guard gen == patient.generation else { port.cancel(); return nil }
            set(.inBrowser)
            return url
        } catch {
            guard gen == patient.generation else { return nil }
            return fail(error as? PortalError ?? .FAILED)
        }
    }

    /// The sign-in sheet couldn't be shown.
    public func notOpened() {
        port?.cancel()
        fail(.NO_BROWSER)
    }

    /**
     The person came back. `redirect` is the portal's redirect, or nil when they closed the sign-in.
     A redirect without this sign-in's state is ignored; one after the workspace changed asks to
     try again.
     */
    public func returned(_ redirect: URL?) async {
        guard let port else { return }
        switch status {
        case .inBrowser: break
        case .idle: if redirect != nil { fail(.EXPIRED) }; return
        default: return
        }
        guard let redirect else { port.cancel(); fail(.CANCELLED); return }
        guard port.isOwnRedirect(redirect) else { return }
        let gen = patient.generation
        guard gen == signInGeneration else { port.cancel(); fail(.EXPIRED); return }
        set(.reading)
        let next: PortalStatus
        do {
            let resources = try await port.complete(redirect)
            // The workspace changed (another person, a wipe) while reading: drop it all.
            guard gen == patient.generation else { return }
            if patient.isDemo && !port.synthetic {
                next = .failed(.DEMO_ONLY)
            } else {
                switch await patient.importResources(resources, label: port.name, kind: .PORTAL) {
                case .success(let s): next = .done(s)
                case .failure(let e): next = .failed(portalErrorOf(e))
                }
            }
        } catch {
            next = .failed(error as? PortalError ?? .FAILED)
        }
        if gen == patient.generation { set(next) }
    }

    /// Clears the last outcome (the person read it).
    public func dismiss() { if !status.busy { set(.idle) } }
}
