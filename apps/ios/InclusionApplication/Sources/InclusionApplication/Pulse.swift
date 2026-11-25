// Daily Pulse on iOS (mirror apps/web/src/application/pulse and the Android PulseController).
// Check-ins live in the patient's encrypted vault record as `pulse`, in the web's JSON shape. The
// free text is read on the device only (DeviceTask.pulse, guided generation); every item must quote
// the person's words verbatim. Red/amber/green comes from the deterministic engine; the model never
// triages.
import Foundation
import InclusionDomain

// MARK: - Free text

public let maxPulseText = 600

public func cleanPulseText(_ raw: String) -> String {
    String(raw.split(whereSeparator: \.isWhitespace).joined(separator: " ").prefix(maxPulseText))
}

public func pulseTextPrompt(_ text: String) -> String {
    let list = pulseSymptoms.map { "\($0): rated on \((pulseSymptomAttributes[$0] ?? []).joined(separator: ", "))" }.joined(separator: "\n")
    return [
        "You read one short symptom diary entry from a person with cancer and grade the symptoms it names.",
        "Only grade a symptom the entry states. Do not guess and do not give advice.",
        "Copy the exact words that state each symptom into \"quote\".",
        "Scales (PRO-CTCAE): severity 1 mild, 2 moderate, 3 severe, 4 very severe.",
        "frequency 1 rarely, 2 occasionally, 3 frequently, 4 almost constantly.",
        "interference with usual or daily activities (eating counts): 1 a little bit, 2 somewhat, 3 quite a bit, 4 very much.",
        "Ignore temperatures and numbers; they are read separately.",
        "", "SYMPTOMS AND THEIR ATTRIBUTES", list, "", "ENTRY", text,
    ].joined(separator: "\n")
}

public struct PulseReading: Sendable, Equatable {
    public let items: [PulseItem]
    public let rejected: Int
}

private func squash(_ s: String) -> String { s.split(whereSeparator: \.isWhitespace).joined(separator: " ").lowercased() }

/// Validates the on-device reading ({"items":[{symptom, attribute, value, quote}]}) against the words.
public func validatePulseText(_ reply: JSONValue, _ text: String) -> PulseReading {
    guard let list = reply["items"]?.arrayValue else { return PulseReading(items: [], rejected: 0) }
    let haystack = squash(text)
    var seen = Set<String>()
    var items: [PulseItem] = []
    var rejected = 0
    for raw in list.prefix(20) {
        let s = raw["symptom"]?.stringValue.flatMap { pulseSymptoms.contains($0) ? $0 : nil }
        let a = raw["attribute"]?.stringValue.flatMap { attr in s.flatMap { pulseSymptomAttributes[$0]?.contains(attr) == true ? attr : nil } }
        let v = raw["value"]?.finiteNumber
        let q = String((raw["quote"]?.stringValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))
        guard let s, let a, let v, v == v.rounded(), v >= 1, v <= 4, q.count >= 2, haystack.contains(squash(q)) else { rejected += 1; continue }
        guard seen.insert("\(s):\(a)").inserted else { continue }
        items.append(PulseItem(symptom: s, attribute: a, value: Int(v), quote: q))
    }
    return PulseReading(items: items, rejected: rejected)
}

public struct TemperatureReading: Sendable, Equatable {
    public let celsius: Double
    public let quote: String
}

/// A body temperature written in the entry, read by a rule (mirror of the web's readTemperature).
public func readTemperature(_ text: String) -> TemperatureReading? {
    guard let re = try? NSRegularExpression(pattern: "(\\d{2,3}(?:[.,]\\d{1,2})?)\\s*(°|º|degrees?|deg)?\\s*([CF])?(?!\\d)", options: [.caseInsensitive]) else { return nil }
    let ns = text as NSString
    var best: TemperatureReading?
    for m in re.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
        guard let n = Double(ns.substring(with: m.range(at: 1)).replacingOccurrences(of: ",", with: ".")) else { continue }
        let unit = m.range(at: 3).location == NSNotFound ? "" : ns.substring(with: m.range(at: 3)).uppercased()
        let c: Double?
        if unit == "F" || (unit.isEmpty && n >= 93 && n <= 109.4) { c = cleanTemperature(fahrenheitToCelsius(n)) }
        else if unit == "C" || (n >= 34 && n <= 43) { c = cleanTemperature(n) }
        else { c = nil }
        guard let c else { continue }
        if best == nil || c > best!.celsius {
            best = TemperatureReading(celsius: c, quote: ns.substring(with: m.range).trimmingCharacters(in: .whitespaces))
        }
    }
    return best
}

