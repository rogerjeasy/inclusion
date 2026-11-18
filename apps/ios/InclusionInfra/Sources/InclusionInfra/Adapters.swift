// The ports that reach Firebase, each through the egress module (mirror the web's infra and the
// Android :infra module): brief relay, problem reports, Remote Config, content-free telemetry and
// impact counters, the Criteria Pressure Map and the trial-list topic.
import Foundation
import InclusionApplication
import InclusionDomain

// MARK: - Brief relay (CARE-02/03) and reports (OPS-02)

public final class FirestoreRelay: BriefRelayPort, @unchecked Sendable {
    private let egress: Egress
    init(egress: Egress) { self.egress = egress }

    public func share(_ brief: InclusionDomain.JSONValue, ttlDays: Int) async throws -> SealedBriefRef {
        let id = Sealing.b64url(Sealing.random(16))
        let key = Sealing.random(32)
        let (ct, iv) = try Sealing.seal(key: key, Data(JSONText.write(brief).utf8), aad: "brief:\(id)")
        let expires = Date().addingTimeInterval(Double(ttlDays) * 86_400 - 60)
        try await egress.uploadBrief(id: id, Sealed([UInt8](ct)), iv: iv, expiresAt: expires)
        return SealedBriefRef(id: id, key: Sealing.b64url(key), expiresAt: ISO8601DateFormatter().string(from: expires))
    }

    public func answers(id: String, key: String) async throws -> [InclusionDomain.JSONValue] {
        guard let k = Sealing.fromB64url(key) else { return [] }
        // Not encrypted with this brief's key: ignored.
        return try await egress.briefAnswers(id: id).compactMap { (try? Sealing.unseal(key: k, ct: $0.ct, iv: $0.iv, aad: "answer:\(id)")).flatMap(JSONText.read) }
    }
}

public final class FirestoreReports: ReportsPort, @unchecked Sendable {
    private let egress: Egress
    init(egress: Egress) { self.egress = egress }
    public func send(nctId: String, category: ReportCategory, comment: String?) async throws {
        var doc = ["nctId": nctId, "category": category.rawValue]
        if let c = comment?.trimmingCharacters(in: .whitespacesAndNewlines), !c.isEmpty { doc["comment"] = String(c.prefix(500)) }
        try await egress.reportProblem(Public(doc))
    }
}

// MARK: - Remote Config (OPS-05)

public final class RemoteConfigAdapter: ConfigPort, @unchecked Sendable {
    private let egress: Egress
    init(egress: Egress) { self.egress = egress }
    public func settings() -> RemoteSettings { egress.remoteSettings() }
    public func refresh() async { await egress.fetchRemoteConfig() }
}

// MARK: - Telemetry and impact counters (PRV-13, ECO-04)

public final class FunctionsTelemetry: TelemetryPort, @unchecked Sendable {
    private let egress: Egress
    init(egress: Egress) { self.egress = egress }

    public func routing(_ e: RoutingEvent) async {
        try? await egress.call("routingTelemetry", e, fields: e.fields, purpose: .ROUTING_TELEMETRY, dataClass: .PUBLIC, carriesPatientData: false)
    }

    public func impact(_ e: ImpactEvent) async {
        try? await egress.call("impactCount", e, fields: ["event": .string(e.rawValue)], purpose: .IMPACT_COUNT, dataClass: .PUBLIC, carriesPatientData: false)
    }
}

// MARK: - Criteria Pressure Map (ECO-02)

public final class FunctionsPressure: PressurePort, @unchecked Sendable {
    private let egress: Egress
    init(egress: Egress) { self.egress = egress }

    /// One category the application already randomized on the device (local differential privacy).
    public func send(_ c: PressureCategory) async -> PressureSendResult {
        do {
            try await egress.call("pressureReport", c, fields: ["category": .string(c.rawValue), "method": .string(PRESSURE_METHOD)],
                                  purpose: .PRESSURE_REPORT, dataClass: .DEIDENTIFIED, carriesPatientData: true)
            return .SENT
        } catch {
            return "\(error)".localizedCaseInsensitiveContains("resource") ? .TOO_SOON : .FAILED
        }
    }

    public func totals() async -> [String: Int]? { await egress.pressureTotals(method: PRESSURE_METHOD) }
}

// MARK: - Amendment Watch topic (TRI-06)

/// The one Cloud Messaging topic every device shares. Subscribing waits for the APNs token; the
/// FCM token is never created while the watch is off (auto-init is off in Info.plist).
public actor MessagingPush: PushPort {
    public static let topic = "bundle-oncology-us"
    private let egress: Egress
    private var wanted: Bool?
    private var applied: Bool?
    private var hasToken = false

    init(egress: Egress) { self.egress = egress }

    public func setSubscribed(_ on: Bool) async {
        wanted = on
        if hasToken { await apply() }
    }

    /// From the app delegate, once iOS hands over the APNs token.
    public func didRegister(apnsToken: Data) async {
        egress.setAPNsToken(apnsToken)
        hasToken = true
        await apply()
    }

    private func apply() async {
        guard let want = wanted, want != applied else { return }
        do {
            try await egress.setTopic(Self.topic, subscribed: want)
            applied = want
        } catch {}
    }
}
