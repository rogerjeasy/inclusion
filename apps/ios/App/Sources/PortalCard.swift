// Patient-portal connect (REC-03) on the Records screen, and the results sign-in (RBC-02) on the
// New results screen. The portal's own sign-in page opens in an ephemeral
// ASWebAuthenticationSession (no shared cookies), which hands back the app.inclusion:// redirect;
// the application layer checks its state before anything is read. The demo uses only the public
// SMART Health IT test server with synthetic patients.
import AuthenticationServices
import InclusionApplication
import SwiftUI

/// The redirect scheme the portal sends the patient back with (PORTAL_REDIRECT in InclusionInfra).
let portalCallbackScheme = "app.inclusion"

enum PortalSignIn {
    /// Shows the sign-in; the redirect, nil when the person closed it, or throws when it couldn't open.
    @MainActor
    static func run(_ session: WebAuthenticationSession, _ url: URL) async throws -> URL? {
        do {
            return try await session.authenticate(using: url, callbackURLScheme: portalCallbackScheme, preferredBrowserSession: .ephemeral)
        } catch let e as ASWebAuthenticationSessionError where e.code == .canceledLogin {
            return nil
        }
    }
}

struct PortalCard: View {
    @Environment(PortalConnect.self) private var portal
    @Environment(\.webAuthenticationSession) private var webAuth

    var body: some View {
        if portal.available {
            Card(title: t("records_portalTitle")) {
                Muted(t("records_portalBody"))
                Button(t("records_portalButton")) { Task { await connect() } }
                    .buttonStyle(.borderedProminent).tapTarget().disabled(portal.status.busy)
                Muted(t("records_portalNote"))
                status
            }
        }
    }

    @ViewBuilder private var status: some View {
        switch portal.status {
        case .idle: EmptyView()
        case .opening: HStack { ProgressView(); Text(t("android_portal_opening")) }
        case .inBrowser: Muted(t("android_portal_inBrowser"))
        case .reading: HStack { ProgressView(); Text(t("records_portalReturning")) }
        case .done(let s): Banner(text: t(s.facts == 1 ? "records_importedOne" : "records_importedOther", ["facts": s.facts]), tone: .success)
        case .failed(let e): Banner(text: key("android_portal_errors_\(e.rawValue)", t("records_portalFailed")), tone: .error)
        }
    }

    private func connect() async {
        guard let url = await portal.connect() else { return }
        do { await portal.returned(try await PortalSignIn.run(webAuth, url)) } catch { portal.notOpened() }
    }
}
