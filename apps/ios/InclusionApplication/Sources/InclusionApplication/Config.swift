// Remote Config controls (OPS-05, contract C4): kill switches per feature, judge sizes and timeout,
// the prompt version and the minimum app version. In-code defaults are identical to
// firebase/remoteconfig.template.json, so the app behaves the same offline and before the first
// fetch. Every value is range-checked here; a bad value falls back to its default.
import Foundation
import InclusionDomain

public struct RemoteSettings: Sendable, Equatable {
    public var cloudBackupEnabled = true
    public var featureReportSnap = true
    public var featureLensModel = true
    public var featureInterviewModel = true
    public var featureTrialQa = true
    public var featureShareLink = true
    public var featurePressureMap = true
    public var featureImpactCounters = true
    public var telemetryEnabledDefault = false
    public var shortlistSize = 30
    public var judgeBatchSize = 5
    public var judgeTimeoutMs = 8000
    public var judgePromptVersion = "judge-1"
    public var judgeCloudModel = "gemini-3.5-flash-lite"
    public var minAppVersionIos = "0.0.0"

    public init() {}

    public static let defaults = RemoteSettings()

    /// The template's keys with their defaults, as Remote Config expects them (`setDefaults`).
    public static let defaultValues: [String: Sendable] = {
        let d = RemoteSettings.defaults
        return [
            "cloud_backup_enabled": d.cloudBackupEnabled, "feature_report_snap": d.featureReportSnap,
            "feature_lens_model": d.featureLensModel, "feature_interview_model": d.featureInterviewModel,
            "feature_trial_qa": d.featureTrialQa, "feature_share_link": d.featureShareLink,
            "feature_pressure_map": d.featurePressureMap, "feature_impact_counters": d.featureImpactCounters,
            "telemetry_enabled_default": d.telemetryEnabledDefault, "shortlist_size": d.shortlistSize,
            "judge_batch_size": d.judgeBatchSize, "judge_timeout_ms": d.judgeTimeoutMs,
            "judge_prompt_version": d.judgePromptVersion, "judge_cloud_model": d.judgeCloudModel,
            "min_app_version_ios": d.minAppVersionIos,
        ]
    }()

    /// Reads every key through the given accessors (nil = not set), checking each against its range.
    public static func read(bool: (String) -> Bool?, number: (String) -> Double?, string: (String) -> String?) -> RemoteSettings {
        var s = RemoteSettings()
        func flag(_ k: String, _ d: Bool) -> Bool { bool(k) ?? d }
        func int(_ k: String, _ d: Int, _ range: ClosedRange<Int>) -> Int {
            guard let n = number(k), n.isFinite, n.rounded() == n, range.contains(Int(n)) else { return d }
            return Int(n)
        }
        func text(_ k: String, _ d: String, _ pattern: String) -> String {
            guard let v = string(k), v.range(of: pattern, options: .regularExpression) != nil else { return d }
            return v
        }
        s.cloudBackupEnabled = flag("cloud_backup_enabled", s.cloudBackupEnabled)
        s.featureReportSnap = flag("feature_report_snap", s.featureReportSnap)
        s.featureLensModel = flag("feature_lens_model", s.featureLensModel)
        s.featureInterviewModel = flag("feature_interview_model", s.featureInterviewModel)
        s.featureTrialQa = flag("feature_trial_qa", s.featureTrialQa)
        s.featureShareLink = flag("feature_share_link", s.featureShareLink)
        s.featurePressureMap = flag("feature_pressure_map", s.featurePressureMap)
        s.featureImpactCounters = flag("feature_impact_counters", s.featureImpactCounters)
        s.telemetryEnabledDefault = flag("telemetry_enabled_default", s.telemetryEnabledDefault)
        s.shortlistSize = int("shortlist_size", s.shortlistSize, 1...200)
        s.judgeBatchSize = int("judge_batch_size", s.judgeBatchSize, 1...maxBatchSize)
        s.judgeTimeoutMs = int("judge_timeout_ms", s.judgeTimeoutMs, 1000...60_000)
        s.judgePromptVersion = text("judge_prompt_version", s.judgePromptVersion, "^[a-z0-9-]{1,32}$")
        s.judgeCloudModel = text("judge_cloud_model", s.judgeCloudModel, "^[a-z0-9.-]{3,64}$")
        s.minAppVersionIos = text("min_app_version_ios", s.minAppVersionIos, #"^\d+(\.\d+){0,3}$"#)
        return s
    }
}

/// The judge prompt variants this build knows. An unknown version (a staged rollout this build
/// predates) runs the one it knows best, never a guess.
public enum JudgePromptVariant: String, Sendable, CaseIterable {
    case judge1 = "judge-1"
    public static func of(_ version: String) -> JudgePromptVariant { JudgePromptVariant(rawValue: version) ?? .judge1 }
}

/// Whether `current` (e.g. "1.4.2") is below `minimum`: the blocking "Please update" screen.
/// Missing parts count as zero; anything unparsable never blocks.
public func isUpdateRequired(current: String, minimum: String) -> Bool {
    func parts(_ v: String) -> [Int]? {
        let p = v.split(separator: ".", omittingEmptySubsequences: false).map { Int($0) }
        return p.allSatisfy { $0 != nil } && !p.isEmpty ? p.map { $0! } : nil
    }
    guard let c = parts(current), let m = parts(minimum) else { return false }
    for i in 0..<max(c.count, m.count) {
        let a = i < c.count ? c[i] : 0, b = i < m.count ? m[i] : 0
        if a != b { return a < b }
    }
    return false
}
