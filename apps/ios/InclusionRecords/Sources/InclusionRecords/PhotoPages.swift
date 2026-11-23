// Photos on iOS (Report Snap REC-08, the Results paper report RBC-05, the After-Visit Summary photo):
// the on-device model takes text only (AILogic.swift), so a photo's words are read by the device's own
// text recognition first, and that text is what the existing text pipelines read and check every
// quote against. This file holds the pieces for the paper report: the prompt over recognized text, a
// deterministic reader of printed lab lines (so a page is read even with no model), and the synthetic
// pages the demo photographs. Nothing here is a model.
import Foundation
import InclusionDomain

/// The on-device prompt for the recognized text of one photographed report page. The text is the
/// only private input; the model only copies, and validatePhoto checks the copy against the text.
public func reportPhotoTextPrompt(_ text: String) -> String {
    [
        "This is the text read from a photo of one page of a medical report. Copy what is printed. Do not change any word.",
        "If it lists lab tests, copy each into \"labs\" with its name, number, unit and reference range as printed.",
        "If it is a radiology or pathology report, copy its impression sentences into \"impression\"",
        "and the sentences that compare with an earlier study into \"comparison\".",
        "Do not explain or guess.",
        "",
        "PAGE",
        String(text.prefix(6000)),
        "",
        "Return JSON: {\"title\":\"...\",\"date\":\"YYYY-MM-DD\",\"labs\":[{\"name\":\"...\",\"value\":0,\"unit\":\"...\",\"low\":0,\"high\":0}],\"impression\":[],\"comparison\":[]}.",
    ].joined(separator: "\n")
}

private let labLine = Rx(#"^\s*([A-Za-z][A-Za-z ,()/.-]*?)[:\s]+(\d+(?:[.,]\d+)?)\s*([A-Za-z%/^0-9.µ]*(?:/[A-Za-z]+)?)?\s*(?:\(\s*(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*\))?\s*$"#)
private let isoDay = Rx(#"\b(\d{4}-\d{2}-\d{2})\b"#)

/// Reads printed lab lines ("Platelets 172 x10^9/L (150-400)") and the IMPRESSION / COMPARISON
/// sections from a page's recognized text, as the same JSON the model returns, for validatePhoto.
/// Only names in the public lab table count; everything else on the page is ignored.
public func readPrintedReport(_ text: String) -> String {
    let lines = text.components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    var labs: [JSONValue] = []
    for line in lines.prefix(80) {
        guard let m = labLine.first(line), let name = m.g(1), let raw = m.g(2),
              printedNames.contains(where: { $0.0.test(name) }), let value = Double(raw.replacingOccurrences(of: ",", with: ".")) else { continue }
        var o: [String: JSONValue] = ["name": .string(name.trimmingCharacters(in: .whitespaces)), "value": .number(value), "unit": .string(m.g(3) ?? "")]
        if let low = m.g(4).flatMap { Double($0) } { o["low"] = .number(low) }
        if let high = m.g(5).flatMap { Double($0) } { o["high"] = .number(high) }
        labs.append(.object(o))
    }
    let narrative = readNarrativeRules(text)
    let out: JSONValue = [
        "title": .string(lines.first ?? ""), "date": .string(isoDay.first(text)?.g(1) ?? ""), "labs": .array(labs),
        "impression": .array(narrative.impression.map(JSONValue.string)), "comparison": .array(narrative.comparison.map(JSONValue.string)),
    ]
    return RecordsJSON.text(out)
}

/// Synthetic paper reports for the demo patients' "photo" (Results Before the Call). No real person,
/// lab or clinician: every name is invented.
public enum SamplePaperReports {
    public static let texts: [String: String] = [
        "rosa": [
            "COMPLETE BLOOD COUNT (synthetic)",
            "Patient: Rosa (synthetic) · Community lab (synthetic)",
            "Collected: 2026-11-10",
            "WBC 5.8 x10^9/L (4.0-11.0)",
            "Hemoglobin 11.9 g/dL (12.0-16.0)",
            "Platelets 172 x10^9/L (150-400)",
            "Absolute neutrophil count 3.1 x10^9/L (1.5-8.0)",
        ].joined(separator: "\n"),
        "daniel": [
            "CHEMISTRY PANEL (synthetic)",
            "Patient: Daniel (synthetic) · Community lab (synthetic)",
            "Collected: 2026-11-10",
            "Creatinine 0.9 mg/dL (0.7-1.3)",
            "ALT 28 U/L (7-56)",
            "AST 24 U/L (10-40)",
            "Bilirubin 0.6 mg/dL (0.1-1.2)",
        ].joined(separator: "\n"),
        "mei": [
            "COMPLETE BLOOD COUNT (synthetic)",
            "Patient: Mei (synthetic) · Community lab (synthetic)",
            "Collected: 2026-11-10",
            "Hemoglobin 12.4 g/dL (12.0-16.0)",
            "Platelets 210 x10^9/L (150-400)",
            "Absolute neutrophil count 2.6 x10^9/L (1.5-8.0)",
        ].joined(separator: "\n"),
    ]
}
