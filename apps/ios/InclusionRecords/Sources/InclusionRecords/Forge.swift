// Fact Forge (mirror apps/web/src/records/facts.ts). Only CONFIRMED facts reach the engine; a value
// the patient entered or confirmed is never overwritten by a record, only flagged.
import Foundation
import InclusionDomain

private let authoritative: Set<FactMethod> = [.PATIENT, .CARE_TEAM]
private func isSetFact(_ id: String) -> Bool { FactCatalog.def(id)?.kind == .set }

public func valueKey(_ id: String, _ v: JSONValue) -> String {
    if case .array = v { return RecordsJSON.text(.set(FactCatalog.expandSet(id, v.members))) }
    return RecordsJSON.text(v)
}

private func same(_ id: String, _ a: Candidate, _ b: Candidate) -> Bool {
    valueKey(id, a.value) == valueKey(id, b.value) && (a.qualifier ?? "") == (b.qualifier ?? "")
}

private func dateOf(_ c: Candidate) -> String { c.observedAt ?? c.source.date ?? "" }

/// Newest first; a value the patient or care team gave beats a record of the same date (stable).
private func newestFirst(_ xs: [Candidate]) -> [Candidate] {
    xs.enumerated().sorted { a, b in
        let da = dateOf(a.element), db = dateOf(b.element)
        if da != db { return da > db }
        let pa = authoritative.contains(a.element.method) ? 1 : 0, pb = authoritative.contains(b.element.method) ? 1 : 0
        return pa != pb ? pa > pb : a.offset < b.offset
    }.map(\.element)
}

private func mergeSet(_ id: String, _ cands: [Candidate]) -> Candidate {
    let sorted = newestFirst(cands)
    let members = Set(sorted.flatMap(\.value.members))
    var head = sorted[0]
    head.value = .set((FactCatalog.def(id)?.domain ?? []).filter { members.contains($0) })
    head.complete = sorted.contains { $0.complete == true }
    return head
}

public func forge(_ store: FactStore, _ candidates: [Candidate], at: String) -> FactStore {
    var order: [String] = []
    var byId: [String: [Candidate]] = [:]
    for c in candidates where FactCatalog.def(c.id) != nil {
        if byId[c.id] == nil { order.append(c.id) }
        byId[c.id, default: []].append(c)
    }
    var next = store
    for id in order {
        let cands = byId[id]!
        let existing = store[id]
        let winner = isSetFact(id) ? mergeSet(id, cands) : newestFirst(cands)[0]
        func disagreeing(_ base: Candidate, kept: [Candidate] = []) -> [Candidate] {
            let all = newestFirst((cands + kept + (existing?.conflicts ?? [])).filter { !same(id, $0, base) })
            return all.enumerated().filter { e in all.firstIndex { same(id, $0, e.element) } == e.offset }.map(\.element)
        }
        if let e = existing, e.status == .CONFIRMED, authoritative.contains(e.method) {
            var kept = e
            let c = disagreeing(e.candidate)
            if !c.isEmpty { kept.conflicts = c }
            next[id] = kept
            continue
        }
        if let e = existing, e.status == .CONFIRMED, same(id, e.candidate, winner) {
            var kept = e
            kept.candidate.source = winner.source
            kept.updatedAt = at
            next[id] = kept
            continue
        }
        // A value the patient confirmed from a record is never dropped silently: a newer record that
        // disagrees leaves the confirmed value as a conflict, for the patient to choose.
        let kept = existing.flatMap { $0.status == .CONFIRMED ? [$0.candidate] : nil } ?? []
        next[id] = ForgedFact(candidate: winner, status: .EXTRACTED, conflicts: disagreeing(winner, kept: kept), updatedAt: at)
    }
    return next
}

public func confirmFact(_ s: FactStore, _ id: String, at: String) -> FactStore {
    guard var f = s[id], f.status != .CONFIRMED else { return s }
    f.status = .CONFIRMED; f.updatedAt = at
    var n = s; n[id] = f; return n
}

public func confirmAll(_ s: FactStore, at: String) -> FactStore {
    s.mapValues { f in
        guard f.status != .CONFIRMED, f.conflicts.isEmpty else { return f }
        var c = f; c.status = .CONFIRMED; c.updatedAt = at; return c
    }
}

public func setFact(_ s: FactStore, _ id: String, _ input: FactInput, by: FactMethod, at: String, source: FactSource? = nil) -> FactStore {
    guard FactCatalog.def(id) != nil else { return s }
    var n = s
    n[id] = ForgedFact(candidate: Candidate(id: id, value: input.value, method: by,
                                            source: source ?? FactSource(document: by == .PATIENT ? .MANUAL : .CARE_TEAM, date: String(at.prefix(10))),
                                            observedAt: input.observedAt, complete: isSetFact(id) ? input.complete : nil, qualifier: input.qualifier),
                       status: .CONFIRMED, updatedAt: at)
    return n
}

/// REC-10: when records disagree, the value to suggest: the most recent biopsy (pathology report),
/// else the newest value. The person still chooses; nothing is confirmed for them.
public func suggestedValue(_ f: ForgedFact) -> Candidate {
    let all = newestFirst([f.candidate] + f.conflicts)
    return all.first { $0.source.document == .PATHOLOGY_REPORT } ?? all[0]
}

public func resolveConflict(_ s: FactStore, _ id: String, _ choice: Candidate, at: String) -> FactStore {
    guard s[id] != nil else { return s }
    var n = s; n[id] = ForgedFact(candidate: choice, status: .CONFIRMED, updatedAt: at); return n
}

public func removeFact(_ s: FactStore, _ id: String) -> FactStore { var n = s; n[id] = nil; return n }

public func engineFacts(_ s: FactStore) -> Facts {
    s.filter { $0.value.status == .CONFIRMED }.mapValues {
        FactInput(value: $0.value, observedAt: $0.candidate.observedAt, complete: $0.candidate.complete == true, qualifier: $0.candidate.qualifier)
    }
}

public struct FactCounts: Sendable, Equatable { public let confirmed, toReview, conflicts, total: Int }

public func countFacts(_ s: FactStore) -> FactCounts {
    FactCounts(confirmed: s.values.filter { $0.status == .CONFIRMED }.count, toReview: s.values.filter { $0.status == .EXTRACTED }.count,
               conflicts: s.values.filter { !$0.conflicts.isEmpty }.count, total: s.count)
}

/// Every fact ID in summary-line order, grouped by the schema's area.
public func factAreas() -> [(area: String, ids: [String])] {
    var out: [(area: String, ids: [String])] = []
    for d in FactCatalog.ordered {
        if let i = out.firstIndex(where: { $0.area == d.area }) { out[i].ids.append(d.id) } else { out.append((d.area, [d.id])) }
    }
    return out
}
