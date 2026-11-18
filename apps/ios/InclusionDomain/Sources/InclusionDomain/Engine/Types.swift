// Engine types. They mirror apps/web/src/domain/engine/types.ts (criteria-program-1,
// predicates-1, facts-onc-1); the conformance vectors keep the TypeScript, Kotlin and Swift
// engines identical (ADR-02).

// MARK: - Facts (facts-onc-1)

/// A scalar value. Equality follows JavaScript `===`: 1 == 1.0, a number never equals a string,
/// and strings compare by code units.
public enum Scalar: Sendable, Hashable {
    case string(String)
    case number(Double)
    case bool(Bool)

    public static func == (a: Scalar, b: Scalar) -> Bool {
        switch (a, b) {
        case (.string(let x), .string(let y)): return ordinalEquals(x, y)
        case (.number(let x), .number(let y)): return x == y
        case (.bool(let x), .bool(let y)): return x == y
        default: return false
        }
    }

    public func hash(into hasher: inout Hasher) {
        switch self {
        case .string(let s): hasher.combine(0); hasher.combine(Array(s.utf8))
        case .number(let n): hasher.combine(1); hasher.combine(n == 0 ? 0 : n)
        case .bool(let b): hasher.combine(2); hasher.combine(b)
        }
    }

    /// A JSON string, boolean or finite number (the TypeScript `isScalar`).
    init?(json: JSONValue) {
        switch json {
        case .string(let s): self = .string(s)
        case .bool(let b): self = .bool(b)
        case .number(let n) where n.isFinite: self = .number(n)
        default: return nil
        }
    }
}

/// One confirmed fact. Only confirmed facts reach the engine; a fact that is not known is absent.
/// `value` stays raw JSON so that an ill-typed value resolves as FACT_INVALID, as in TypeScript.
public struct FactInput: Sendable, Equatable {
    public var value: JSONValue
    /// Required for facts with `maxAgeMonths`. A non-string is treated as missing.
    public var observedAt: String?
    /// Set facts: the patient confirmed the list is complete (only JSON `true` counts).
    public var complete: Bool
    /// One of the fact's closed-list qualifiers, shown in the de-identified summary.
    public var qualifier: String?

    public init(value: JSONValue, observedAt: String? = nil, complete: Bool = false, qualifier: String? = nil) {
        self.value = value
        self.observedAt = observedAt
        self.complete = complete
        self.qualifier = qualifier
    }

    /// Reads one entry of a facts object. JSON objects (and arrays, which JavaScript also treats
    /// as objects) become an input; anything else is absent, which resolves as FACT_MISSING.
    public init?(json: JSONValue) {
        switch json {
        case .object(let o):
            self.init(
                value: o["value"] ?? .null,
                observedAt: o["observedAt"]?.stringValue,
                complete: o["complete"] == .bool(true),
                qualifier: o["qualifier"]?.stringValue)
        case .array:
            self.init(value: .null)
        default:
            return nil
        }
    }
}

extension FactInput: Decodable {
    public init(from decoder: any Decoder) throws {
        let json = try JSONValue(from: decoder)
        guard let input = FactInput(json: json) else {
            throw DecodingError.typeMismatch(
                FactInput.self, .init(codingPath: decoder.codingPath, debugDescription: "a fact must be an object"))
        }
        self = input
    }
}

/// Confirmed facts, keyed by facts-onc-1 ID.
public typealias Facts = [String: FactInput]

/// Reads a facts object; entries that are not objects are dropped (they would be FACT_MISSING).
public func factsFromJSON(_ object: [String: JSONValue]) -> Facts {
    var facts: Facts = [:]
    for (id, v) in object {
        if let input = FactInput(json: v) { facts[id] = input }
    }
    return facts
}

// MARK: - Criteria program (criteria-program-1)

public enum CriterionKind: String, Sendable, Codable {
    case inclusion = "INCLUSION"
    case exclusion = "EXCLUSION"
}

/// A hard criterion: an evaluable predicate with its metadata.
public struct HardCriterion: Sendable, Equatable {
    public let id: String
    public let kind: CriterionKind
    /// False only when the program says `"key": false`.
    public let key: Bool
    public let span: String
    /// A re-measured lab: always non-key, and a near miss when it is the only failure.
    public let rescreened: Bool
    public let predicate: CriteriaPredicate

