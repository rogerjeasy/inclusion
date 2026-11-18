// Small pure decisions behind the privacy screens: the app lock (PRV-09), the Airplane Challenge's
// proof from the ledger (PRV-04), routing the judge per Privacy Dial (PRV-01) and the Model Report
// Card (OPS-03).
import Foundation
import InclusionDomain

// MARK: - App lock (PRV-09)

public struct LockPolicy: Sendable, Equatable {
    public var enabled: Bool
    /// Seconds in the background before the app locks; 0 locks at once.
    public var timeout: Int
    public static let timeouts = [0, 60, 300, 900]
    public init(enabled: Bool = false, timeout: Int = 60) { self.enabled = enabled; self.timeout = LockPolicy.timeouts.contains(timeout) ? timeout : 60 }

    /// Whether coming back to the app needs Face ID (or the passcode) again. Times are a monotonic
    /// clock in nanoseconds that keeps counting while the device sleeps (CLOCK_MONOTONIC_RAW), never
    /// the wall clock: changing the time in Settings can't skip the lock. A clock that went
    /// backwards (or no record of leaving) locks.
    public func shouldLock(backgroundedAt: UInt64?, now: UInt64) -> Bool {
        guard enabled else { return false }
        guard let at = backgroundedAt, now >= at else { return true }
        return now - at >= UInt64(timeout) * 1_000_000_000
    }
}

// MARK: - Airplane Challenge (PRV-04)

public struct AirplaneProof: Sendable, Equatable {
    /// AI checks that ran on this device during the challenge.
    public let onDevice: Int
    /// Network requests the app attempted (each is recorded before it is sent).
    public let requests: Int
    /// Of those, requests that would have carried the person's data.
    public let carryingData: Int
}

/// What the ledger shows from the moment the challenge started.
public func airplaneProof(_ ledger: [LedgerEntry], since: String) -> AirplaneProof {
    guard let start = iso(since) else { return AirplaneProof(onDevice: 0, requests: 0, carryingData: 0) }
    let during = ledger.filter { e in iso(e.at).map { $0 >= start } ?? false }
    let network = during.filter { $0.purpose != .MODEL_ON_DEVICE }
    return AirplaneProof(onDevice: during.count - network.count, requests: network.count, carryingData: network.filter(\.carriesPatientData).count)
}

// MARK: - Judge routing (PRV-01)

public enum JudgeRoute: Sendable, Equatable {
    case device
    case cloud
    /// Rules only: nothing can answer, and why.
    case none(RouteFallback)
}

/// The Privacy Dial is the inference mode. Device only never reaches the cloud; the backup is used
/// only when this device can't run the model, the person consented, and the kill switch is off.
public func routeJudge(mode: PrivacyMode, cloudEnabled: Bool, device: ModelAvailability) -> (route: JudgeRoute, fallback: RouteFallback) {
    if device == .available { return (.device, .none) }
    guard mode == .CLOUD_BACKUP else { return (.none(.unavailable), .unavailable) }
    return cloudEnabled ? (.cloud, .unavailable) : (.none(.disabled), .disabled)
}

// MARK: - Model Report Card (OPS-03, contract C6)

public struct ReportCardRow: Sendable, Equatable, Identifiable {
    public let backend: String
    public let model: String
    /// nil when not measured yet: the app never shows a number it doesn't have.
    public let agreement: Double?
    public let unsafeErrorRate: Double?
    public let unknownRate: Double?
    public let n: Int?
    public let measuredAt: String?
    public let note: String?
    public var id: String { backend }
    public var measured: Bool { agreement != nil }
}

public struct ReportCard: Sendable, Equatable {
    public let generatedAt: String?
    public let benchmark: String
    public let benchmarkSize: Int
    public let rows: [ReportCardRow]
    /// This platform's row first.
    public static let order = ["apple-foundation-models", "cloud-judge", "rules-only", "gemini-nano-android", "gemini-nano-web"]
}

/// eval/results/report-card.json. A row marked measured but missing a number counts as not measured.
public func parseReportCard(_ json: JSONValue?) -> ReportCard? {
    guard let j = json, let rows = j["rows"]?.arrayValue else { return nil }
    func rate(_ v: JSONValue?) -> Double? { v?.finiteNumber.flatMap { (0...1).contains($0) ? $0 : nil } }
    let parsed: [ReportCardRow] = rows.compactMap { r in
        guard let backend = r["backend"]?.stringValue else { return nil }
        let measured = r["status"]?.stringValue == "measured"
        let a = measured ? rate(r["agreement"]) : nil
        return ReportCardRow(backend: backend, model: r["model"]?.stringValue ?? "", agreement: a,
                             unsafeErrorRate: a == nil ? nil : rate(r["unsafeErrorRate"]), unknownRate: a == nil ? nil : rate(r["unknownRate"]),
                             n: a == nil ? nil : r["n"]?.finiteNumber.map { Int($0) }, measuredAt: a == nil ? nil : r["measuredAt"]?.stringValue,
                             note: r["note"]?.stringValue)
    }.sorted { (ReportCard.order.firstIndex(of: $0.backend) ?? 99) < (ReportCard.order.firstIndex(of: $1.backend) ?? 99) }
    return ReportCard(generatedAt: j["generatedAt"]?.stringValue, benchmark: j["benchmark"]?.stringValue ?? "",
                      benchmarkSize: Int(j["benchmarkSize"]?.finiteNumber ?? 0), rows: parsed)
}
