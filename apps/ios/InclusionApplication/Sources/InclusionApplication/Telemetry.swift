// Content-free routing telemetry (PRV-13) and anonymous impact counters (ECO-04), contract C5.
// Both only add one to aggregate counters on the server; nothing per event is stored. They carry no
// prompt, fact, trial ID or time finer than the server's day, and each send is one ledger entry
// with the data class "public". Telemetry follows the person's toggle (its default comes from
// Remote Config); impact counts are opt-in only and never come from a demo's synthetic patient.
import Foundation
import InclusionDomain

public enum TelemetryFeature: String, Sendable, CaseIterable { case judge, lens, snap, interview, qa }
public enum TelemetryRoute: String, Sendable { case ON_DEVICE, IN_CLOUD, RULES_ONLY }
public enum TelemetryAvailability: String, Sendable { case available, downloadable, downloading, unavailable, unknown }

public struct RoutingEvent: EgressPayload, Equatable {
    public let platform = "ios"
    public let feature: TelemetryFeature
    public let route: TelemetryRoute
    public let availability: TelemetryAvailability
    public let latencyMs: Int
    public let fallback: RouteFallback

    public init(feature: TelemetryFeature, route: TelemetryRoute, availability: TelemetryAvailability, latencyMs: Int, fallback: RouteFallback) {
        self.feature = feature; self.route = route; self.availability = availability
        self.latencyMs = max(0, min(latencyMs, 600_000)); self.fallback = fallback
    }

    /// The callable's payload, field for field.
    public var fields: [String: JSONValue] {
        ["platform": .string(platform), "feature": .string(feature.rawValue), "route": .string(route.rawValue),
         "availability": .string(availability.rawValue), "latencyMs": .number(Double(latencyMs)), "fallback": .string(fallback.rawValue)]
    }
}

public enum ImpactEvent: String, EgressPayload, CaseIterable { case screening_run, brief_shared, contact_tap }

public func telemetryAvailability(_ a: ModelAvailability?) -> TelemetryAvailability {
    switch a {
    case .available?: .available
    case .downloading?: .downloading
    case .notEnabled?, .notEligible?, .unavailable?: .unavailable
    case nil: .unknown
    }
}

/// Collects one screening's judge calls into the single event it sends (batched: at most one per
/// screening). The route is where most questions went; latency is the mean per call; the fallback
/// is the most frequent reason a call didn't take the preferred route.
public struct RouteTally: Sendable, Equatable {
    public private(set) var calls = 0
    private var onDevice = 0, inCloud = 0, none = 0, totalMs = 0
    private var fallbacks: [RouteFallback: Int] = [:]

    public init() {}

    public mutating func add(_ r: JudgeResult, questions: Int) {
        calls += 1
        totalMs += max(0, r.latencyMs)
        switch r.source {
        case .ON_DEVICE?: onDevice += questions
        case .IN_CLOUD?: inCloud += questions
        case nil: none += questions
        }
        var f = r.fallback
        if f == .none, case .error(let e) = r.reply {
            f = switch e { case .timeout: .timeout; case .busy: .busy; case .quota: .quota; case .sdk: .error }
        }
        if f != .none { fallbacks[f, default: 0] += 1 }
    }

    public mutating func malformed() { fallbacks[.malformed, default: 0] += 1 }

    public func event(_ availability: ModelAvailability?, rulesOnly: Bool) -> RoutingEvent? {
        if calls == 0 && !rulesOnly { return nil }
        let route: TelemetryRoute = rulesOnly || (onDevice == 0 && inCloud == 0) ? .RULES_ONLY : onDevice >= inCloud ? .ON_DEVICE : .IN_CLOUD
        let fallback = fallbacks.max { a, b in a.value != b.value ? a.value < b.value : a.key.rawValue > b.key.rawValue }?.key
            ?? (route == .RULES_ONLY ? .unavailable : .none)
        return RoutingEvent(feature: .judge, route: route, availability: telemetryAvailability(availability),
                            latencyMs: calls == 0 ? 0 : totalMs / calls, fallback: fallback)
    }
}