// MARK: - State (web JSON shape)

public struct ClinicContact: Sendable, Equatable {
    public var name: String?, afterHours: String, daytime: String?
    public init(name: String?, afterHours: String, daytime: String?) { self.name = name; self.afterHours = afterHours; self.daytime = daytime }
}
public struct PulseReminderSetting: Sendable, Equatable { public var enabled: Bool, time: String, lastShownOn: String? }
public struct DriftDismissal: Sendable, Equatable { public let fact: String, value: Int, until: String }

public struct PulseState: Sendable, Equatable {
    public var checkins: [CheckIn] = []
    public var clinic: ClinicContact?
    public var reminder: PulseReminderSetting?
    public var dismissed: [DriftDismissal] = []
    public var seededFrom: String?
    public init() {}
}

public let defaultReminderTime = "19:00"
public let pulseReminderId = "pulse-daily"

public func cleanPhone(_ raw: String) -> String? {
    let t = String(raw.trimmingCharacters(in: .whitespacesAndNewlines).prefix(32))
    let digits = t.filter(\.isNumber).count
    let allowed = CharacterSet(charactersIn: "+0123456789 ().-")
    return !t.isEmpty && t.unicodeScalars.allSatisfy(allowed.contains) && (3...15).contains(digits) ? t : nil
}

/// (hour, minute) for HH:MM, or nil.
public func reminderTime(_ t: String) -> (Int, Int)? {
    let parts = t.split(separator: ":")
    guard parts.count == 2, parts[0].count == 2, parts[1].count == 2, let h = Int(parts[0]), let m = Int(parts[1]), (0...23).contains(h), (0...59).contains(m) else { return nil }
    return (h, m)
}

public enum PulseJSON {
    private static let date = try! NSRegularExpression(pattern: "^\\d{4}-\\d{2}-\\d{2}$")
    private static func isDate(_ s: String) -> Bool { date.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) != nil }
    private static func int(_ j: JSONValue?) -> Int? { j?.finiteNumber.flatMap { $0 == $0.rounded() ? Int($0) : nil } }

    public static func decode(_ raw: JSONValue?) -> PulseState {
        var s = PulseState()
        guard let o = raw, o["v"]?.finiteNumber == 1, let list = o["checkins"]?.arrayValue else { return s }
        s.checkins = list.compactMap { c -> CheckIn? in
            guard let d = c["date"]?.stringValue, isDate(d) else { return nil }
            var ratings: PulseRatings = [:]
            for (sym, r) in c["ratings"]?.objectValue ?? [:] {
                let kept = (r.objectValue ?? [:]).compactMapValues { v -> Int? in int(v).flatMap { (1...4).contains($0) ? $0 : nil } }
                if !kept.isEmpty { ratings[sym] = kept }
            }
            let items = (c["items"]?.arrayValue ?? []).compactMap { i -> PulseItem? in
                guard let sy = i["symptom"]?.stringValue, let a = i["attribute"]?.stringValue, let v = int(i["value"]) else { return nil }
                return PulseItem(symptom: sy, attribute: a, value: v, quote: i["quote"]?.stringValue ?? "")
            }
            let triage = c["triage"].flatMap { t -> StoredTriage? in
                guard let l = t["level"]?.stringValue.flatMap(TriageLevel.init(rawValue:)) else { return nil }
                return StoredTriage(level: l, rules: (t["rules"]?.arrayValue ?? []).compactMap(\.stringValue), revision: int(t["revision"]) ?? 0)
            }
            let note = c["note"]?.stringValue.flatMap { $0.isEmpty ? nil : $0 }
            return CheckIn(date: d, at: c["at"]?.stringValue ?? "\(d)T12:00:00.000Z", ratings: ratings,
                           temperatureC: c["temperatureC"]?.finiteNumber.flatMap(cleanTemperature), note: note, items: items, triage: triage,
                           weightKg: c["weightKg"]?.finiteNumber.flatMap(cleanWeight))
        }.sorted { $0.date < $1.date }
        if let c = o["clinic"], let after = c["afterHours"]?.stringValue {
            s.clinic = ClinicContact(name: c["name"]?.stringValue, afterHours: after, daytime: c["daytime"]?.stringValue)
        }
        if let r = o["reminder"] {
            s.reminder = PulseReminderSetting(enabled: r["enabled"] == true, time: r["time"]?.stringValue ?? defaultReminderTime, lastShownOn: r["lastShownOn"]?.stringValue)
        }
        s.dismissed = (o["dismissed"]?.arrayValue ?? []).compactMap { d in
            guard let f = d["fact"]?.stringValue, let v = int(d["value"]), let u = d["until"]?.stringValue else { return nil }
            return DriftDismissal(fact: f, value: v, until: u)
        }
        s.seededFrom = o["seededFrom"]?.stringValue
        return s
    }

    public static func encode(_ s: PulseState) -> JSONValue {
        let checkins: [JSONValue] = s.checkins.map { c in
            var x: [String: JSONValue] = ["date": .string(c.date), "at": .string(c.at)]
            var ratings: [String: JSONValue] = [:]
            for (sym, r) in c.ratings {
                let kept = r.filter { $0.value > 0 }
                if !kept.isEmpty { ratings[sym] = .object(kept.mapValues { .number(Double($0)) }) }
            }
            x["ratings"] = .object(ratings)
            if let t = c.temperatureC { x["temperatureC"] = .number(t) }
            if let w = c.weightKg { x["weightKg"] = .number(w) }
            if let n = c.note { x["note"] = .string(n) }
            if !c.items.isEmpty {
                x["items"] = .array(c.items.map { .object(["symptom": .string($0.symptom), "attribute": .string($0.attribute), "value": .number(Double($0.value)), "quote": .string($0.quote)]) })
            }
            if let t = c.triage {
                x["triage"] = .object(["level": .string(t.level.rawValue), "rules": .array(t.rules.map(JSONValue.string)), "revision": .number(Double(t.revision))])
            }
            return .object(x)
        }
        var o: [String: JSONValue] = ["v": 1, "checkins": .array(checkins)]
        if let c = s.clinic {
            var x: [String: JSONValue] = ["afterHours": .string(c.afterHours)]
            if let n = c.name { x["name"] = .string(n) }
            if let d = c.daytime { x["daytime"] = .string(d) }
            o["clinic"] = .object(x)
        }
        if let r = s.reminder {
            var x: [String: JSONValue] = ["enabled": .bool(r.enabled), "time": .string(r.time)]
            if let l = r.lastShownOn { x["lastShownOn"] = .string(l) }
            o["reminder"] = .object(x)
        }
        if !s.dismissed.isEmpty {
            o["dismissed"] = .array(s.dismissed.map { .object(["fact": .string($0.fact), "value": .number(Double($0.value)), "until": .string($0.until)]) })
        }
        if let f = s.seededFrom { o["seededFrom"] = .string(f) }
        return .object(o)
    }
}

