// What Hearth reads from the patient workspace (kept here so PatientController stays untouched):
// which workspace is open, what an owner shares (facts as the engine reads them, the possible
// results, the last screening's counts), and the demo pack's verdicts for the simulated laptop.
import Foundation
import InclusionDomain
import InclusionRecords

/// What the owner's device shares with caregivers, compared as a whole so a change re-shares.
public struct HearthShareInput: Sendable, Equatable {
    public let facts: Facts
    public let results: [String: String]
    public let screening: HearthScreening?
}

extension PatientController {
    /// Changes on every session change, profile switch and wipe, and when the workspace opens.
    public var hearthWorkspace: Int { generation * 2 + (ready ? 1 : 0) }

    public func hearthShareInput(_ rung: (ScreeningRecord) -> JudgeRung) -> HearthShareInput {
        let trials = insights?.results.trials ?? []
        var results: [String: String] = [:]
        for t in trials where t.group != .notAMatch { results[t.nctId] = t.group.rawValue }
        let screening = state.lastScreening.flatMap { r -> HearthScreening? in
            guard let at = hearthInstant(r.at) else { return nil }
            return HearthScreening(at: at, trials: r.trials, possible: trials.filter { $0.group == .possibleMatch }.count,
                                   conversation: trials.filter { $0.group == .needsConversation }.count, unknown: r.unknown, rung: rung(r))
        }
        return HearthShareInput(facts: engineFacts(state.facts), results: results, screening: screening)
    }

    /// The demo pack's verdicts for this synthetic patient (what the simulated laptop answers with).
    public func hearthDemoVerdicts() async -> Verdicts {
        guard isDemo, let version = bundleVersion else { return [:] }
        let pack = parseDemoPack(await services.trials.demoPack(version))
        return packVerdicts(pack, sampleId: state.sampleId, facts: engineFacts(state.facts), bundleVersion: version, nowIso: services.clock.nowIso(), today: today) ?? [:]
    }
}
