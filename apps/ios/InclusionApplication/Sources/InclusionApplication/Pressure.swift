// Criteria Pressure Map (ECO-02): which kinds of eligibility rule most often shut real patients out,
// without collecting anything about any patient. A port of packages/schema/src/pressure.ts (the
// method, shared with Cloud Functions) and apps/web/src/application/patient/pressure.ts (the
// patient side); keep them in step. Local differential privacy: k-ary randomized response, the
// answer for a true category drawn once and kept (permanent randomized response, as in RAPPOR).
import Foundation
import InclusionDomain

public enum PressureCategory: String, Sendable, CaseIterable, EgressPayload {
    case PRIOR_TREATMENT, TIME_SINCE_TREATMENT, BRAIN_METASTASES, PERFORMANCE_STATUS, BLOOD_COUNTS
    case ORGAN_FUNCTION, BIOMARKER, STAGE_OR_TYPE, OTHER_CONDITIONS, AGE_OR_SEX
}

/// ε = ln 4: each report is the truth with probability ≈ 0.31.
public let PRESSURE_EPSILON = log(4.0)
public let PRESSURE_MIN_REPORTS = 50
public let PRESSURE_MIN_ESTIMATE = 10.0
public let PRESSURE_REPORT_INTERVAL_DAYS = 7
public let PRESSURE_METHOD = "rr-k10-ln4-v1"

private let K = Double(PressureCategory.allCases.count)

public func truthProbability(_ epsilon: Double = PRESSURE_EPSILON) -> Double {
    let e = exp(epsilon)
    return e / (e + K - 1)
}

private let FACT_CATEGORY: [String: PressureCategory] = [
    "prior_therapy_classes": .PRIOR_TREATMENT, "prior_lines_metastatic": .PRIOR_TREATMENT, "prior_radiation": .PRIOR_TREATMENT,
    "last_systemic_therapy_date": .TIME_SINCE_TREATMENT, "last_chemotherapy_date": .TIME_SINCE_TREATMENT, "last_radiation_date": .TIME_SINCE_TREATMENT,
    "brain_mets_status": .BRAIN_METASTASES, "ecog": .PERFORMANCE_STATUS,
    "anc": .BLOOD_COUNTS, "platelets": .BLOOD_COUNTS, "hemoglobin": .BLOOD_COUNTS,
    "lvef_percent": .ORGAN_FUNCTION, "creatinine_clearance": .ORGAN_FUNCTION, "estimated_gfr": .ORGAN_FUNCTION,
    "bilirubin_x_uln": .ORGAN_FUNCTION, "ast_x_uln": .ORGAN_FUNCTION, "alt_x_uln": .ORGAN_FUNCTION,
    "er_status": .BIOMARKER, "pr_status": .BIOMARKER, "her2_status": .BIOMARKER, "germline_brca": .BIOMARKER,
    "pik3ca_status": .BIOMARKER, "esr1_status": .BIOMARKER, "egfr_status": .BIOMARKER, "alk_status": .BIOMARKER,
    "ros1_status": .BIOMARKER, "kras_g12c_status": .BIOMARKER, "braf_v600e_status": .BIOMARKER, "met_exon14_status": .BIOMARKER,
    "ret_status": .BIOMARKER, "ntrk_status": .BIOMARKER, "erbb2_status": .BIOMARKER, "pdl1_tps_percent": .BIOMARKER,
    "primary_cancer": .STAGE_OR_TYPE, "histology": .STAGE_OR_TYPE, "stage": .STAGE_OR_TYPE, "metastatic_sites": .STAGE_OR_TYPE,
    "measurable_disease": .STAGE_OR_TYPE, "diagnosis_date": .STAGE_OR_TYPE,
    "conditions": .OTHER_CONDITIONS, "allergies": .OTHER_CONDITIONS, "pregnancy_status": .OTHER_CONDITIONS,
    "age_years": .AGE_OR_SEX, "sex_at_birth": .AGE_OR_SEX,
]

