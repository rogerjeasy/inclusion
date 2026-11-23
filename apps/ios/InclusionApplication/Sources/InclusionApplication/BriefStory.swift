// Daily Pulse's weekly Symptom Story in the Oncologist Brief (mirror storyOf in
// apps/web/src/application/patient/brief.ts). The brief JSON carries `symptomStory` in the web's exact
// shape, so the web viewer of an encrypted share link shows it; only ratings and temperatures travel,
// never the patient's own words. Checked against packages/conformance/pulse/story-brief-rosa.json.
import Foundation
import InclusionDomain

/// The last seven days of check-ins, or nil when none were logged in that week (the web's rule).
public func briefSymptomStory(_ pulse: JSONValue?, today: String) -> SymptomStory? {
    let checkins = PulseJSON.decode(pulse).checkins
    guard !checkins.isEmpty else { return nil }
    let story = symptomStory(checkins, today)
    return story.logged > 0 ? story : nil
}

/// The story as the web's `SymptomStory` JSON.
public func symptomStoryJSON(_ s: SymptomStory) -> JSONValue {
    func int(_ v: Int?) -> JSONValue { v.map { .number(Double($0)) } ?? .null }
    func num(_ v: Double?) -> JSONValue { v.map { .number($0) } ?? .null }
    return .object([
        "from": .string(s.from),
        "to": .string(s.to),
        "days": .array(s.days.map { .string($0) }),
        "logged": .number(Double(s.logged)),
        "symptoms": .array(s.symptoms.map { x in
            .object([
                "symptom": .string(x.symptom),
                "values": .array(x.values.map(int)),
                "worst": .number(Double(x.worst)),
                "daysAtLeast2": .number(Double(x.daysAtLeast2)),
            ])
        }),
        "temperature": .object([
            "values": .array(s.temperature.values.map(num)),
            "max": num(s.temperature.max),
            "feverDays": .number(Double(s.temperature.feverDays)),
        ]),
        "red": .number(Double(s.red)),
        "amber": .number(Double(s.amber)),
    ])
}

/// Adds the story to a brief's JSON (nothing when there is no story).
public func withSymptomStory(_ brief: JSONValue, _ story: SymptomStory?) -> JSONValue {
    guard let story, case .object(var o) = brief else { return brief }
    o["symptomStory"] = symptomStoryJSON(story)
    return .object(o)
}
