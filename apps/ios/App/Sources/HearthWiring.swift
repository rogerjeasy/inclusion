// Keeps Hearth bound to the open workspace (each profile has its own circle, in its own vault), lets
// the owner's device share what changed, and connects Daily Pulse: a newly saved RED check-in sends
// the circle one quiet alert (PulseAlertBridge, as on the web and Android).
import InclusionApplication
import InclusionDomain
import SwiftUI

struct HearthWiring: ViewModifier {
    let patient: PatientController
    let pulse: PulseController
    let hearth: HearthController
    @State private var bridge = PulseAlertBridge()

    private struct Workspace: Equatable { let id: Int; let demo: Bool }
    private struct Share: Equatable { let input: HearthShareInput; let circle: String? }
    private struct CheckIn: Equatable { let workspace: Int; let at: String?; let level: TriageLevel? }
    private struct PulseShare: Equatable { let days: [String: JSONValue]; let circle: String? }

    func body(content: Content) -> some View {
        content
            .task(id: Workspace(id: patient.hearthWorkspace, demo: patient.isDemo)) {
                await hearth.bind(patient.workspaceVault, demo: patient.isDemo, workspace: patient.hearthWorkspace)
            }
            .task(id: Share(input: patient.hearthShareInput { r in hearth.screeningRung(at: r.at, judgedOnDevice: r.judgedOnDevice, judgedInCloud: r.judgedInCloud) },
                            // Off: nothing is shared (setSharing withdrew it); back on, this runs again and shares it all.
                            circle: hearth.role == .owner && hearth.membership?.share == true ? hearth.membership?.keys.circle : nil)) {
                guard hearth.role == .owner, hearth.membership?.share == true else { return }
                // Settle first: a burst of edits is shared once.
                try? await Task.sleep(for: .milliseconds(1_500))
                guard !Task.isCancelled else { return }
                let input = patient.hearthShareInput { r in hearth.screeningRung(at: r.at, judgedOnDevice: r.judgedOnDevice, judgedInCloud: r.judgedInCloud) }
                // Read together with the input: a share is never published into another profile's circle.
                await hearth.share(facts: input.facts, results: input.results, screening: input.screening, workspace: patient.hearthWorkspace)
            }
            // Daily Pulse → Hearth: the last two weeks' levels and ratings (never the patient's words).
            .task(id: PulseShare(days: patient.ready ? hearthPulseShare(pulse.state.checkins, today: pulse.today) : [:],
                                 circle: hearth.role == .owner && hearth.membership?.sharePulse == true ? hearth.membership?.keys.circle : nil)) {
                guard hearth.role == .owner, hearth.membership?.sharePulse == true, patient.ready else { return }
                try? await Task.sleep(for: .milliseconds(1_500))
                guard !Task.isCancelled else { return }
                await hearth.sharePulse(hearthPulseShare(pulse.state.checkins, today: pulse.today), workspace: patient.hearthWorkspace)
            }
            .onChange(of: CheckIn(workspace: patient.hearthWorkspace, at: patient.ready ? pulse.todayCheckIn?.at : nil, level: pulse.todayCheckIn?.triage?.level),
                      initial: true) { _, c in
                guard patient.ready else { return }
                if bridge.observe(workspace: c.workspace, at: c.at, level: c.level) {
                    Task { await hearth.publishCircleAlert(kind: "RED_FLAG", messageKey: "hearth.alertMsg.redFlag") }
                }
            }
    }
}