// MARK: - Synthetic demo history (mirror apps/web/src/application/pulse/samples.ts)

public let rosaDemoText = "mouth sores, can't eat much, felt hot last night 38.4"
public let demoClinic = ClinicContact(name: "Synthetic Cancer Center (demo)", afterHours: "(555) 010-0142", daytime: "(555) 010-0100")

private struct SeedDay { let ago: Int; let ratings: PulseRatings; var temperatureC: Double? = nil; var note: String? = nil; var items: [PulseItem] = [] }

private let seeds: [String: [SeedDay]] = [
    "rosa": [
        SeedDay(ago: 6, ratings: ["fatigue": ["severity": 1, "interference": 1]], temperatureC: 36.8),
        SeedDay(ago: 5, ratings: ["fatigue": ["severity": 2, "interference": 3]], temperatureC: 37.0),
        SeedDay(ago: 4, ratings: ["fatigue": ["severity": 2, "interference": 3], "nausea": ["frequency": 1, "severity": 1]]),
        SeedDay(ago: 3, ratings: ["fatigue": ["severity": 3, "interference": 3], "decreased_appetite": ["severity": 1, "interference": 1]], temperatureC: 37.3),
        SeedDay(ago: 2, ratings: ["fatigue": ["severity": 3, "interference": 3], "decreased_appetite": ["severity": 2, "interference": 1], "mouth_sores": ["severity": 1]]),
        SeedDay(ago: 1, ratings: ["fatigue": ["severity": 3, "interference": 3]], temperatureC: 38.4, note: rosaDemoText, items: [
            PulseItem(symptom: "mouth_sores", attribute: "severity", value: 2, quote: "mouth sores"),
            PulseItem(symptom: "mouth_sores", attribute: "interference", value: 2, quote: "can't eat much"),
            PulseItem(symptom: "decreased_appetite", attribute: "interference", value: 2, quote: "can't eat much"),
        ]),
    ],
    "daniel": [
        SeedDay(ago: 4, ratings: ["numbness_tingling": ["severity": 1, "interference": 1]]),
        SeedDay(ago: 3, ratings: ["numbness_tingling": ["severity": 1, "interference": 1]], temperatureC: 36.9),
        SeedDay(ago: 2, ratings: ["numbness_tingling": ["severity": 2, "interference": 1], "fatigue": ["severity": 1, "interference": 1]]),
        SeedDay(ago: 1, ratings: ["numbness_tingling": ["severity": 2, "interference": 1]], temperatureC: 37.1),
    ],
    "mei": [
        SeedDay(ago: 3, ratings: ["fatigue": ["severity": 1]]),
        SeedDay(ago: 2, ratings: ["diarrhea": ["frequency": 1], "fatigue": ["severity": 1]]),
        SeedDay(ago: 1, ratings: ["diarrhea": ["frequency": 2], "fatigue": ["severity": 1]], temperatureC: 37.4),
    ],
]

