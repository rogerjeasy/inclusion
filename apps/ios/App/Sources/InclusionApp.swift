// Composition root: wires domain, records, application and infra (the only place that knows every
// layer). Views get the PatientController and the AuthPort, never an SDK.
import InclusionApplication
import InclusionDomain
import InclusionInfra
import InclusionRecords
import SwiftUI

/// Shared records data from the bundle (packages/conformance/records, copied as a folder).
struct BundleRecords: RecordsData {
    private static func text(_ name: String) -> String {
        let url = Bundle.main.url(forResource: "records", withExtension: nil)!.appendingPathComponent(name)
        return (try? String(contentsOf: url, encoding: .utf8)) ?? ""
    }
    let drugs = DrugTable.parse(text("drugs.json"))
    let zip = ZipIndex(text("zip-centroids.txt"))
    func sample(_ id: String) -> SamplePatient? { SamplePatient.parse(Self.text("patients/\(id).json")) }
}

@MainActor @Observable
final class AppModel {
    let auth: AuthPort
    let patient: PatientController
    var user: SessionUser?
    private var listener: AnyObject?

    init() {
        let token = ProcessInfo.processInfo.environment["FIRAAppCheckDebugToken"] ?? Bundle.main.object(forInfoDictionaryKey: "APPCHECK_DEBUG_TOKEN") as? String
        let infra = createInfra(publicAppURL: URL(string: "https://inclusion-2fd28-app.web.app")!, appCheckDebugToken: token)
        auth = infra.auth
        patient = PatientController(services: infra.services(BundleRecords()))
        user = auth.current()
        patient.start()
        patient.bindSession(user)
        listener = auth.observe { [weak self] u in
            Task { @MainActor in self?.user = u; self?.patient.bindSession(u) }
        }
        auth.setLanguage(Locale.current.language.languageCode?.identifier ?? "en")
    }
}

@main
struct InclusionApp: App {
    @State private var model = AppModel()
    @AppStorage("theme") private var theme = "system"

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .environment(model.patient)
                .tint(Brand.primary)
                .preferredColorScheme(theme == "light" ? .light : theme == "dark" ? .dark : nil)
        }
    }
}
