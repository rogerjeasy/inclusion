// Daily Pulse conformance (packages/conformance/triage): the same vectors as the web and Android.
import Foundation
import Testing
@testable import InclusionDomain

struct PulseConformanceTests {
    static let triageDir = ConformanceFiles.repoRoot.appendingPathComponent("packages/conformance/triage")

    static func program() throws -> TriageProgram {
        let url = ConformanceFiles.repoRoot.appendingPathComponent("packages/conformance/records/triage-program-1.json")
        return try #require(TriageProgram.parse(try ConformanceFiles.decode(JSONValue.self, url)))
    }

    static func checkins(_ v: JSONValue) -> [CheckIn] {
        (v["checkins"]?.arrayValue ?? []).map { c in
            let date = c["date"]?.stringValue ?? ""
            let ratings = (c["ratings"]?.objectValue ?? [:]).mapValues { r in (r.objectValue ?? [:]).compactMapValues { $0.finiteNumber.map { Int($0) } } }
            return CheckIn(date: date, at: "\(date)T12:00:00.000Z", ratings: ratings, temperatureC: c["temperatureC"]?.finiteNumber, weightKg: c["weightKg"]?.finiteNumber)
        }
    }

    @Test func everyTriageVectorMatches() throws {
        let program = try Self.program()
        let files = ConformanceFiles.jsonFiles(in: Self.triageDir)
        #expect(files.count >= 10)
        for f in files {
            let v = try ConformanceFiles.decode(JSONValue.self, Self.triageDir.appendingPathComponent(f))
            let id = v["id"]?.stringValue ?? f
            let today = v["today"]?.stringValue ?? ""
            let ecog = v["currentEcog"]?.finiteNumber.map { Int($0) }
            let expect = try #require(v["expect"])
            let cs = Self.checkins(v)
            let r = triage(program, cs, today)
            #expect(r.level.rawValue == expect["level"]?.stringValue, "\(id) level")
            #expect(r.fired.map(\.id) == (expect["rules"]?.arrayValue ?? []).compactMap(\.stringValue), "\(id) rules")
            #expect(r.tips.map(\.id) == (expect["tips"]?.arrayValue ?? []).compactMap(\.stringValue), "\(id) tips")
            #expect(fatigueStreak(cs, today) == expect["fatigueStreak"]?.finiteNumber.map { Int($0) }, "\(id) streak")
            let drift = driftProposals(cs, today, ecog).map { "\($0.fact):\($0.value):\($0.days)" }
            let wantDrift = (expect["drift"]?.arrayValue ?? []).map { d in
                "\(d["fact"]?.stringValue ?? ""):\(Int(d["value"]?.finiteNumber ?? -1)):\(Int(d["days"]?.finiteNumber ?? -1))"
            }
            #expect(drift == wantDrift, "\(id) drift")
            let agenda = pulseAgendaItems(cs, today).map { "\($0.id)|\($0.kind.rawValue)|\($0.urgency)|\($0.messageKey)" }
            let wantAgenda = (expect["agenda"]?.arrayValue ?? []).map { a in
                "\(a["id"]?.stringValue ?? "")|\(a["kind"]?.stringValue ?? "")|\(Int(a["urgency"]?.finiteNumber ?? -1))|\(a["messageKey"]?.stringValue ?? "")"
            }
            #expect(agenda == wantAgenda, "\(id) agenda")
            let story = symptomStory(cs, today)
            let s = try #require(expect["story"])
            #expect(story.logged == s["logged"]?.finiteNumber.map { Int($0) }, "\(id) logged")
            #expect(story.temperature.feverDays == s["feverDays"]?.finiteNumber.map { Int($0) }, "\(id) feverDays")
            #expect(story.temperature.max == s["maxTemperature"]?.finiteNumber, "\(id) max")
            #expect(story.symptoms.map(\.symptom) == (s["symptoms"]?.arrayValue ?? []).compactMap(\.stringValue), "\(id) story")
            if let w = expect["weight"] {
                let got = weightChange(cs, today)
                #expect(got?.fromKg == w["fromKg"]?.finiteNumber, "\(id) weight from")
                #expect(got?.toKg == w["toKg"]?.finiteNumber, "\(id) weight to")
                #expect(got?.lossPercent == w["lossPercent"]?.finiteNumber, "\(id) weight lost")
            }
            for pair in v["pounds"]?.arrayValue ?? [] {
                let xs = (pair.arrayValue ?? []).compactMap(\.finiteNumber)
                #expect(poundsToKg(xs[0]) == xs[1], "\(id) \(xs[0]) lb")
            }
            for pair in v["fahrenheit"]?.arrayValue ?? [] {
                let xs = (pair.arrayValue ?? []).compactMap(\.finiteNumber)
                #expect(fahrenheitToCelsius(xs[0]) == xs[1], "\(id) \(xs[0]) °F")
            }
        }
    }

    @Test func anInvalidOrOlderBundledProgramNeverReplacesTheShippedOne() throws {
        let program = try Self.program()
        let broken: JSONValue = ["programVersion": "triage-program-1", "revision": 9, "rules": [], "sources": []]
        #expect(TriageProgram.newest(program, broken) == program)
        #expect(TriageProgram.newest(program, nil) == program)
    }
}
