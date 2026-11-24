// The Swift conformance runner (OPS-04), a port of apps/web/src/test/conformance.ts: runs one
// conformance-1 vector through the engine and returns every observable output, keyed like the
// vector's `expect` section.
@testable import InclusionDomain

/// Expectations that list a subset (per-criterion outcomes) are compared as a subset.
let subsetKeys: Set<String> = ["criteria", "unknownReasons"]

private func strings(_ xs: [String]) -> JSONValue {
    .array(xs.map(JSONValue.string))
}

private func object<S: Sequence>(_ pairs: S) -> JSONValue where S.Element == (String, JSONValue) {
    var o: [String: JSONValue] = [:]
    for (k, v) in pairs { o[k] = v }
    return .object(o)
}

func runVector(_ v: ConformanceVector) throws -> [String: JSONValue] {
    var merged = try v.persona.map(ConformanceFiles.loadPersonaJSON) ?? v.facts ?? [:]
    for (k, value) in v.factsPatch ?? [:] { merged[k] = value }
    let facts = factsFromJSON(merged.filter { $0.value != .null })
    let trials = try v.trials.map(ConformanceFiles.loadFixture)
    // Rules settle what they can before the judge round, as screening does (settle-*.json).
    let base = ScreenInput(
        facts: facts, trials: trials, profile: v.profile,
        verdicts: settleVerdicts(trials, facts, v.verdicts ?? [:], v.now), now: v.now,
        shortlistSize: v.config?.shortlistSize)

    var out: [String: JSONValue] = [:]
    let summary = try summarize(facts, v.now)
    out["summary"] = .string(summary.text)
    out["summaryTokens"] = .number(Double(estimateTokens(summary.text)))

    // Judge round: plan from the first screening, validate the replies, merge, then re-screen.
    let first = try screen(base)
    let batches = planJudging(first, trials, base.verdicts, batchSize: v.config?.batchSize)
    out["judgeBatches"] = .array(batches.map { strings($0.questions.map(\.qhash)) })
    if let batch = batches.first { out["prompt"] = .string(buildJudgePrompt(summary, batch)) }
    var verdicts = base.verdicts
    var validator: [JSONValue] = []
    for (i, reply) in (v.judgeReplies ?? []).enumerated() where i < batches.count {
        let validated = validateJudgeReply(reply, batches[i], summary)
        validator.append(
            .array(
                validated.map {
                    ["label": .string($0.label), "verdict": .string($0.verdict.rawValue), "reason": .string($0.reason.rawValue)]
                }))
        verdicts = mergeVerdicts(verdicts, validated)
    }
    out["validator"] = .array(validator)
    out["verdictsAfter"] = object(verdicts.map { ($0.key, JSONValue.string($0.value.rawValue)) })

    var input = base
    input.verdicts = verdicts
    let results = try screen(input)
    out["groups"] = object(results.trials.map { ($0.nctId, JSONValue.string($0.group.rawValue)) })
    out["reasons"] = object(results.trials.filter { !$0.reasons.isEmpty }.map { ($0.nctId, strings($0.reasons)) })
    out["openKey"] = object(results.trials.filter { !$0.openKey.isEmpty }.map { ($0.nctId, strings($0.openKey)) })
    out["criteria"] = object(
        results.trials.map { t in (t.nctId, object(t.criteria.map { ($0.id, JSONValue.string($0.outcome.rawValue)) })) })
    out["unknownReasons"] = object(
        results.trials.map { t in
            (
                t.nctId,
                object(
                    t.criteria.filter { !$0.unknownReasons.isEmpty }.map {
                        ($0.id, strings($0.unknownReasons.map(\.rawValue)))
                    })
            )
        })
    out["ranking"] = strings(results.ranking)
    out["shortlist"] = strings(results.shortlist)
    out["excluded"] = object(results.excluded.map { ($0.nctId, JSONValue.string($0.reason.rawValue)) })
    out["distances"] = object(results.trials.map { ($0.nctId, $0.distanceKm.map(JSONValue.number) ?? .null) })
    out["notYetChecked"] = strings(results.trials.filter(\.notYetChecked).map(\.nctId))
    out["calendar"] = .array(
        try eligibilityCalendar(input, results).map {
            ["nctId": .string($0.nctId), "date": .string($0.date), "criteria": strings($0.criteria)]
        })
    out["oneFactAway"] = .array(
        try oneFactAway(input, results).map {
            [
                "fact": .string($0.fact), "settles": .number(Double($0.settles)), "score": .number($0.score),
                "trials": strings($0.trials),
            ]
        })
    out["nearMisses"] = .array(
        try nearMisses(input, results).map {
            ["nctId": .string($0.nctId), "criterion": .string($0.criterion), "reason": .string($0.reason.rawValue)]
        })
    if let plan = v.doorCheckPlan {
        let d = try doorCheck(input, plan)
        let strip = { (xs: [DoorChange]) -> JSONValue in
            .array(
                xs.map {
                    [
                        "nctId": .string($0.nctId), "from": .string($0.from.rawValue), "to": .string($0.to.rawValue),
                        "criteria": strings($0.criteria),
                    ]
                })
        }
        out["doorCheck"] = ["closes": strip(d.closes), "opens": strip(d.opens), "shifts": strip(d.shifts)]
    }
    if let paths = v.crossroadsPaths {
        let c = try crossroads(input, paths, stopAfterMonths: v.crossroadsStopMonths ?? 6)
        let opt = { (x: String?) -> JSONValue in x.map(JSONValue.string) ?? .null }
        let num = { (x: Int?) -> JSONValue in x.map { .number(Double($0)) } ?? .null }
        let doors = { (xs: [CrossroadsDoor]) -> JSONValue in
            .array(xs.map { ["nctId": .string($0.nctId), "criteria": strings($0.criteria)] })
        }
        out["crossroads"] = [
            "openNow": strings(c.openNow),
            "stopAfterMonths": .number(Double(c.stopAfterMonths)),
            "paths": .array(
                c.paths.map { o in
                    var timeline: [JSONValue] = []
                    for e in o.timeline {
                        var ev: [String: JSONValue] = [
                            "kind": .string(e.kind.rawValue), "date": .string(e.date), "day": .number(Double(e.day)),
                        ]
                        if let n = e.nctId { ev["nctId"] = .string(n) }
                        timeline.append(.object(ev))
                    }
                    let travel: JSONValue = o.travel.map {
                        [
                            "km": .number($0.km), "roundTripMinutes": .number(Double($0.roundTripMinutes)),
                            "visitsPerMonthTenths": num($0.visitsPerMonthTenths), "monthlyMinutes": num($0.monthlyMinutes),
                        ]
                    } ?? .null
                    return [
                        "pathId": .string(o.pathId), "status": .string(o.status.rawValue), "therapyClass": opt(o.therapyClass),
                        "startDate": opt(o.startDate), "stopDate": opt(o.stopDate), "ownGroup": opt(o.ownGroup?.rawValue),
                        "openNow": strings(o.openNow), "closed": doors(o.closed), "stillOpen": strings(o.stillOpen),
                        "opened": doors(o.opened),
                        "opensOn": .array(o.opensOn.map { ["nctId": .string($0.nctId), "date": .string($0.date)] }),
                        "travel": travel, "timeline": .array(timeline),
                    ]
                }),
        ]
    }
    return out
}
