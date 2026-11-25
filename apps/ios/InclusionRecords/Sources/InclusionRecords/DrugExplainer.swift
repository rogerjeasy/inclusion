// The public drug explainer's prompt ("What is capecitabine?", Visit Loop), a port of
// apps/web/src/records/drugExplainer.ts. It runs on the same cloud-preferring route as the public
// test explainer, so its type has a fileprivate initializer and exactly one constructor, which accepts
// only a drug's canonical name from the bundled RxNorm table and a language code: a dose, a date or a
// note cannot become one. Conformance: packages/conformance/visits/drug-explainer.json.
import Foundation
import InclusionDomain

public struct PublicDrugPrompt: EgressPayload, Equatable {
    /// The RxNorm ingredient name, lower case.
    public let drug: String
    /// The most specific class, for the built-in glossary when no model answers.
    public let therapyClass: String
    public let language: String
    public let text: String

    fileprivate init(drug: String, therapyClass: String, language: String, text: String) {
        self.drug = drug
        self.therapyClass = therapyClass
        self.language = language
        self.text = text
    }

    static let languages: [String: String] = [
        "en": "English", "fr": "French", "es": "Spanish", "de": "German", "it": "Italian",
    ]

    /// The only way to build a drug explainer prompt; nil unless `name` is exactly a table name.
    public static func make(drug name: String, language: String, table: DrugTable) -> PublicDrugPrompt? {
        guard let e = table.entries.first(where: { $0.name == name }), let lang = languages[language] else { return nil }
        let text = [
            "Explain what the medicine \(e.name) is, in \(lang), for a person living with cancer.",
            "Use plain words at a grade 6 to 8 reading level, in at most 120 words.",
            "Say what kind of medicine it is and how it generally works. This is general, public information.",
            "Do not talk about any person\u{2019}s treatment. Do not give doses, a prognosis or treatment advice.",
            "End by saying that the care team explains what a medicine means for each person.",
            "Public drug classes: \(e.classes.joined(separator: ", "))." + (e.rxcui.map { " RxNorm ingredient: \($0)." } ?? ""),
        ].joined(separator: "\n")
        return PublicDrugPrompt(drug: e.name, therapyClass: e.primaryClass, language: language, text: text)
    }
}
