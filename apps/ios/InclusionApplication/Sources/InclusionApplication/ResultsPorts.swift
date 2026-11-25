// Ports Results Before the Call needs from InclusionInfra.
import Foundation
import InclusionDomain
import InclusionRecords

public struct Explanation: Sendable, Equatable {
    public let text: String
    /// Where the model ran, as the adapter reports it.
    public let source: InferenceSource
    public init(text: String, source: InferenceSource) {
        self.text = text
        self.source = source
    }
}

/**
 The public test explainer ("What is a CEA test?"): its own model route that prefers the cloud
 (public text only) and falls back to the on-device model. Its only input is a PublicTestPrompt,
 which can only be built from the public test table. Nil when no model answered: the precompiled
 glossary entry is shown. Every call is on the privacy ledger with the source that ran.
 */
public protocol ExplainerPort: Sendable {
    /// `allowCloud` is false in a demo: a demo never spends on a cloud model (on-device, then the glossary).
    func explain(_ prompt: PublicTestPrompt, allowCloud: Bool) async -> Explanation?
    /// Visit Loop's "What is capecitabine?" on the same route. Its only input is a PublicDrugPrompt,
    /// buildable from the RxNorm table only.
    func explain(_ prompt: PublicDrugPrompt, allowCloud: Bool) async -> Explanation?
}

public extension ExplainerPort {
    /// Outside a demo: the cloud may be used (when the build and the kill switch allow it).
    func explain(_ prompt: PublicTestPrompt) async -> Explanation? { await explain(prompt, allowCloud: true) }
    /// A port without a drug route answers nothing (the glossary entry for the class is shown).
    func explain(_ prompt: PublicDrugPrompt, allowCloud: Bool) async -> Explanation? { nil }
}

/// New clinical records since the last check (HealthKit anchored query), on the device.
public struct HealthDelta: Sendable, Equatable {
    /// FHIR resources added since `anchor`.
    public let resources: [JSONValue]
    /// The anchor to keep for next time (opaque).
    public let anchor: String?
    public init(resources: [JSONValue], anchor: String?) {
        self.resources = resources
        self.anchor = anchor
    }
}

public protocol HealthResultsPort: Sendable {
    /// Records added since `anchor` (all of them when nil); nil when HealthKit can't be read.
    func changes(since anchor: String?) async -> HealthDelta?
    /// Calls `onChange` when HealthKit has new clinical records (observer query). Returns a stopper.
    func observe(_ onChange: @escaping @Sendable () -> Void) -> @Sendable () -> Void
    /// HealthKit background delivery for the inbox's clinical types: on, the app is woken for new
    /// records while it is closed. False when it could not be changed.
    func setBackgroundDelivery(_ on: Bool) async -> Bool
    /// Like `observe`, but HealthKit is told the work is done only after `onChange` returns.
    func observeInBackground(_ onChange: @escaping @Sendable () async -> Void) -> @Sendable () -> Void
}

extension HealthResultsPort {
    public func setBackgroundDelivery(_ on: Bool) async -> Bool { false }
    public func observeInBackground(_ onChange: @escaping @Sendable () async -> Void) -> @Sendable () -> Void {
        observe { Task { await onChange() } }
    }
}

/// The demo and tests: no explainer model (the glossary answers).
public struct NoExplainer: ExplainerPort {
    public init() {}
    public func explain(_ prompt: PublicTestPrompt, allowCloud: Bool) async -> Explanation? { nil }
}
