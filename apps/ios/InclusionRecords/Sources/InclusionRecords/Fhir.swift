// FHIR R4 → fact candidates (mirror apps/web/src/records/fhir.ts, checked against the shared
// fixtures in packages/conformance/records). Deterministic, on the device, no network.
import Foundation
import InclusionDomain

public struct FhirImport: Sendable {
    public let candidates: [Candidate]
    /// Free-text documents found, for the on-device Pathology Lens model pass.
    public let notes: [NoteDoc]
    public let timeline: Timeline
    public let counts: [String: Int]
}

public enum FhirInputError: Error, Equatable { case NOT_JSON, NOT_FHIR, EMPTY }

private extension JSONValue {
    func o(_ k: String) -> JSONValue? { self[k]?.objectValue != nil ? self[k] : nil }
    func a(_ k: String) -> [JSONValue] { self[k]?.arrayValue ?? [] }
    func s(_ k: String) -> String? { self[k]?.stringValue }
    func n(_ k: String) -> Double? { self[k]?.finiteNumber }
    var type: String { s("resourceType") ?? "" }
}

private func date10(_ s: String?) -> String? {
    guard let s, Rx(#"^\d{4}-\d{2}-\d{2}"#, caseInsensitive: false).test(s) else { return nil }
    return String(s.prefix(10))
}

private func textOf(_ cc: JSONValue?) -> String {
    cc?.s("text") ?? cc?.a("coding").lazy.compactMap { $0.s("display") }.first ?? ""
}

private func codesOf(_ cc: JSONValue?, _ system: Rx) -> [String] {
    (cc?.a("coding") ?? []).compactMap { c in
        guard let sys = c.s("system"), system.test(sys), let code = c.s("code"), !code.isEmpty else { return nil }
        return code
    }
}

private let ICD10 = Rx("icd-?10"), SNOMED = Rx("snomed"), LOINC = Rx("loinc"), RXNORM = Rx("rxnorm")

private func ref(_ r: JSONValue) -> String? { r.s("id").map { "\(r.type)/\($0)" } }

private func src(_ d: DocumentKind, _ r: JSONValue, _ quote: String, _ date: String? = nil, _ title: String? = nil) -> FactSource {
    FactSource(document: d, title: title?.isEmpty == false ? title : nil, date: date, quote: quote, ref: ref(r))
}

// MARK: Patient

public func ageOn(_ birth: String, _ now: String) -> Int {
    let b = birth.split(separator: "-").compactMap { Int($0) }, n = now.split(separator: "-").compactMap { Int($0) }
    guard b.count == 3, n.count == 3 else { return 0 }
    return n[0] - b[0] - ((n[1] < b[1] || (n[1] == b[1] && n[2] < b[2])) ? 1 : 0)
}

private func mapPatient(_ p: JSONValue, _ now: String) -> [Candidate] {
    var out: [Candidate] = []
    if let birth = date10(p.s("birthDate")) {
        out.append(Candidate(id: "age_years", value: .number(Double(ageOn(birth, now))), method: .DETERMINISTIC, source: src(.DEMOGRAPHICS, p, "birthDate: \(p.s("birthDate")!)")))
    }
    if let g = p.s("gender"), g == "female" || g == "male" {
        out.append(Candidate(id: "sex_at_birth", value: .string(g == "female" ? "FEMALE" : "MALE"), method: .DETERMINISTIC, source: src(.DEMOGRAPHICS, p, "gender: \(g)")))
    }
    return out
}

// MARK: Conditions

private func primaryOf(_ c: JSONValue) -> String? {
    let code = c["code"]
    let icd = codesOf(code, ICD10)
    if icd.contains(where: { Rx("^C50").test($0) }) { return "BREAST" }
    if icd.contains(where: { Rx("^C34").test($0) }) { return "NSCLC" }
    let sct = codesOf(code, SNOMED)
    if sct.contains(where: { ["254837009", "372064008", "408643008", "1157144003"].contains($0) }) { return "BREAST" }
    if sct.contains(where: { ["254637007", "1078281000119106", "424132000", "35917007"].contains($0) }) { return "NSCLC" }
    let t = textOf(code).lowercased()
    if Rx("secondary|metasta(?:sis|ses|tic) (?:to|of)").test(t) { return nil }
    if Rx("breast").test(t), Rx("cancer|carcinoma|neoplasm|malignan").test(t) { return "BREAST" }
    if Rx("non[- ]?small[- ]cell|nsclc|lung adenocarcinoma|squamous cell carcinoma of (?:the )?lung").test(t) { return "NSCLC" }
    return nil
}

private let HISTOLOGY: [(Rx, String)] = [(Rx("lobular"), "LOBULAR"), (Rx("ductal"), "DUCTAL"), (Rx("large[- ]cell"), "LARGE_CELL"), (Rx("squamous"), "SQUAMOUS"), (Rx("adenocarcinoma"), "ADENOCARCINOMA")]
private let STAGE = Rx(#"\bstage\s*(IV[ABC]?|III\s?[ABC]|II[AB]?|I[AB]?)\b"#)
private let MET_ICD: [(Rx, String)] = [
    (#"^C79\.5"#, "BONE"), (#"^C78\.7"#, "LIVER"), (#"^C78\.0"#, "LUNG"), (#"^C78\.2"#, "PLEURA"), (#"^C79\.31"#, "BRAIN"),
    (#"^C79\.32"#, "LEPTOMENINGES"), (#"^C79\.4"#, "BRAIN"), ("^C77", "DISTANT_LYMPH_NODES"), (#"^C79\.7"#, "ADRENAL"), (#"^C79\.2"#, "SKIN_SOFT_TISSUE"),
].map { (Rx($0.0, caseInsensitive: false), $0.1) }
private let MET_TEXT: [(Rx, String)] = [
    (#"\bbone|osseous|skeletal"#, "BONE"), (#"\bliver|hepatic"#, "LIVER"), (#"\bpleura"#, "PLEURA"), (#"\blepto ?mening"#, "LEPTOMENINGES"),
    (#"\bbrain|cerebr|intracranial"#, "BRAIN"), (#"\blymph node"#, "DISTANT_LYMPH_NODES"), (#"\badrenal"#, "ADRENAL"),
    (#"\bskin|soft tissue"#, "SKIN_SOFT_TISSUE"), (#"\blung|pulmonary"#, "LUNG"),
].map { (Rx($0.0), $0.1) }

private func metSiteOf(_ c: JSONValue) -> String? {
    for code in codesOf(c["code"], ICD10) { for (re, site) in MET_ICD where re.test(code) { return site } }
    let t = textOf(c["code"])
    guard Rx("secondary|metasta").test(t) else { return nil }
    for (re, site) in MET_TEXT where re.test(t) { return site }
    return "OTHER"
}

private let COMORBID: [(Rx, Rx, String)] = [
    (Rx("^(B20|Z21)", caseInsensitive: false), Rx(#"\bHIV\b"#), "HIV"),
    (Rx(#"^(B16|B18\.[01]|B19\.1)"#, caseInsensitive: false), Rx("hepatitis b"), "HEPATITIS_B"),
    (Rx(#"^(B17\.1|B18\.2|B19\.2)"#, caseInsensitive: false), Rx("hepatitis c"), "HEPATITIS_C"),
    (Rx("^J84", caseInsensitive: false), Rx("interstitial lung disease|pneumonitis|pulmonary fibrosis"), "INTERSTITIAL_LUNG_DISEASE"),
    (Rx("^Z94", caseInsensitive: false), Rx("transplant"), "ORGAN_TRANSPLANT"),
    (Rx("^(I50|I21|I22)", caseInsensitive: false), Rx("heart failure|myocardial infarction"), "CARDIAC_DISEASE_SIGNIFICANT"),
]

private func isActive(_ c: JSONValue) -> Bool {
    let s = c["clinicalStatus"]?.a("coding").first?.s("code")
    return s == nil || s == "active" || s == "recurrence" || s == "relapse"
}

private func uniq(_ xs: [String]) -> [String] { var s = Set<String>(); return xs.filter { s.insert($0).inserted } }

private func mapConditions(_ conditions: [JSONValue]) -> (candidates: [Candidate], metastaticSince: String?) {
    var out: [Candidate] = []
    var metSites: [(site: String, c: JSONValue, quote: String, d: String?)] = []
    var comorbid: [(value: String, c: JSONValue, quote: String)] = []
    var metOnset: String?, stageIvOnset: String?
    for c in conditions {
        let label = textOf(c["code"])
        let when = date10(c.s("onsetDateTime")) ?? date10(c.s("recordedDate"))
        if let primary = primaryOf(c) {
            out.append(Candidate(id: "primary_cancer", value: .string(primary), method: .DETERMINISTIC, source: src(.DIAGNOSIS, c, label, when)))
            if let when { out.append(Candidate(id: "diagnosis_date", value: .string(when), method: .DETERMINISTIC, source: src(.DIAGNOSIS, c, label, when))) }
            if let (_, h) = HISTOLOGY.first(where: { $0.0.test(label) }) {
                let dl = h == "DUCTAL" || h == "LOBULAR"
                let v = primary == "BREAST" ? (dl ? h : "OTHER_BREAST") : (dl ? "OTHER_LUNG" : h)
                out.append(Candidate(id: "histology", value: .string(v), method: .DETERMINISTIC, source: src(.DIAGNOSIS, c, label, when)))
            }
            for st in c.a("stage") {
                let text = textOf(st["summary"])
                guard let m = STAGE.first(text) else { continue }
                let stage = stageValue(m.g(1) ?? "")
                if ["I", "II", "IIIA", "IIIB", "IIIC", "IV"].contains(stage) {
                    out.append(Candidate(id: "stage", value: .string(stage), method: .DETERMINISTIC, source: src(.DIAGNOSIS, c, text, when)))
                    if stage == "IV", let when { stageIvOnset = when }
                }
            }
            continue
        }
        if let site = metSiteOf(c) {
            metSites.append((site, c, label, when))
            if let when, metOnset == nil || when < metOnset! { metOnset = when }
            continue
        }
        guard isActive(c) else { continue }
        let icd = codesOf(c["code"], ICD10)
        if let hit = COMORBID.first(where: { code, text, _ in icd.contains { code.test($0) } || text.test(label) }) { comorbid.append((hit.2, c, label)) }
    }
    if let first = metSites.first {
        out.append(Candidate(id: "metastatic_sites", value: .set(uniq(metSites.map(\.site))), method: .DETERMINISTIC,
                             source: src(.DIAGNOSIS, first.c, metSites.map(\.quote).joined(separator: "; "), first.d), complete: false))
    }
    if let first = comorbid.first {
        out.append(Candidate(id: "conditions", value: .set(uniq(comorbid.map(\.value))), method: .DETERMINISTIC,
                             source: src(.DIAGNOSIS, first.c, comorbid.map(\.quote).joined(separator: "; ")), complete: false))
    }
    return (out, metOnset ?? stageIvOnset)
}

// MARK: Observations

private struct LabRule: Sendable { let id: String; let loinc: [String]; let name: Rx; var convert: (@Sendable (Double, String, Double?) -> Double?)? = nil }

private func round2(_ v: Double) -> Double { (v * 100).rounded() / 100 }
private let xUln: @Sendable (Double, String, Double?) -> Double? = { v, _, high in (high ?? 0) > 0 ? round2(v / high!) : nil }
private func per10e9(_ v: Double, _ unit: String) -> Double {
    let u = unit.replacingOccurrences(of: " ", with: "").lowercased()
    if Rx(#"^(10\*3|10\^3|k|thou)/(ul|mm3|µl)$"#).test(u) || Rx(#"^10\^?9/l$"#).test(u) || u == "10*9/l" { return v }
    if Rx(#"^(cells)?/(ul|mm3|µl)$"#).test(u) { return round2(v / 1000) }
    return v
}

private let LABS: [LabRule] = [
    LabRule(id: "ecog", loinc: ["89247-1", "89262-0"], name: Rx(#"\becog\b|performance status"#)),
    LabRule(id: "lvef_percent", loinc: ["10230-1", "18043-0", "8806-2"], name: Rx(#"ejection fraction|\blvef\b"#)),
    LabRule(id: "anc", loinc: ["751-8", "26499-4", "753-4"], name: Rx(#"absolute neutrophil|\banc\b"#), convert: { v, u, _ in per10e9(v, u) }),
    LabRule(id: "platelets", loinc: ["777-3", "26515-7"], name: Rx("platelet"), convert: { v, u, _ in per10e9(v, u).rounded() }),
    LabRule(id: "hemoglobin", loinc: ["718-7"], name: Rx("hemoglobin|haemoglobin"), convert: { v, u, _ in Rx("g/l$").test(u) && !Rx("dl").test(u) ? v / 10 : v }),
    LabRule(id: "creatinine_clearance", loinc: ["2164-2", "33558-8"], name: Rx("creatinine clearance")),
    LabRule(id: "estimated_gfr", loinc: ["33914-3", "62238-1", "98979-8", "48642-3", "48643-1"], name: Rx(#"\begfr\b|glomerular filtration"#)),
    LabRule(id: "bilirubin_x_uln", loinc: ["1975-2"], name: Rx("total bilirubin|bilirubin,? total"), convert: xUln),
    LabRule(id: "ast_x_uln", loinc: ["1920-8"], name: Rx(#"\bast\b|aspartate aminotransferase"#), convert: xUln),
    LabRule(id: "alt_x_uln", loinc: ["1742-6"], name: Rx(#"\balt\b|alanine aminotransferase"#), convert: xUln),
    LabRule(id: "pdl1_tps_percent", loinc: ["85147-7", "83052-1"], name: Rx("pd-?l1.*(tps|tumou?r proportion)")),
]

private func numericValue(_ o: JSONValue) -> (v: Double, unit: String, text: String)? {
    if let q = o["valueQuantity"], let v = q.n("value") {
        let unit = q.s("unit") ?? q.s("code") ?? ""
        return (v, unit, jsNumber(v) + (unit.isEmpty ? "" : " \(unit)"))
    }
    if let i = o.n("valueInteger") { return (i, "", jsNumber(i)) }
    let s = o.s("valueString") ?? textOf(o["valueCodeableConcept"])
    guard let m = Rx(#"(-?\d+(?:\.\d+)?)"#).first(s), let v = Double(m.g(1) ?? "") else { return nil }
    return (v, "", s)
}

private func mapObservation(_ o: JSONValue) -> [Candidate] {
    if o.s("status") == "entered-in-error" || o.s("status") == "cancelled" { return [] }
    let name = textOf(o["code"])
    let loinc = codesOf(o["code"], LOINC)
    let when = date10(o.s("effectiveDateTime")) ?? date10(o["effectivePeriod"]?.s("start")) ?? date10(o.s("issued"))
    let rule = LABS.first { r in r.loinc.contains { loinc.contains($0) } } ?? (loinc.isEmpty ? LABS.first { $0.name.test(name) } : nil)
    if let rule {
        guard let num = numericValue(o) else { return [] }
        let high = o.a("referenceRange").first?["high"]?.n("value")
        guard let value = rule.convert.map({ $0(num.v, num.unit, high) }) ?? num.v, value.isFinite else { return [] }
        let v = rule.id == "ecog" || rule.id == "pdl1_tps_percent" ? value.rounded() : value
        return [Candidate(id: rule.id, value: .number(v), method: .DETERMINISTIC, source: src(.LAB_RESULT, o, "\(name): \(num.text)", when), observedAt: when)]
    }
    let valueText = o.s("valueString") ?? textOf(o["valueCodeableConcept"])
    if valueText.isEmpty { return [] }
    return readNote(NoteDoc(text: "\(name): \(valueText)", document: .LAB_RESULT, title: name.isEmpty ? nil : name, date: when, ref: ref(o)))
}

// MARK: Medications

private func courseOf(_ r: JSONValue, _ drugs: DrugTable) -> MedicationCourse? {
    let status = r.s("status")
    if status == "entered-in-error" || status == "cancelled" || status == "not-taken" { return nil }
    let cc = r["medicationCodeableConcept"]
    let t = textOf(cc)
    let label = t.isEmpty ? (r["medicationReference"]?.s("display") ?? "") : t
    guard let drug = drugs.find(label, rxcui: codesOf(cc, RXNORM).first) else { return nil }
    var start: String?, end: String?
    switch r.type {
    case "MedicationStatement":
        start = date10(r["effectivePeriod"]?.s("start")) ?? date10(r.s("effectiveDateTime")) ?? date10(r.s("dateAsserted"))
        end = date10(r["effectivePeriod"]?.s("end"))
    case "MedicationRequest":
        let vp = r["dispenseRequest"]?["validityPeriod"]
        start = date10(vp?.s("start")) ?? date10(r.s("authoredOn")); end = date10(vp?.s("end"))
    default:
        start = date10(r["effectivePeriod"]?.s("start")) ?? date10(r.s("effectiveDateTime"))
        end = date10(r["effectivePeriod"]?.s("end")) ?? date10(r.s("effectiveDateTime"))
    }
    guard let start else { return nil }
    return MedicationCourse(drug: drug, label: label, start: start, end: end, active: status == "active", ref: ref(r))
}

private func collapse(_ courses: [MedicationCourse]) -> [MedicationCourse] {
    var order: [String] = [], byDrug: [String: [MedicationCourse]] = [:]
    for c in courses { if byDrug[c.drug.name] == nil { order.append(c.drug.name) }; byDrug[c.drug.name, default: []].append(c) }
    var out: [MedicationCourse] = []
    for name in order {
        var cur: MedicationCourse?
        for c in byDrug[name]!.enumerated().sorted(by: { $0.element.start != $1.element.start ? $0.element.start < $1.element.start : $0.offset < $1.offset }).map(\.element) {
            if var k = cur, day(c.start) - day(k.end ?? k.start) <= 90 {
                k.end = [k.end ?? k.start, c.end ?? c.start].sorted()[1]
                k.active = k.active || c.active
                cur = k
            } else {
                if let k = cur { out.append(k) }
                cur = c
            }
        }
        if let k = cur { out.append(k) }
    }
    return out
}

// MARK: Procedures and allergies

private let RADIATION = Rx(#"radiation|radiotherapy|\bsbrt\b|\bsrs\b|stereotactic|irradiation|gamma knife"#)

private func mapProcedures(_ procs: [JSONValue]) -> [Candidate] {
    let kept = procs.filter { $0.s("status") != "entered-in-error" && $0.s("status") != "not-done" }
        .filter { codesOf($0["code"], SNOMED).contains("108290001") || RADIATION.test(textOf($0["code"])) }
    let dated: [(JSONValue, String?)] = kept.map { p in
        let d: String? = date10(p["performedPeriod"]?.s("end")) ?? date10(p.s("performedDateTime")) ?? date10(p["performedPeriod"]?.s("start"))
        return (p, d)
    }
    // Newest first, stable for equal dates.
    let order = dated.indices.sorted { a, b in
        let da = dated[a].1 ?? "", db = dated[b].1 ?? ""
        return da != db ? da > db : a < b
    }
    let rad = order.map { dated[$0] }
    guard let (p, d) = rad.first else { return [] }
    let quote = textOf(p["code"])
    var out = [Candidate(id: "prior_radiation", value: .bool(true), method: .DETERMINISTIC, source: src(.PROCEDURE, p, quote, d))]
    if let d { out.append(Candidate(id: "last_radiation_date", value: .string(d), method: .DETERMINISTIC, source: src(.PROCEDURE, p, quote, d))) }
    return out
}

private func mapAllergies(_ list: [JSONValue], _ drugs: DrugTable) -> [Candidate] {
    var members: [String] = [], quotes: [String] = [], first: JSONValue?
    for a in list {
        let v = a["verificationStatus"]?.a("coding").first?.s("code")
        if v == "refuted" || v == "entered-in-error" { continue }
        let t = textOf(a["code"])
        if t.isEmpty { continue }
        let drug = drugs.find(t)
        let m: String
        if Rx("contrast|iodin|gadolin").test(t) { m = "CONTRAST_MEDIA" }
        else if drug?.classes.contains("PLATINUM") == true { m = "PLATINUM" }
        else if drug?.classes.contains("TAXANE") == true { m = "TAXANE" }
        else if Rx(#"mab\b"#).test(t) || Rx("monoclonal").test(t) { m = "MONOCLONAL_ANTIBODY" }
        else { m = "OTHER" }
        if !members.contains(m) { members.append(m) }
        quotes.append(t)
        if first == nil { first = a }
    }
    guard let first else { return [] }
    return [Candidate(id: "allergies", value: .set(members), method: .DETERMINISTIC, source: src(.ALLERGY, first, quotes.joined(separator: "; ")), complete: false)]
}

// MARK: Documents

private func kindOf(_ title: String, _ codes: [String]) -> DocumentKind {
    if codes.contains(where: { ["11526-1", "60567-5", "22637-3", "33717-0"].contains($0) }) || Rx("patholog|biopsy|surgical specimen|immunohisto").test(title) { return .PATHOLOGY_REPORT }
    if codes.contains(where: { ["18748-4", "24627-2", "24590-2"].contains($0) }) || Rx(#"\b(ct|mri|pet|x-ray|imaging|radiology|scan|echocardiogra)"#).test(title) { return .IMAGING_REPORT }
    return .CLINICAL_NOTE
}

private func notesFrom(_ r: JSONValue, _ attachments: [JSONValue?], _ title: String, _ when: String?, _ codes: [String]) -> [NoteDoc] {
    attachments.compactMap { a in
        guard let data = a?.s("data") else { return nil }
        let ct = a?.s("contentType")
        if let ct, !Rx("^text/|json|xml").test(ct) { return nil }
        guard let bytes = Data(base64Encoded: data, options: .ignoreUnknownCharacters) else { return nil }
        let raw = String(decoding: bytes, as: UTF8.self)
        let text = Rx("html|xml").test(ct ?? "") ? Rx("[ \\t]+").replace(Rx("<[^>]+>").replace(raw, with: " "), with: " ") : raw
        return NoteDoc(text: text, document: kindOf(title, codes), title: title.isEmpty ? nil : title, date: when, ref: ref(r))
    }
}

private func documentNotes(_ r: JSONValue) -> [NoteDoc] {
    if r.type == "DocumentReference" {
        if r.s("status") == "entered-in-error" { return [] }
        let t = textOf(r["type"])
        let title = t.isEmpty ? (r.s("description") ?? "") : t
        let when = date10(r.s("date")) ?? date10(r["context"]?["period"]?.s("start"))
        return notesFrom(r, r.a("content").map { $0["attachment"] }, title, when, codesOf(r["type"], LOINC))
    }
    if r.s("status") == "entered-in-error" || r.s("status") == "cancelled" { return [] }
    let title = textOf(r["code"])
    let when = date10(r.s("effectiveDateTime")) ?? date10(r.s("issued"))
    let codes = codesOf(r["code"], LOINC)
    var notes = notesFrom(r, r.a("presentedForm"), title, when, codes)
    if let c = r.s("conclusion") { notes.append(NoteDoc(text: c, document: kindOf(title, codes), title: title.isEmpty ? nil : title, date: when, ref: ref(r))) }
    return notes
}

// MARK: Entry points

public func resourcesOf(_ json: JSONValue) throws(FhirInputError) -> [JSONValue] {
    if let arr = json.arrayValue { return arr.filter { $0["resourceType"]?.stringValue != nil } }
    guard json["resourceType"]?.stringValue != nil else { throw .NOT_FHIR }
    if json.type == "Bundle" { return json.a("entry").compactMap { $0["resource"] }.filter { $0["resourceType"]?.stringValue != nil } }
    return [json]
}

public func parseFhirText(_ text: String) throws(FhirInputError) -> [JSONValue] {
    var json = RecordsJSON.parse(text)
    if json == nil {
        // NDJSON (one resource per line), as bulk exports and some portals deliver.
        let lines = text.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let parsed = lines.compactMap(RecordsJSON.parse)
        guard !lines.isEmpty, parsed.count == lines.count else { throw .NOT_JSON }
        json = .array(parsed)
    }
    let resources = try resourcesOf(json!)
    if resources.isEmpty { throw .EMPTY }
    return resources
}

public func mapFhir(_ resources: [JSONValue], now: String, drugs: DrugTable) -> FhirImport {
    var counts: [String: Int] = [:]
    for r in resources { counts[r.type, default: 0] += 1 }
    func of(_ t: String) -> [JSONValue] { resources.filter { $0.type == t } }
    var candidates: [Candidate] = []
    if let p = of("Patient").first { candidates += mapPatient(p, now) }
    let cond = mapConditions(of("Condition"))
    candidates += cond.candidates
    for o in of("Observation") { candidates += mapObservation(o) }
    candidates += mapProcedures(of("Procedure"))
    candidates += mapAllergies(of("AllergyIntolerance"), drugs)
    let courses = collapse((of("MedicationStatement") + of("MedicationRequest") + of("MedicationAdministration")).compactMap { courseOf($0, drugs) })
    let timeline = reconstruct(courses, metastaticSince: cond.metastaticSince)
    candidates += timelineCandidates(timeline, at: now)
    let notes = (of("DocumentReference") + of("DiagnosticReport")).flatMap(documentNotes)
    for n in notes { candidates += readNote(n) }
    return FhirImport(candidates: candidates, notes: notes, timeline: timeline, counts: counts)
}
