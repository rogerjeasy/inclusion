// The public test explainer's prompt ("What is a CEA test?", RBC-06), a port of
// apps/web/src/domain/results/explainer.ts. It runs on a model instance that prefers the cloud, so
// its prompt type has a fileprivate initializer and exactly one constructor, which accepts only an id
// from the public test table and a language code: a patient's value or report text cannot become one.
import Foundation

public struct PublicTestPrompt: EgressPayload, Equatable {
    public let testId: String
    public let language: String
    public let text: String

    fileprivate init(testId: String, language: String, text: String) {
        self.testId = testId
        self.language = language
        self.text = text
    }

    public static let languages: [String: String] = [
        "en": "English", "fr": "French", "es": "Spanish", "de": "German", "it": "Italian",
    ]

    /// The only way to build an explainer prompt; nil for an id that is not in the public table.
    public static func make(testId: String, language: String) -> PublicTestPrompt? {
        guard let test = publicTest(testId), let name = languages[language] else { return nil }
        let text = [
            "Explain what a \(test.name) test is, in \(name), for a person living with cancer.",
            "Use plain words at a grade 6 to 8 reading level, in at most 120 words.",
            "Say what it measures and why care teams order it. This is general, public information.",
            "Do not talk about any person\u{2019}s results. Do not give a prognosis, a diagnosis or treatment advice.",
            "End by saying that the care team explains what a result means for each person.",
            "Public test code: \(test.loinc.first ?? test.id).",
        ].joined(separator: "\n")
        return PublicTestPrompt(testId: test.id, language: language, text: text)
    }
}

public let maxExplanationChars = 900

/// A model's explanation, cleaned: plain text, trimmed, bounded. Nil when nothing usable is left.
public func cleanExplanation(_ reply: String) -> String? {
    var t = reply.replacingOccurrences(of: "```[a-z]*\\n?|```", with: "", options: [.regularExpression, .caseInsensitive])
    t = t.replacingOccurrences(of: "[*#_`]+", with: "", options: .regularExpression)
    t = t.replacingOccurrences(of: "\\s+\\n", with: "\n", options: .regularExpression)
    t = t.trimmingCharacters(in: .whitespacesAndNewlines)
    if t.utf16.count < 20 { return nil }
    if t.count > maxExplanationChars {
        let cut = String(t.prefix(maxExplanationChars)).replacingOccurrences(
            of: "\\s+$", with: "", options: .regularExpression)
        return cut + "…"
    }
    return t
}