    public init(
        id: String, kind: CriterionKind, key: Bool = true, span: String, rescreened: Bool = false,
        predicate: CriteriaPredicate
    ) {
        self.id = id
        self.kind = kind
        self.key = key
        self.span = span
        self.rescreened = rescreened
        self.predicate = predicate
    }
}

extension HardCriterion: Decodable {
    private enum CodingKeys: String, CodingKey { case id, kind, key, span, rescreened }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let key = try? c.decodeIfPresent(JSONValue.self, forKey: .key)
        let rescreened = try? c.decodeIfPresent(JSONValue.self, forKey: .rescreened)
        self.init(
            id: try c.decode(String.self, forKey: .id),
            kind: try c.decode(CriterionKind.self, forKey: .kind),
            key: key != .bool(false),
            span: try c.decode(String.self, forKey: .span),
            rescreened: rescreened == .bool(true),
            // The criterion object is itself the predicate (op, fact, value or args).
            predicate: CriteriaPredicate(json: try JSONValue(from: decoder)))
    }
}

/// A soft question, judged by the model from the de-identified summary.
public struct SoftQuestion: Sendable, Equatable {
    public let id: String
    public let kind: CriterionKind
    /// False only when the program says `"key": false`.
    public let key: Bool
    public let span: String
    public let question: String
    public let plainQuestion: String
    public let facts: [String]
    public let qhash: String

    public init(
        id: String, kind: CriterionKind, key: Bool = true, span: String, question: String,
        plainQuestion: String, facts: [String], qhash: String
    ) {
        self.id = id
        self.kind = kind
        self.key = key
        self.span = span
        self.question = question
        self.plainQuestion = plainQuestion
        self.facts = facts
        self.qhash = qhash
    }
}

extension SoftQuestion: Decodable {
    private enum CodingKeys: String, CodingKey { case id, kind, key, span, question, plainQuestion, facts, qhash }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let key = try? c.decodeIfPresent(JSONValue.self, forKey: .key)
        self.init(
            id: try c.decode(String.self, forKey: .id),
            kind: try c.decode(CriterionKind.self, forKey: .kind),
            key: key != .bool(false),
            span: try c.decode(String.self, forKey: .span),
            question: try c.decode(String.self, forKey: .question),
            plainQuestion: try c.decode(String.self, forKey: .plainQuestion),
            facts: try c.decode([String].self, forKey: .facts),
            qhash: try c.decode(String.self, forKey: .qhash))
    }
}

public struct SiteStatus: RawRepresentable, Sendable, Hashable, Codable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }

    public static let recruiting = SiteStatus(rawValue: "RECRUITING")
    public static let notYetRecruiting = SiteStatus(rawValue: "NOT_YET_RECRUITING")
    public static let activeNotRecruiting = SiteStatus(rawValue: "ACTIVE_NOT_RECRUITING")
    public static let enrollingByInvitation = SiteStatus(rawValue: "ENROLLING_BY_INVITATION")
    public static let completed = SiteStatus(rawValue: "COMPLETED")
    public static let suspended = SiteStatus(rawValue: "SUSPENDED")
    public static let terminated = SiteStatus(rawValue: "TERMINATED")
    public static let withdrawn = SiteStatus(rawValue: "WITHDRAWN")

    var isRecruiting: Bool { ordinalEquals(rawValue, "RECRUITING") }
}

public struct SiteContact: Sendable, Equatable, Codable {
    public let name: String?
    public let phone: String?
    public let email: String?
}

public struct Site: Sendable, Equatable {
    public let facility: String
    public let city: String
    public let state: String?
    public let zip: String?
    public let country: String
    /// Nil when the program's value is not a number: such a site is never in range.
    public let lat: Double?
    public let lon: Double?
    public let status: SiteStatus
    public let contact: SiteContact?

    public init(
        facility: String, city: String, state: String? = nil, zip: String? = nil, country: String,
        lat: Double?, lon: Double?, status: SiteStatus, contact: SiteContact? = nil
    ) {
        self.facility = facility
        self.city = city
        self.state = state
        self.zip = zip
        self.country = country
        self.lat = lat
        self.lon = lon
        self.status = status
        self.contact = contact
    }
}

