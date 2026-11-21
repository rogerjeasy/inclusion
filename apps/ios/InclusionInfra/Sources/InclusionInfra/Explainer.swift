// The public test explainer (RBC-06; data-class mode map: "public, interactive"). On the web this is
// its own Firebase AI Logic instance with InferenceMode.PREFER_IN_CLOUD. firebase-ios-sdk 13.2 has no
// hybrid inference mode (Models.swift), so iOS implements the same semantics as a route of its own:
//   1. the cloud model through Firebase AI Logic (FirebaseAI.geminiLanguageModel, iOS 27+) when this
//      build may call it (cost control, the Remote Config kill switch) and the network is reachable;
//   2. otherwise, or when the cloud fails, Apple's on-device model;
//   3. otherwise nil, and the app shows the precompiled glossary entry.
// The only input is a PublicTestPrompt (buildable only from the public test table), so no patient value
// can reach the cloud. Every call is on the privacy ledger with the source that actually ran.
import Foundation
import FoundationModels
import InclusionApplication
import InclusionDomain

/// What actually answers; a fake in tests.
protocol ExplainerBackend: Sendable {
    func deviceAvailable() -> Bool
    func online() -> Bool
    func inCloud(_ prompt: PublicTestPrompt, model: String) async throws -> String
    func onDevice(_ prompt: PublicTestPrompt) async throws -> String
}

struct ExplainerRouter: ExplainerPort {
    let backend: ExplainerBackend
    let ledger: LedgerPort
    let config: ConfigPort
    /// Whether this build may call the paid cloud model at all (release builds, or AI_LIVE in debug).
    let cloudAllowed: @Sendable () -> Bool
    var timeoutMs = 12_000

    func explain(_ prompt: PublicTestPrompt) async -> Explanation? {
        let s = config.settings()
        if cloudAllowed() && s.cloudBackupEnabled && backend.online() {
            // Recorded before it leaves: public text only, nothing about the patient.
            await ledger.append(NewLedgerEntry(
                host: "firebasevertexai.googleapis.com", purpose: .MODEL_PUBLIC_EXPLAINER, bytesOut: prompt.text.utf8.count, bytesIn: 0,
                dataClass: .PUBLIC, carriesPatientData: false))
            if let raw = try? await withTimeout(milliseconds: timeoutMs, { try await backend.inCloud(prompt, model: s.judgeCloudModel) }),
               let text = cleanExplanation(raw) {
                return Explanation(text: text, source: .IN_CLOUD)
            }
        }
        guard backend.deviceAvailable() else { return nil }
        guard let raw = try? await withTimeout(milliseconds: timeoutMs, { try await backend.onDevice(prompt) }) else { return nil }
        await ledger.append(NewLedgerEntry(
            host: "this device", purpose: .MODEL_PUBLIC_EXPLAINER, bytesOut: 0, bytesIn: 0, dataClass: .NONE, carriesPatientData: false))
        return cleanExplanation(raw).map { Explanation(text: $0, source: .ON_DEVICE) }
    }
}

struct AppleExplainerBackend: ExplainerBackend {
    let egress: Egress

    func deviceAvailable() -> Bool { systemAvailability() == .available }
    /// A failed cloud call falls back to the device, so offline needs no separate check here.
    func online() -> Bool { true }

    func inCloud(_ prompt: PublicTestPrompt, model: String) async throws -> String {
        try await egress.cloudExplain(prompt, model: model)
    }

    func onDevice(_ prompt: PublicTestPrompt) async throws -> String {
        try await LanguageModelSession(model: SystemLanguageModel.default).respond(to: prompt.text).content
    }
}
