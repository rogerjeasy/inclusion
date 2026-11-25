// The models on iOS (ADR-06, PLT-01): the one place this app opens a model session.
//
// Plainly: on-device inference uses Apple's Foundation Models framework (`SystemLanguageModel`), not
// Firebase AI Logic. The cloud backup uses Firebase AI Logic's `GeminiLanguageModel` (iOS 27+, only
// inside the egress module). Firebase AI Logic on iOS has no hybrid inference: firebase-ios-sdk 13.x
// removed `HybridModel`, so the app applies the inference modes itself (`inferenceOrder` below).
//
// What the SDK offers (firebase-ios-sdk 13.2.0, the newest SwiftPM release; FirebaseAI/CHANGELOG.md):
//   13.0.0 "[removed] Breaking Change: Removed `GenerativeModelSession`, `SystemLanguageModel`,
//   `HybridModel`, and associated types and protocols that previously provided an interim integration
//   with Apple's Foundation Models framework. Going forward, use `GeminiLanguageModel` via
//   `ai.geminiLanguageModel(name:)` directly with Apple's native Foundation Models framework."
// and the getting-started guide for that integration
// (firebase.google.com/docs/ai-logic/apple-foundation-models-framework/get-started) says "you can swap
// the model instance to send requests to on-device or cloud inference": one Foundation Models
// `LanguageModelSession`, whose model is either Apple's on-device `SystemLanguageModel` or Firebase AI
// Logic's `GeminiLanguageModel`. That is what this file and Egress.swift implement:
//   - on the device: `OnDeviceModel.session`, a LanguageModelSession on Apple's
//     SystemLanguageModel.default, straight from Foundation Models (no Firebase code runs on this path);
//   - in the cloud: Egress.cloudJudge / cloudExplain, a LanguageModelSession on
//     `FirebaseAI.firebaseAI(backend:).geminiLanguageModel(name:)` (iOS 27+), recorded on the ledger
//     before it is sent;
//   - the same @Generable types and tools (recordVerdicts) on both, so the output channel is identical.
// The inference modes of the web and Android SDKs (InferenceMode) are applied here by `inferenceOrder`,
// because the iOS SDK has no hybrid mode (HybridModel is gone since 13.0.0). Private text only ever reaches
// `OnDeviceModel`: DeviceTask has no cloud path at all (ONLY_ON_DEVICE by construction). The judge's
// on-device audit (JudgeRouter.audit, a guided AuditReading) is ONLY_ON_DEVICE too, whatever the dial
// says: JudgeBackend.audit has no cloud model to call.
// AILogicScanTests fails if a model session is opened anywhere else.
//
// Not available on the device: image input. Firebase's (pre-13.0) hybrid guide
// (firebase.google.com/docs/ai-logic/hybrid/ios/get-started) lists "Generating text from multimodal
// inputs of images, audio, video, and PDFs" as unsupported for on-device inference, Apple's on-device
// model here gets text only, and 13.2.0 added image input to `GeminiLanguageModel` (the cloud) only. Photos are therefore read by Apple Vision's
// on-device text recognition (PageReader.swift) and the text goes through the text tasks below, the
// same split as Android's PageReader.
import Foundation
import FoundationModels
import InclusionApplication

/// The inference modes of Firebase AI Logic on the web and Android (InferenceMode), applied by this
/// app on iOS, where the SDK has none.
enum InferenceMode: String, Sendable, CaseIterable {
    case onlyOnDevice = "ONLY_ON_DEVICE"
    case preferOnDevice = "PREFER_ON_DEVICE"
    case preferInCloud = "PREFER_IN_CLOUD"
}

/// The order in which the sources are tried for one call; empty means nothing may answer.
/// ONLY_ON_DEVICE never lists the cloud, whatever else is true.
func inferenceOrder(_ mode: InferenceMode, deviceAvailable: Bool, cloudAllowed: Bool) -> [InferenceSource] {
    switch mode {
    case .onlyOnDevice: return deviceAvailable ? [.ON_DEVICE] : []
    case .preferOnDevice: return (deviceAvailable ? [.ON_DEVICE] : []) + (cloudAllowed ? [.IN_CLOUD] : [])
    case .preferInCloud: return (cloudAllowed ? [.IN_CLOUD] : []) + (deviceAvailable ? [.ON_DEVICE] : [])
    }
}

/// The on-device model: Apple's SystemLanguageModel in a Foundation Models session (not Firebase).
enum OnDeviceModel {
    static func availability() -> ModelAvailability {
        switch SystemLanguageModel.default.availability {
        case .available: return .available
        case .unavailable(.modelNotReady): return .downloading
        case .unavailable(.appleIntelligenceNotEnabled): return .notEnabled
        case .unavailable(.deviceNotEligible): return .notEligible
        default: return .unavailable
        }
    }

    /// The only place a session on the on-device model is opened (AILogicScanTests).
    static func session(tools: [any Tool] = []) -> LanguageModelSession {
        LanguageModelSession(model: SystemLanguageModel.default, tools: tools)
    }

    static func prewarm() {
        guard availability() == .available else { return }
        session().prewarm()
    }
}

/// The ledger line for one answer from the on-device model: nothing left this device.
let onDeviceLedgerEntry = NewLedgerEntry(host: "this device", purpose: .MODEL_ON_DEVICE, bytesOut: 0, bytesIn: 0, dataClass: .NONE, carriesPatientData: false)
