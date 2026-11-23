// The Oncologist Brief as a document (CARE-01): everything the one-page PDF shows, computed on the
// device: confirmed facts, records that disagree, possible matches with NCT IDs and their criteria
// status, the nearest recruiting site, Door Check results, Calendar dates and the ranked questions.
// The app lays it out and renders the PDF; nothing here is sent anywhere.
import Foundation
import InclusionDomain
import InclusionRecords

public struct BriefDocument: Sendable, Equatable {
    public struct Fact: Sendable, Equatable {
        public let id: String
        public let value: JSONValue
        public let qualifier: String?
        public let observedAt: String?
        public let document: DocumentKind
        public let sourceDate: String?
        public let quote: String?
    }

    public struct Disagreement: Sendable, Equatable {
        public let id: String
        /// Every value the records hold, newest first, with its source and date.
        public let values: [Candidate]
    }

    public struct Trial: Sendable, Equatable {
        public let nctId: String
        public let title: String
        public let group: MatchGroup
        public let phase: [Phase]
        public let distanceKm: Double?
        public let pass: Int, open: Int, fail: Int
        /// The registry wording of the criteria still open, at most four.
        public let openRules: [String]
        public let site: Site?
        public let recruitingSites: Int
        public let lastUpdated: String?
        public let stale: Bool
    }

    public struct CalendarLine: Sendable, Equatable { public let nctId: String; public let title: String; public let date: String }

    public let createdAt: String
    public let bundleVersion: Int?
    public let facts: [Fact]
    public let disagreements: [Disagreement]
    public let trials: [Trial]
    public let questions: [BriefQuestion]
    public let calendar: [CalendarLine]
    public let doorChecks: [DoorCheckSummary]
    /// Crossroads: the Keep-doors-open section (same JSON as the web), when the patient added it.
    public var crossroads: JSONValue? = nil
    /// Daily Pulse: the weekly Symptom Story, when check-ins were logged this week.
    public var symptomStory: SymptomStory? = nil
}

public func briefDocument(facts: FactStore, results: ScreeningResults, programs: [String: CriteriaProgram], impacts: [FactImpact],
                          calendar: [CalendarEntry], doorChecks: [DoorCheckSummary], createdAt: String, bundleVersion: Int?, today: String) -> BriefDocument {
    let order = { (id: String) in FactCatalog.def(id)?.n ?? 0 }
    let confirmed = facts.values.filter { $0.status == .CONFIRMED }.sorted { order($0.id) < order($1.id) }
    let disputed = facts.values.filter { !$0.conflicts.isEmpty }.sorted { order($0.id) < order($1.id) }
    let trials: [BriefDocument.Trial] = results.trials.filter { $0.group != .notAMatch }.prefix(15).compactMap { t in
        guard let p = programs[t.nctId] else { return nil }
        let open = Set(t.openKey + t.openOther)
        return BriefDocument.Trial(
            nctId: t.nctId, title: p.title, group: t.group, phase: p.phase, distanceKm: t.distanceKm,
            pass: t.criteria.filter { $0.outcome == .pass }.count, open: t.criteria.filter { $0.outcome == .open }.count,
            fail: t.criteria.filter { $0.outcome == .fail }.count,
            openRules: Array(t.criteria.filter { open.contains($0.id) }.prefix(4).map { String($0.span.prefix(240)) }),
            site: t.nearestSite.flatMap { $0 < p.sites.count ? p.sites[$0] : nil },
            recruitingSites: p.sites.filter { $0.status.rawValue == "RECRUITING" }.count,
            lastUpdated: p.lastUpdated, stale: isListingStale(p.lastUpdated, today: today))
    }
    return BriefDocument(
        createdAt: createdAt, bundleVersion: bundleVersion,
        facts: confirmed.map { f in
            BriefDocument.Fact(id: f.id, value: f.value, qualifier: f.candidate.qualifier, observedAt: f.candidate.observedAt,
                               document: f.source.document, sourceDate: f.source.date, quote: f.source.quote.map { String($0.prefix(200)) })
        },
        disagreements: disputed.map { BriefDocument.Disagreement(id: $0.id, values: [$0.candidate] + $0.conflicts) },
        trials: trials,
        questions: careTeamQuestions(results, impacts, known: Set(confirmed.map(\.id)), conflicts: disputed.map(\.id)),
        calendar: calendar.prefix(10).map { BriefDocument.CalendarLine(nctId: $0.nctId, title: programs[$0.nctId]?.title ?? $0.nctId, date: $0.date) },
        doorChecks: Array(doorChecks.prefix(3)))
}
