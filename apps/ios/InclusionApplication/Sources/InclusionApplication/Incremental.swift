// Incremental re-screening (MAT-11): new records, an edited fact, a new verdict or a new bundle
// re-checks only the trials whose inputs changed. A trial's outcome depends only on the trial, the
// facts its rules and questions read, its own verdicts, the profile and the date (`screenOne`), and
// ranking is the same shared step as a full screening (`assemble`), so the result is identical to
// `screen` by construction; IncrementalTests proves it on random edits.
import Foundation
import InclusionDomain

public final class IncrementalScreener {
    private struct Entry {
        let program: CriteriaProgram
        let facts: Facts
        let verdicts: Verdicts
        let outcome: TrialScreening
    }

    private var cache: [String: Entry] = [:]
    private var reads: [String: (program: CriteriaProgram, ids: Set<String>)] = [:]
    private var context: (now: String, profile: LocationProfile?)?
    /// How the last run went: trials reused from the cache and trials screened again.
    public private(set) var reused = 0
    public private(set) var screened = 0

    public init() {}

    public func reset() { cache = [:]; reads = [:]; context = nil }

    public func screen(_ input: ScreenInput) throws(EngineInputError) -> ScreeningResults {
        let now = try requireDate(input.now)
        let profile = try checkedProfile(input.profile)
        if let c = context, c.now != input.now || c.profile != input.profile { cache = [:] }
        context = (input.now, input.profile)
        var next: [String: Entry] = [:]
        var reusedNow = 0, screenedNow = 0
        let results = try assemble(input) { trial in
            let ids: Set<String>
            if let r = reads[trial.nctId], r.program == trial { ids = r.ids } else {
                ids = factsReadBy(trial)
                reads[trial.nctId] = (trial, ids)
            }
            let facts = input.facts.filter { ids.contains($0.key) }
            var verdicts: Verdicts = [:]
            for q in trial.soft { if let v = input.verdicts[q.qhash] { verdicts[q.qhash] = v } }
            if let e = cache[trial.nctId], e.program == trial, e.facts == facts, e.verdicts == verdicts {
                reusedNow += 1
                next[trial.nctId] = e
                return e.outcome
            }
            screenedNow += 1
            let outcome = screenOne(trial, facts, verdicts, profile, now)
            next[trial.nctId] = Entry(program: trial, facts: facts, verdicts: verdicts, outcome: outcome)
            return outcome
        }
        cache = next
        reads = reads.filter { next[$0.key] != nil }
        reused = reusedNow
        screened = screenedNow
        return results
    }
}