extension Site: Decodable {
    private enum CodingKeys: String, CodingKey { case facility, city, state, zip, country, lat, lon, status, contact }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            facility: try c.decode(String.self, forKey: .facility),
            city: try c.decode(String.self, forKey: .city),
            state: try c.decodeIfPresent(String.self, forKey: .state),
            zip: try c.decodeIfPresent(String.self, forKey: .zip),
            country: try c.decode(String.self, forKey: .country),
            lat: (try? c.decodeIfPresent(JSONValue.self, forKey: .lat))??.finiteNumber,
            lon: (try? c.decodeIfPresent(JSONValue.self, forKey: .lon))??.finiteNumber,
            status: try c.decode(SiteStatus.self, forKey: .status),
            contact: try c.decodeIfPresent(SiteContact.self, forKey: .contact))
    }
}

public struct Phase: RawRepresentable, Sendable, Hashable, Codable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }

    public static let earlyPhase1 = Phase(rawValue: "EARLY_PHASE1")
    public static let phase1 = Phase(rawValue: "PHASE1")
    public static let phase2 = Phase(rawValue: "PHASE2")
    public static let phase3 = Phase(rawValue: "PHASE3")
    public static let phase4 = Phase(rawValue: "PHASE4")
    public static let notApplicable = Phase(rawValue: "NA")
}

public struct BurdenItem: Sendable, Equatable, Codable {
    public let item: String
    public let value: String
    public let span: String
}

/// One rule that changed between two published versions of a trial (Amendment Watch, TRI-06).
public struct RuleChange: Sendable, Equatable, Codable {
    public enum Kind: String, Sendable, Codable { case added = "ADDED", removed = "REMOVED", changed = "CHANGED" }
    public enum Rule: String, Sendable, Codable { case hard = "HARD", soft = "SOFT" }
    public let criterionId: String
    public let kind: Kind
    public let rule: Rule?
    /// Registry wording before the amendment (absent for ADDED).
    public let before: String?
    /// Registry wording after the amendment (absent for REMOVED).
    public let after: String?

    public init(criterionId: String, kind: Kind, rule: Rule? = nil, before: String? = nil, after: String? = nil) {
        self.criterionId = criterionId
        self.kind = kind
        self.rule = rule
        self.before = before
        self.after = after
    }
}

/// How a program differs from the previous published version of the same trial.
public struct ProgramDiff: Sendable, Equatable, Codable {
    public let fromVersion: Int
    public let changed: [String]
    /// Registry lastUpdated of the new version (YYYY-MM-DD).
    public let changedOn: String?
    public let changes: [RuleChange]?
    /// Recruiting sites added or reopened since the previous version.
    public let sitesChanged: Int?

    public init(fromVersion: Int, changed: [String], changedOn: String? = nil, changes: [RuleChange]? = nil, sitesChanged: Int? = nil) {
        self.fromVersion = fromVersion
        self.changed = changed
        self.changedOn = changedOn
        self.changes = changes
        self.sitesChanged = sitesChanged
    }
}

/// Near-duplicate trials grouped by buildBundle (TRI-08): same intervention class and condition.
public struct TrialFamily: Sendable, Equatable, Codable {
    public let id: String
    public let label: String?
    public let size: Int

    public init(id: String, label: String? = nil, size: Int) {
        self.id = id
        self.label = label
        self.size = size
    }
}

public struct ProgramReview: Sendable, Equatable, Codable {
    public let status: String
    public let doubleCompileAgreement: Double?
}

/// A compiled trial. There is no sponsor or funding field, so neither can reach the engine (I8).
public struct CriteriaProgram: Sendable, Equatable {
    public let nctId: String
    public let schemaVersion: String
    public let programVersion: String
    public let compilerVersion: String
    public let sourceHash: String
    public let scope: [String]
    public let phase: [Phase]
    /// YYYY-MM or YYYY-MM-DD; nil when absent or not a string.
    public let startDate: String?
    public let lastUpdated: String?
    public let title: String
    public let plainSummary: String
    public let sites: [Site]
    public let hard: [HardCriterion]
    public let soft: [SoftQuestion]
    public let burden: [BurdenItem]
    public let diff: ProgramDiff?
    /// Present only for a trial with at least one sibling (size ≥ 2).
    public let family: TrialFamily?
    public let review: ProgramReview