public func samplePulse(_ id: String, today: String, program: TriageProgram) -> PulseState {
    let days = lastDays(today, 8)
    var checkins: [CheckIn] = []
    for d in seeds[id] ?? [] {
        let i = days.count - 1 - d.ago
        guard days.indices.contains(i) else { continue }
        let date = days[i]
        var base = CheckIn(date: date, at: "\(date)T19:05:00.000Z", ratings: mergeItems(d.ratings, d.items), temperatureC: d.temperatureC, note: d.note, items: d.items)
        let r = triage(program, checkins + [base], date)
        base.triage = StoredTriage(level: r.level, rules: r.fired.map(\.id), revision: r.revision)
        checkins.append(base)
    }
    var s = PulseState()
    s.checkins = checkins
    s.clinic = demoClinic
    s.reminder = PulseReminderSetting(enabled: false, time: defaultReminderTime, lastShownOn: nil)
    s.seededFrom = id
    return s
}

// MARK: - Controller

public struct CheckInDraft: Sendable {
    public var ratings: PulseRatings, temperatureC: Double?, note: String?, items: [PulseItem], weightKg: Double?
    public init(ratings: PulseRatings, temperatureC: Double? = nil, note: String? = nil, items: [PulseItem] = [], weightKg: Double? = nil) {
        self.ratings = ratings; self.temperatureC = temperatureC; self.note = note; self.items = items; self.weightKg = weightKg
    }
}

public struct TextReading: Sendable, Equatable {
    public let items: [PulseItem], rejected: Int, temperature: TemperatureReading?, model: Bool
}

@MainActor @Observable
public final class PulseController {
    private let patient: PatientController
    private let device: DeviceModelPort
    private let clock: Clock
    private let notifications: NotificationsPort?
    private let shipped: TriageProgram
    private let reminderBody: String
    /// The triage program from the loaded trial bundle (unvalidated), once read.
    public private(set) var bundled: JSONValue?

    public init(patient: PatientController, device: DeviceModelPort, clock: Clock, notifications: NotificationsPort?, shipped: TriageProgram, reminderBody: String) {
        self.patient = patient; self.device = device; self.clock = clock; self.notifications = notifications; self.shipped = shipped; self.reminderBody = reminderBody
    }

    public var program: TriageProgram { TriageProgram.newest(shipped, bundled) }
    public var state: PulseState { PulseJSON.decode(patient.state.pulse) }
    public var today: String { clock.today() }
    public var todayCheckIn: CheckIn? { state.checkins.first { $0.date == today } }
    public var result: TriageResult? { todayCheckIn.map { _ in triage(program, state.checkins, today) } }
    public var story: SymptomStory { symptomStory(state.checkins, today) }
    public var agenda: [AgendaContribution] { pulseAgendaItems(state.checkins, today).map(AgendaContribution.init(pulse:)) }
    /// Tiring days in a row, when the visit agenda asks about daily activity (else nil).
    public var activityDays: Int? {
        guard case .number(let n) = pulseAgendaItems(state.checkins, today).first(where: { $0.id == "pulse-activity" })?.params["days"] else { return nil }
        return Int(n)
    }
    /// The first and latest weights of the last 30 days (nil with fewer than two).
    public var weight: WeightChange? { weightChange(state.checkins, today) }
    public var drift: [DriftProposal] {
        let s = state
        var ecog: Int?
        if let f = patient.state.facts["ecog"], f.status == .CONFIRMED, let n = f.value.finiteNumber { ecog = Int(n) }
        return driftProposals(s.checkins, today, ecog).filter { p in !s.dismissed.contains { $0.fact == p.fact && $0.value == p.value && $0.until >= today } }
    }

