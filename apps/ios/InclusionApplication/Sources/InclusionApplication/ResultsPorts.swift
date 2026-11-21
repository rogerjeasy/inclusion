// Ports Results Before the Call needs from InclusionInfra.
import Foundation
import InclusionDomain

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
    func explain(_ prompt: PublicTestPrompt) async -> Explanation?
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
}

/// The demo and tests: no explainer model (the glossary answers).
public struct NoExplainer: ExplainerPort {
    public init() {}
    public func explain(_ prompt: PublicTestPrompt) async -> Explanation? { nil }
}