public func factCategory(_ factId: String) -> PressureCategory? { FACT_CATEGORY[factId] }

/// The category that blocked the most trials (a trial counts once per category; ties by list order).
public func topBlocker(_ failedFactsPerTrial: [[String]]) -> PressureCategory? {
    var counts: [PressureCategory: Int] = [:]
    for facts in failedFactsPerTrial { for c in Set(facts.compactMap(factCategory)) { counts[c, default: 0] += 1 } }
    var best: PressureCategory?
    for c in PressureCategory.allCases {
        let n = counts[c] ?? 0
        if n > 0 && (best == nil || n > counts[best!]!) { best = c }
    }
    return best
}

/// k-ary randomized response; `random` gives [0, 1) (a CSPRNG on the device, fixed in tests).
public func randomize(_ truth: PressureCategory, _ random: () -> Double, epsilon: Double = PRESSURE_EPSILON) -> PressureCategory {
    if random() < truthProbability(epsilon) { return truth }
    let others = PressureCategory.allCases.filter { $0 != truth }
    return others[min(others.count - 1, Int(random() * Double(others.count)))]
}

/// The kind of rule that blocked the most trials in this screening, or nil.
public func screeningBlocker(_ results: ScreeningResults) -> PressureCategory? {
    topBlocker(results.trials.filter { $0.group == .notAMatch }.map { $0.criteria.filter { $0.outcome == .fail }.flatMap(\.facts) })
}

public func pressureDue(optedIn: Bool, lastSentAt: String?, isDemo: Bool, now: Date) -> Bool {
    if !optedIn || isDemo { return false }
    guard let lastSentAt else { return true }
    guard let last = iso(lastSentAt) else { return true }
    return now.timeIntervalSince(last) >= Double(PRESSURE_REPORT_INTERVAL_DAYS) * 86_400
}

/// What to send, and the memo to keep (encrypted, in the vault): the same answer every time a true
/// category is the blocker again, so weekly reports don't add up.
public func pressureReport(_ results: ScreeningResults, _ random: () -> Double, memo: [String: String] = [:]) -> (send: PressureCategory, memo: [String: String])? {
    guard let truth = screeningBlocker(results) else { return nil }
    let send = memo[truth.rawValue].flatMap(PressureCategory.init(rawValue:)) ?? randomize(truth, random)
    var next = memo
    next[truth.rawValue] = send.rawValue
    return (send, next)
}

public struct PressureEstimate: Sendable, Equatable { public let category: PressureCategory; public let share: Double; public let estimate: Int }
public struct PressureMap: Sendable, Equatable { public let reports: Int; public let enough: Bool; public let categories: [PressureEstimate]; public let suppressed: Int }

/// Debiases raw totals into estimates, with suppression of small numbers.
public func estimatePressure(_ counts: [String: Int], epsilon: Double = PRESSURE_EPSILON) -> PressureMap {
    let raw = PressureCategory.allCases.map { max(0, counts[$0.rawValue] ?? 0) }
    let n = raw.reduce(0, +)
    if n < PRESSURE_MIN_REPORTS { return PressureMap(reports: n, enough: false, categories: [], suppressed: 0) }
    let p = truthProbability(epsilon), q = (1 - p) / (K - 1)
    let est = raw.map { max(0, (Double($0) - Double(n) * q) / (p - q)) }
    let total = est.reduce(0, +) == 0 ? 1 : est.reduce(0, +)
    var shown: [PressureEstimate] = []
    var suppressed = 0
    for (i, c) in PressureCategory.allCases.enumerated() {
        if est[i] < PRESSURE_MIN_ESTIMATE { suppressed += 1; continue }
        shown.append(PressureEstimate(category: c, share: est[i] / total, estimate: Int(est[i].rounded())))
    }
    shown.sort { $0.estimate != $1.estimate ? $0.estimate > $1.estimate : $0.category.rawValue < $1.category.rawValue }
    return PressureMap(reports: n, enough: true, categories: shown, suppressed: suppressed)
}