    public init(
        nctId: String, schemaVersion: String = "facts-onc-1", programVersion: String = "criteria-program-1",
        compilerVersion: String, sourceHash: String, scope: [String], phase: [Phase], startDate: String? = nil,
        lastUpdated: String? = nil, title: String, plainSummary: String, sites: [Site], hard: [HardCriterion],
        soft: [SoftQuestion], burden: [BurdenItem], diff: ProgramDiff? = nil, family: TrialFamily? = nil,
        review: ProgramReview
    ) {
        self.nctId = nctId
        self.schemaVersion = schemaVersion
        self.programVersion = programVersion
        self.compilerVersion = compilerVersion
        self.sourceHash = sourceHash
        self.scope = scope
        self.phase = phase
        self.startDate = startDate
        self.lastUpdated = lastUpdated
        self.title = title
        self.plainSummary = plainSummary
        self.sites = sites
        self.hard = hard
        self.soft = soft
        self.burden = burden
        self.diff = diff
        self.family = family
        self.review = review
    }

    /// A copy with other criteria (tests and simulations).
    public func with(nctId: String? = nil, hard: [HardCriterion]? = nil, soft: [SoftQuestion]? = nil) -> CriteriaProgram {
        CriteriaProgram(
            nctId: nctId ?? self.nctId, schemaVersion: schemaVersion, programVersion: programVersion,
            compilerVersion: compilerVersion, sourceHash: sourceHash, scope: scope, phase: phase,
            startDate: startDate, lastUpdated: lastUpdated, title: title, plainSummary: plainSummary,
            sites: sites, hard: hard ?? self.hard, soft: soft ?? self.soft, burden: burden, diff: diff,
            family: family, review: review)
    }
}

extension CriteriaProgram: Decodable {
    private enum CodingKeys: String, CodingKey {
        case nctId, schemaVersion, programVersion, compilerVersion, sourceHash, scope, phase, startDate
        case lastUpdated, title, plainSummary, sites, hard, soft, burden, diff, family, review
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            nctId: try c.decode(String.self, forKey: .nctId),
            schemaVersion: try c.decode(String.self, forKey: .schemaVersion),
            programVersion: try c.decode(String.self, forKey: .programVersion),
            compilerVersion: try c.decode(String.self, forKey: .compilerVersion),
            sourceHash: try c.decode(String.self, forKey: .sourceHash),
            scope: try c.decode([String].self, forKey: .scope),
            phase: try c.decode([Phase].self, forKey: .phase),
            startDate: (try? c.decodeIfPresent(JSONValue.self, forKey: .startDate))??.stringValue,
            lastUpdated: try c.decodeIfPresent(String.self, forKey: .lastUpdated),
            title: try c.decode(String.self, forKey: .title),
            plainSummary: try c.decode(String.self, forKey: .plainSummary),
            sites: try c.decode([Site].self, forKey: .sites),
            hard: try c.decode([HardCriterion].self, forKey: .hard),
            soft: try c.decode([SoftQuestion].self, forKey: .soft),
            burden: try c.decode([BurdenItem].self, forKey: .burden),
            diff: try c.decodeIfPresent(ProgramDiff.self, forKey: .diff),
            family: try c.decodeIfPresent(TrialFamily.self, forKey: .family),
            review: try c.decode(ProgramReview.self, forKey: .review))
    }
}

// MARK: - Inputs

public enum Verdict: String, Sendable, Codable, CaseIterable {
    case applies = "APPLIES"
    case doesNotApply = "DOES_NOT_APPLY"
    case unknown = "UNKNOWN"
}

/// Cached soft verdicts, keyed by `qhash`.
public typealias Verdicts = [String: Verdict]

/// Where the patient is willing to travel. Coordinates come from the bundled ZIP table (G9).
public struct LocationProfile: Sendable, Equatable, Codable {
    public let lat: Double
    public let lon: Double
    public let radiusKm: Double

    public init(lat: Double, lon: Double, radiusKm: Double) {
        self.lat = lat
        self.lon = lon
        self.radiusKm = radiusKm
    }
}

public struct EngineConfig: Sendable, Equatable {
    /// How many trials go to the soft-question judge per round (Remote Config `shortlist_size`).
    public let shortlistSize: Int

    public static let `default` = EngineConfig(shortlistSize: 30)
}

