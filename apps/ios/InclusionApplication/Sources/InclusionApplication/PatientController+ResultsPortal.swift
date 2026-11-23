// Results Before the Call (RBC-02) on iOS: connecting the patient portal for new results, the twin
// of Android's ResultsController.connectPortal / completePortal. The sign-in asks for
// `offline_access`; the refresh token the portal gives is kept, sealed, in the results vault, so
// "Check for new results" can re-pull later. Never in a demo: the demo's synthetic feed answers.
// A sign-in belongs to the workspace that started it: if the person, profile or demo changed
// before the redirect came back, it is cancelled and nothing is read.
import Foundation
import InclusionDomain

extension PatientController {
    /// Whether this build can connect a portal for results, and whether one is connected.
    public var resultsPortalAvailable: Bool { services.resultsPortal != nil && !isDemo }
    public var resultsPortalConnected: Bool { results.portal != nil }

    /// Starts the results sign-in; the URL to open, or nil.
    public func connectResultsPortal() async -> URL? {
        guard let portal = services.resultsPortal, !isDemo else { return nil }
        let gen = generation
        resultsSignInGeneration = gen
        guard let url = try? await portal.begin() else { return nil }
        guard gen == generation else { portal.cancel(); return nil }
        return url
    }

    /// The results sign-in came back (nil: closed before it finished).
    public func completeResultsPortal(_ redirect: URL?) async -> ResultsCheck {
        guard let portal = services.resultsPortal else { return .noSource }
        guard let redirect else { portal.cancel(); return .failed }
        if isDemo { portal.cancel(); return .demoOnly }
        guard portal.isOwnRedirect(redirect) else { return .failed }
        let gen = generation
        // Started in another workspace: forget it before any token is fetched.
        guard gen == resultsSignInGeneration else { portal.cancel(); return .dropped }
        resultsSignInGeneration = -1
        let pulled: PortalPull
        do { pulled = try await portal.complete(redirect) } catch { return .failed }
        guard gen == generation else { return .dropped }
        return await ingestResults(pulled.resources, source: .PORTAL, label: portal.name, gen: gen) { $0.portal = pulled.session }
    }
}
