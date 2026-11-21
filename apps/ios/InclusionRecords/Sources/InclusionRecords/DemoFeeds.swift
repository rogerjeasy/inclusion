// Synthetic new results for the sample patients (Judge Quick-Start), a port of
// apps/web/src/records/results/demoFeeds.ts: the same deliveries, one per "Check for new results".
// Every value, date and sentence is invented; no real person's data is here (AGENTS.md §2.4).
import Foundation
import InclusionDomain

public struct DemoDelivery: Sendable {
    public let label: String
    public let resources: [JSONValue]
}

private func cc(_ code: String, _ display: String) -> JSONValue {
    ["coding": [["system": "http://loinc.org", "code": .string(code), "display": .string(display)]], "text": .string(display)]
}

private func lab(
    _ id: String, _ loinc: String, _ name: String, _ value: Double, _ unit: String, _ date: String,
    low: Double? = nil, high: Double? = nil
) -> JSONValue {
    var o: [String: JSONValue] = [
        "resourceType": "Observation", "id": .string(id), "status": "final",
        "category": [["coding": [["system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "laboratory"]]]],
        "code": cc(loinc, name), "effectiveDateTime": .string(date),
        "valueQuantity": ["value": .number(value), "unit": .string(unit)],
    ]
    if low != nil || high != nil {
        var r: [String: JSONValue] = [:]
        if let low { r["low"] = ["value": .number(low), "unit": .string(unit)] }
        if let high { r["high"] = ["value": .number(high), "unit": .string(unit)] }
        o["referenceRange"] = [.object(r)]
    }
    return .object(o)
}

private func report(_ id: String, _ loinc: String, _ title: String, _ date: String, _ lines: [String]) -> JSONValue {
    [
        "resourceType": "DiagnosticReport", "id": .string(id), "status": "final", "code": cc(loinc, title),
        "effectiveDateTime": .string(date),
        "presentedForm": [["contentType": "text/plain", "data": .string(Data(lines.joined(separator: "\n").utf8).base64EncodedString())]],
    ]
}

private func cbc(_ p: String, _ date: String, _ anc: Double, _ plt: Double, _ hgb: Double, _ wbc: Double) -> [JSONValue] {
    [
        lab("\(p)-anc", "751-8", "Neutrophils [#/volume] in Blood", anc, "10*3/uL", date, low: 1.5, high: 8),
        lab("\(p)-plt", "777-3", "Platelets [#/volume] in Blood", plt, "10*3/uL", date, low: 150, high: 400),
        lab("\(p)-hgb", "718-7", "Hemoglobin [Mass/volume] in Blood", hgb, "g/dL", date, low: 12, high: 16),
        lab("\(p)-wbc", "6690-2", "Leukocytes [#/volume] in Blood", wbc, "10*3/uL", date, low: 4, high: 11),
    ]
}

private let portal = "Synthetic portal"
private let cea = "Carcinoembryonic Ag [Mass/volume] in Serum"

private let feeds: [String: [DemoDelivery]] = [
    "rosa": [
        DemoDelivery(
            label: portal,
            resources: cbc("rosa-cbc-1106", "2026-11-06", 0.9, 98, 9.6, 2.4)
                + [lab("rosa-cea-1106", "2039-6", cea, 4.1, "ng/mL", "2026-11-06", high: 3)]),
        DemoDelivery(
            label: portal,
            resources: cbc("rosa-cbc-1119", "2026-11-19", 1.8, 165, 10.8, 4.2) + [
                lab("rosa-cea-1119", "2039-6", cea, 3.2, "ng/mL", "2026-11-19", high: 3),
                report(
                    "rosa-ct-1119", "18748-4", "CT chest, abdomen and pelvis with contrast", "2026-11-19",
                    [
                        "CT CHEST, ABDOMEN AND PELVIS WITH CONTRAST (synthetic)",
                        "COMPARISON: CT chest, abdomen and pelvis of 16 October 2026.",
                        "FINDINGS: The right lower lobe nodule measures 1.9 cm, previously 2.1 cm. There is a new 6 mm nodule in the left upper lobe. Sclerotic lesions in T8 and the left iliac bone are unchanged. No pleural effusion. The liver is normal.",
                        "IMPRESSION:",
                        "1. New 6 mm nodule in the left upper lobe, too small to characterize.",
                        "2. Right lower lobe nodule measures 1.9 cm, previously 2.1 cm.",
                        "3. Sclerotic bone lesions, otherwise stable.",
                    ]),
            ]),
    ],
    "daniel": [
        DemoDelivery(
            label: portal,
            resources: [
                lab("daniel-plt-1118", "777-3", "Platelets [#/volume] in Blood", 92, "10*3/uL", "2026-11-18", low: 150, high: 400),
                lab("daniel-crcl-1118", "2164-2", "Creatinine renal clearance", 70, "mL/min", "2026-11-18", low: 60),
                lab("daniel-cea-1118", "2039-6", cea, 11.2, "ng/mL", "2026-11-18", high: 3),
            ])
    ],
    "mei": [
        DemoDelivery(
            label: portal,
            resources: [
                lab("mei-lvef-1117", "10230-1", "Left ventricular ejection fraction", 55, "%", "2026-11-17", low: 50),
                lab("mei-ca153-1117", "6875-9", "Cancer Ag 15-3 [Units/volume] in Serum", 38, "U/mL", "2026-11-17", high: 30),
                report(
                    "mei-mri-1117", "24590-2", "MRI brain with and without contrast", "2026-11-17",
                    [
                        "MRI BRAIN WITH AND WITHOUT CONTRAST (synthetic)",
                        "COMPARISON: MRI brain of 2 October 2026.",
                        "FINDINGS: Two treated metastases are unchanged in size. No new enhancing lesions.",
                        "IMPRESSION: Two treated metastases, stable. No new intracranial lesions.",
                    ]),
            ])
    ],
]

/// The synthetic deliveries for one sample patient, in the order they "arrive".
public func demoFeed(_ sampleId: String) -> [DemoDelivery] { feeds[sampleId] ?? [] }