public struct ScreenInput: Sendable, Equatable {
    public var facts: Facts
    public var trials: [CriteriaProgram]
    /// Nil when the patient has not given a location: no distance filter or distance ranking.
    public var profile: LocationProfile?
    public var verdicts: Verdicts
    /// The day of screening, YYYY-MM-DD.
    public var now: String
    /// Overrides `EngineConfig.default.shortlistSize`; ignored unless a whole number ≥ 0.
    public var shortlistSize: Int?

    public init(
        facts: Facts, trials: [CriteriaProgram], profile: LocationProfile?, verdicts: Verdicts, now: String,
        shortlistSize: Int? = nil
    ) {
        self.facts = facts
        self.trials = trials
        self.profile = profile
        self.verdicts = verdicts
        self.now = now
        self.shortlistSize = shortlistSize
    }
}

// MARK: - Outputs

public enum Truth: String, Sendable, Codable {
    case `true` = "TRUE"
    case `false` = "FALSE"
    case unknown = "UNKNOWN"
}

public enum Outcome: String, Sendable, Codable {
    case pass = "PASS"
    case fail = "FAIL"
    case open = "OPEN"
}

public enum MatchGroup: String, Sendable, Codable {
    case possibleMatch = "POSSIBLE_MATCH"
    case needsConversation = "NEEDS_CONVERSATION"
    case notAMatch = "NOT_A_MATCH"
}

/// Why a criterion is unknown. Declaration order is the reporting order.
public enum UnknownReason: String, Sendable, Codable, CaseIterable {
    case factMissing = "FACT_MISSING"
    case factStale = "FACT_STALE"
    case factUndated = "FACT_UNDATED"
    case listIncomplete = "LIST_INCOMPLETE"
    case factInvalid = "FACT_INVALID"
    case predicateInvalid = "PREDICATE_INVALID"
    case notJudged = "NOT_JUDGED"
    case judgedUnknown = "JUDGED_UNKNOWN"
}

public enum CriterionSource: String, Sendable, Codable {
    case hard = "HARD"
    case soft = "SOFT"
}

public struct CriterionResult: Sendable, Equatable {
    public let id: String
    public let source: CriterionSource
    public let kind: CriterionKind
    public let key: Bool
    public let rescreened: Bool
    public let truth: Truth
    public let outcome: Outcome
    /// Facts the criterion reads, for the Evidence Trail (MAT-05).
    public let facts: [String]
    /// Facts whose absence, age or incompleteness made it unknown.
    public let unknownFacts: [String]
    public let unknownReasons: [UnknownReason]
    public let span: String
    /// Soft questions only.
    public let qhash: String?
}

public struct TrialResult: Sendable, Equatable {
    public let nctId: String
    public let group: MatchGroup
    public let criteria: [CriterionResult]
    /// IDs of FAIL criteria: the stated reasons for Not a match.
    public let reasons: [String]
    /// IDs of OPEN key criteria.
    public let openKey: [String]
    /// IDs of OPEN criteria that are not key.
    public let openOther: [String]
    /// Distance to the nearest recruiting site within the radius, km (2 decimals); nil without a location.
    public let distanceKm: Double?
    public let sitesInRadius: Int
    /// Index into the program's `sites` of the nearest recruiting site in range.
    public let nearestSite: Int?
    /// Some soft questions have never been judged: "Not yet checked closely" (G10).
    public let notYetChecked: Bool
}

public enum ExclusionReason: String, Sendable, Codable {
    case noRecruitingSite = "NO_RECRUITING_SITE"
    case outOfArea = "OUT_OF_AREA"
    case outOfScope = "OUT_OF_SCOPE"
}

public struct ExcludedTrial: Sendable, Equatable {
    public let nctId: String
    public let reason: ExclusionReason
}

public struct ScreeningResults: Sendable, Equatable {
    /// Possible match and Needs a conversation in ranked order, then Not a match by NCT ID.
    public let trials: [TrialResult]
    /// NCT IDs of Possible match and Needs a conversation, in ranked order.
    public let ranking: [String]
    /// Trials removed before evaluation (location, recruiting status, cancer type).
    public let excluded: [ExcludedTrial]
    /// The next trials to send to the judge: top of the ranking with unjudged soft questions.
    public let shortlist: [String]
}
