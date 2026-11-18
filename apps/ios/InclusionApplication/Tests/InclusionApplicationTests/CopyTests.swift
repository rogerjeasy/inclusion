// UX-01 and AGENTS.md §5 for the iOS app: every string the screens show comes from the generated
// string catalog, every key they name exists in English and in every language, and no language
// ever tells a patient they are "eligible" or turns match quality into a percentage.
import Foundation
import InclusionDomain
import Testing

@Suite struct CopyTests {
    static let ios: URL = Files.conformance.deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("apps/ios")

    /// key → language → text, from App/Resources/Localizable.xcstrings.
    static let catalog: [String: [String: String]] = {
        let data = try! Data(contentsOf: ios.appendingPathComponent("App/Resources/Localizable.xcstrings"))
        let json = try! JSONSerialization.jsonObject(with: data) as! [String: Any]
        let strings = json["strings"] as! [String: [String: Any]]
        return strings.mapValues { entry in
            ((entry["localizations"] as? [String: [String: Any]]) ?? [:]).compactMapValues { ($0["stringUnit"] as? [String: Any])?["value"] as? String }
        }
    }()

    static func appSources() -> [(String, String)] {
        let dir = ios.appendingPathComponent("App/Sources")
        let names = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        return names.filter { $0.hasSuffix(".swift") }.map { ($0, try! String(contentsOf: dir.appendingPathComponent($0), encoding: .utf8)) }
    }

    @Test func everyKeyTheScreensNameExistsInEveryLanguage() {
        var missing: [String] = []
        for (file, text) in Self.appSources() {
            for m in text.matches(of: /\bt\("([A-Za-z][A-Za-z0-9_]*)"/) {
                let k = String(m.output.1)
                guard let langs = Self.catalog[k] else { missing.append("\(file): \(k)"); continue }
                for l in ["en", "fr", "es", "de", "it"] where langs[l] == nil { missing.append("\(file): \(k) [\(l)]") }
            }
        }
        #expect(missing == [])
    }

    @Test func noScreenHardCodesVisibleText() {
        // Text("…") / Label("…") / Button("…") with a literal in a screen is copy outside the catalog.
        var offenders: [String] = []
        for (file, text) in Self.appSources() {
            for m in text.matches(of: /\b(?:Text|Label|Button|Toggle|Section|NavigationLink)\("([^"\\]*[A-Za-z]{2,}[^"\\]*)"/) {
                offenders.append("\(file): \(m.output.1)")
            }
        }
        #expect(offenders == [])
    }

    /// Per language: the words that would tell a patient they qualify, and percentage "match" claims.
    static let banned: [String: [String]] = [
        "en": [#"\beligib(?:le|ility)\b(?! criteria)"#, #"\d+\s*%\s*(?:chance|match)"#, #"\bwill (?:cure|work)\b"#, #"\bguarantee"#],
        "fr": [#"\béligibles?\b"#, #"\d+\s*%\s*(?:de chances|de correspondance)"#, #"\bguérira\b"#],
        "es": [#"\belegibles?\b"#, #"\d+\s*%\s*(?:de probabilidad|de coincidencia)"#, #"\bcurará\b"#],
        "de": [#"\bteilnahmeberechtigt"#, #"\d+\s*%\s*(?:Chance|Übereinstimmung)"#, #"\bwird heilen\b"#],
        "it": [#"\b(?:eleggibile|eleggibili)\b"#, #"\d+\s*%\s*(?:di probabilità|di corrispondenza)"#, #"\bguarirà\b"#],
    ]

    @Test func calmLanguageInEveryLanguage() {
        var bad: [String] = []
        for (k, langs) in Self.catalog {
            for (l, text) in langs {
                // Quoting the banned word to forbid it is fine.
                let s = text.replacingOccurrences(of: #"[“”"«»„]eligible[“”"«»]"#, with: "", options: .regularExpression)
                for p in Self.banned[l] ?? [] where s.range(of: p, options: [.regularExpression, .caseInsensitive]) != nil { bad.append("\(k) [\(l)]") }
            }
        }
        #expect(bad.sorted() == [])
    }

    @Test func lockScreenCopyNamesNoTrialOrCondition() {
        for l in ["en", "fr", "es", "de", "it"] {
            for k in ["ios_notify_quiet", "ios_notify_reminder"] {
                let text = Self.catalog[k]?[l] ?? ""
                #expect(!text.isEmpty, "\(k) [\(l)]")
                #expect(text.range(of: #"NCT\d|\{|cancer|HER2|EGFR|tumou?r"#, options: [.regularExpression, .caseInsensitive]) == nil, "\(k) [\(l)]")
            }
        }
        #expect(Self.catalog["ios_notify_quiet"]?["en"] == "Inclusion has an update")
    }
}