    public func setBundled(_ program: JSONValue?) { bundled = program }

    private func change(_ f: (inout PulseState) -> Void) {
        patient.updatePulse { raw in var s = PulseJSON.decode(raw); f(&s); return PulseJSON.encode(s) }
    }

    /// Demo: each synthetic patient brings a few days of synthetic check-ins, once per instance.
    public func seedDemoIfNeeded() {
        guard patient.ready, patient.isDemo, let id = patient.state.sampleId, state.seededFrom != id else { return }
        let seed = samplePulse(id, today: today, program: program)
        change { s in
            let mine = s.checkins
            s.checkins = (seed.checkins.filter { c in !mine.contains { $0.date == c.date } } + mine).sorted { $0.date < $1.date }
            s.clinic = s.clinic ?? seed.clinic
            s.reminder = s.reminder ?? seed.reminder
            s.seededFrom = id
        }
    }

    /// Reads the person's words on the device. Nil: nothing found.
    public func readText(_ raw: String) async -> TextReading? {
        let text = cleanPulseText(raw)
        guard !text.isEmpty else { return nil }
        let temperature = readTemperature(text)
        var reading = PulseReading(items: [], rejected: 0)
        var model = false
        if await device.availability() == .available, let reply = try? await device.generate(.pulse, pulseTextPrompt(text)) {
            reading = validatePulseText(reply, text)
            model = true
        }
        if reading.items.isEmpty && temperature == nil { return nil }
        return TextReading(items: reading.items, rejected: reading.rejected, temperature: temperature, model: model)
    }

    @discardableResult
    public func save(_ draft: CheckInDraft) -> TriageResult {
        let note = draft.note?.trimmingCharacters(in: .whitespacesAndNewlines)
        var base = CheckIn(date: today, at: clock.nowIso(), ratings: mergeItems(draft.ratings, draft.items), temperatureC: draft.temperatureC,
                           note: note?.isEmpty == false ? note : nil, items: draft.items, weightKg: draft.weightKg)
        let r = triage(program, state.checkins.filter { $0.date != today } + [base], today)
        base.triage = StoredTriage(level: r.level, rules: r.fired.map(\.id), revision: r.revision)
        change { s in s.checkins = (s.checkins.filter { $0.date != base.date } + [base]).sorted { $0.date < $1.date }.suffix(400).map { $0 } }
        return r
    }

    public func setClinic(name: String, afterHours: String, daytime: String) -> Bool {
        guard let after = cleanPhone(afterHours) else { return false }
        let day: String?
        if daytime.trimmingCharacters(in: .whitespaces).isEmpty { day = nil } else { guard let d = cleanPhone(daytime) else { return false }; day = d }
        let n = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
        change { $0.clinic = ClinicContact(name: n.isEmpty ? nil : n, afterHours: after, daytime: day) }
        return true
    }

    public func setReminder(_ enabled: Bool, time: String? = nil) async {
        let t = time.flatMap { reminderTime($0) != nil ? $0 : nil } ?? state.reminder?.time ?? defaultReminderTime
        change { $0.reminder = PulseReminderSetting(enabled: enabled, time: t, lastShownOn: nil) }
        await notifications?.cancel([pulseReminderId])
        if enabled, let (h, m) = reminderTime(t) {
            _ = await notifications?.requestAuthorization(provisional: false)
            _ = await notifications?.scheduleDaily(id: pulseReminderId, hour: h, minute: m, body: reminderBody)
        }
    }

    public func confirmDrift(_ p: DriftProposal) {
        patient.answerInterview("ecog", FactInput(value: .number(Double(p.value)), observedAt: today))
    }

    public func dismissDrift(_ p: DriftProposal) {
        let until = parseIsoDate(today).map { formatIsoDate(addDays($0, 7)) } ?? today
        let t = today
        change { s in s.dismissed = s.dismissed.filter { $0.until >= t } + [DriftDismissal(fact: p.fact, value: p.value, until: until)] }
    }
}

extension AgendaContribution {
    /// Daily Pulse's domain agenda item, in Visit Loop's shape (same fields, same JSON params).
    init(pulse p: PulseAgendaItem) {
        self.init(
            id: p.id, kind: AgendaKind(rawValue: p.kind.rawValue) ?? .symptom, urgency: p.urgency, messageKey: p.messageKey,
            params: p.params.mapValues { v in
                switch v {
                case .number(let n): .number(n)
                case .text(let t): .string(t)
                }
            },
            sourceRef: p.sourceRef)
    }
}
