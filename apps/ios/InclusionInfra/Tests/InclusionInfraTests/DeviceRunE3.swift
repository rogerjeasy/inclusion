// The E3 on-device evaluation run on Apple's model (OPS-08): the harness's judge batches
// (eval/scripts/export-device-tasks.ts, format inclusion-device-tasks-1) answered through the app's
// own judge path, DEVICE_ONLY: JudgeRouter (routing, judge_timeout_ms, error mapping) over
// OnDeviceJudge, the device half of AILogicJudgeBackend (the recordVerdicts tool prompt and tools on
// SystemLanguageModel, then the guided AuditReading). Which answers are audited is decided as
// screening decides it (UseCases.swift): validateJudgeReply, then auditTargets, one at a time, only
// for an answer computed on the device. It writes only raw replies (inclusion-device-run-1) with the
// hash of the prompt each one answered; eval/scripts/run-eval.ts re-scores them, and any reply to a
// prompt other than the harness's counts as not measured.
//
// Not part of `swift test`: it runs only when INCLUSION_DEVICE_TASKS names a tasks file, and it fails
// (never fakes an answer) when Apple's on-device model is not available.
//   pnpm --filter @inclusion/eval exec tsx scripts/export-device-tasks.ts --out /tmp/e3-tasks.json
//   INCLUSION_DEVICE_TASKS=/tmp/e3-tasks.json [INCLUSION_DEVICE_RUN=/tmp/run.json] [INCLUSION_JUDGE_TIMEOUT_MS=60000] \
//     swift test --filter DeviceRunE3
//   pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend device --import /tmp/run.json
// Synthetic patients only; nothing leaves the device.
import Foundation
import InclusionApplication
@testable import InclusionDomain
import Testing
@testable import InclusionInfra

/// cyrb53, exactly as eval/harness/model.ts computes promptHash (over UTF-16 code units).
func evalPromptHash(_ text: String) -> String {
    var h1: UInt32 = 0xdeadbeef, h2: UInt32 = 0x41c6ce57
    for ch in text.utf16 {
        h1 = (h1 ^ UInt32(ch)) &* 2654435761
        h2 = (h2 ^ UInt32(ch)) &* 1597334677
    }
    h1 = ((h1 ^ (h1 >> 16)) &* 2246822507) ^ ((h2 ^ (h2 >> 13)) &* 3266489909)
    h2 = ((h2 ^ (h2 >> 16)) &* 2246822507) ^ ((h1 ^ (h1 >> 13)) &* 3266489909)
    let n = 4294967296 * UInt64(2097151 & h2) + UInt64(h1)
    let hex = String(n, radix: 16)
    return String(repeating: "0", count: max(0, 14 - hex.count)) + hex
}

// MARK: - inclusion-device-tasks-1

struct DeviceTasksFile: Decodable {
    struct Line: Decodable { let label: String; let factId: String; let unknown: Bool; let text: String }
    struct Summary: Decodable { let text: String; let lines: [Line] }
    struct Question: Decodable { let label: String; let qhash: String; let question: String; let facts: [String] }
    struct Batch: Decodable { let questions: [Question] }
    struct Audit: Decodable { let label: String; let id: String; let promptHash: String }
    struct Task: Decodable { let id: String; let promptHash: String; let summary: Summary; let batch: Batch; let audits: [Audit] }
    let format: String
    let backend: String
    let benchmark: String
    let today: String
    let batches: [Task]
}

extension DeviceTasksFile.Task {
    var deidentified: DeidentifiedSummary {
        DeidentifiedSummary(lines: summary.lines.map { SummaryLine(label: $0.label, factId: $0.factId, unknown: $0.unknown, text: $0.text) })
    }
    var judgeBatch: JudgeBatch {
        JudgeBatch(questions: batch.questions.map { JudgeQuestion(label: $0.label, qhash: $0.qhash, question: $0.question, facts: $0.facts) })
    }
}

// MARK: - inclusion-device-run-1

/// A JudgeReply in the harness's ModelReply shape (eval/harness/model.ts).
func modelReply(_ r: JudgeReply) -> JSONValue {
    switch r {
    case .text(let t): ["kind": "TEXT", "text": .string(t)]
    case .tool(let args): ["kind": "TOOL", "args": args]
    case .error(let e): ["kind": "ERROR", "error": .string(e.rawValue)]
    }
}

func deviceReply(id: String, prompt: String, _ r: JudgeResult, ms: Int) -> JSONValue {
    ["kind": "judge", "id": .string(id), "promptHash": .string(evalPromptHash(prompt)), "reply": modelReply(r.reply),
     "source": r.source.map { .string($0.rawValue) } ?? .null, "ms": .number(Double(ms))]
}

struct BenchmarkClock: Clock {
    let day: String
    func nowIso() -> String { "\(day)T12:00:00.000Z" }
    func today() -> String { day }
}

/// The ledger the router's device half appends to; nothing here is patient data.
actor CountingLedger: LedgerPort {
    var count = 0
    func bind(_ vault: VaultPort?) async {}
    func append(_ entry: NewLedgerEntry) async { count += 1 }
    func list() async -> [LedgerEntry] { [] }
}

/// The app's on-device judge as a JudgeBackend with no cloud method behind it.
struct DeviceOnlyJudgeBackend: JudgeBackend {
    let device: OnDeviceJudge
    func availability() -> ModelAvailability { OnDeviceModel.availability() }
    func onDevice(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String) async throws -> JSONValue? {
        try await device.judge(summary, batch, today: today)
    }
    func inCloud(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, today: String, model: String) async throws -> JSONValue? {
        throw CloudUnavailable()
    }
    func audit(_ summary: DeidentifiedSummary, _ question: JudgeQuestion) async throws -> JSONValue {
        try await device.audit(summary, question)
    }
}

let deviceTasksPath = ProcessInfo.processInfo.environment["INCLUSION_DEVICE_TASKS"]

@Suite struct DeviceRunE3Support {
    @Test func promptHashIsTheHarnessHash() {
        // Values from eval/harness/model.ts promptHash.
        #expect(evalPromptHash("") == "0bdcb81aee8d83")
        #expect(evalPromptHash("abc") == "11f9f91ac18c8d")
        #expect(evalPromptHash("q1 ANC ≥ 1.5 x10⁹/L (id q1…) 🧪") == "1ff96f6b698266")
    }

    @Test func repliesHaveTheHarnessShape() {
        #expect(modelReply(.tool(args: ["verdicts": []])) == ["kind": "TOOL", "args": ["verdicts": []]])
        #expect(modelReply(.error(.timeout)) == ["kind": "ERROR", "error": "TIMEOUT"])
        let r = deviceReply(id: "e3:p01:b1", prompt: "abc", JudgeResult(reply: .error(.sdk), source: nil), ms: 5)
        #expect(r["source"] == .null && r["promptHash"] == "11f9f91ac18c8d")
    }
}

@Suite(.serialized) struct DeviceRunE3 {
    @Test(.enabled(if: deviceTasksPath != nil, "set INCLUSION_DEVICE_TASKS to a tasks file to run E3 on this device"))
    func runE3OnAppleFoundationModels() async throws {
        let path = try #require(deviceTasksPath)
        let tasks = try JSONDecoder().decode(DeviceTasksFile.self, from: Data(contentsOf: URL(fileURLWithPath: path)))
        try #require(tasks.format == "inclusion-device-tasks-1" && tasks.backend == "apple-foundation-models", "not an iOS tasks file")
        try #require(OnDeviceModel.availability() == .available, "Apple's on-device model is not available: \(OnDeviceModel.availability())")

        let config = Settings()
        config.value.cloudBackupEnabled = false // DEVICE_ONLY never reaches the cloud anyway
        // judge_timeout_ms as Remote Config could set it (the app clamps it to 1000...60000); the
        // default is the shipped 8000. A run with another value says so in its model name.
        let shipped = config.value.judgeTimeoutMs
        if let ms = ProcessInfo.processInfo.environment["INCLUSION_JUDGE_TIMEOUT_MS"].flatMap(Int.init) {
            try #require((1000...60_000).contains(ms), "judge_timeout_ms must be 1000...60000")
            config.value.judgeTimeoutMs = ms
        }
        let timeout = config.value.judgeTimeoutMs
        let ledger = CountingLedger()
        var router = JudgeRouter(backend: DeviceOnlyJudgeBackend(device: OnDeviceJudge(ledger: ledger)), config: config, clock: BenchmarkClock(day: tasks.today))
        router.deviceTimeoutMs = timeout // on-device calls use the device timeout (60 s by default)

        let os = ProcessInfo.processInfo.operatingSystemVersion
        let startedAt = ISO8601DateFormatter.withFractionalSeconds.string(from: Date())
        var replies: [JSONValue] = []
        var mismatched: [String] = []
        var audits = 0, errors = 0
        let clock = ContinuousClock()
        for (i, t) in tasks.batches.enumerated() {
            let summary = t.deidentified, batch = t.judgeBatch
            try #require(summary.text == t.summary.text, "summary \(t.id) does not rebuild")
            // The prompt OnDeviceJudge sends (buildJudgeToolPrompt), hashed as the harness hashes its own.
            let prompt = buildJudgeToolPrompt(summary, batch)
            if evalPromptHash(prompt) != t.promptHash { mismatched.append(t.id) }
            let t0 = clock.now
            let r = await router.judge(summary, batch, .DEVICE_ONLY)
            replies.append(deviceReply(id: t.id, prompt: prompt, r, ms: (clock.now - t0).milliseconds))
            if case .error = r.reply { errors += 1 }
            print("E3 batch \(i + 1)/\(tasks.batches.count) \(t.id): \(r.reply.kindName) \(r.source?.rawValue ?? "-")")
            // As screening does: every accepted, definite answer computed on the device, one at a time.
            guard r.source == .ON_DEVICE else { continue }
            for q in auditTargets(validateJudgeReply(r.reply, batch, summary), batch) {
                let a = try #require(t.audits.first { $0.label == q.label }, "no audit task for \(t.id) \(q.label)")
                let auditPrompt = buildAuditPrompt(summary, q)
                if evalPromptHash(auditPrompt) != a.promptHash { mismatched.append(a.id) }
                let t1 = clock.now
                guard let ar = await router.audit(summary, q) else { break }
                replies.append(deviceReply(id: a.id, prompt: auditPrompt, ar, ms: (clock.now - t1).milliseconds))
                audits += 1
                if case .error = ar.reply { errors += 1 }
            }
        }

        let run: JSONValue = [
            "format": "inclusion-device-run-1",
            "backend": "apple-foundation-models",
            "model": .string("Apple Foundation Models (macOS \(os.majorVersion)\(timeout == shipped ? "" : ", judge_timeout_ms \(timeout)"))"),
            "device": .string("macOS \(os.majorVersion)"),
            "startedAt": .string(startedAt),
            "finishedAt": .string(ISO8601DateFormatter.withFractionalSeconds.string(from: Date())),
            "benchmarks": [.string(tasks.benchmark)],
            "replies": .array(replies),
        ]
        let out = ProcessInfo.processInfo.environment["INCLUSION_DEVICE_RUN"].map { URL(fileURLWithPath: $0) }
            ?? URL(fileURLWithPath: path).deletingLastPathComponent()
                .appendingPathComponent("device-run-\(startedAt.prefix(10))-apple-foundation-models.json")
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        try (encoder.encode(run) + Data("\n".utf8)).write(to: out)
        print("E3: \(tasks.batches.count) judge calls, \(audits) audit calls, \(errors) errors, \(await ledger.count) on-device answers -> \(out.path)")
        #expect(mismatched == [], "these prompts differ from the harness's; the replay will count them STALE")
    }
}

extension JudgeReply {
    var kindName: String {
        switch self {
        case .text: "TEXT"
        case .tool: "TOOL"
        case .error(let e): "ERROR \(e.rawValue)"
        }
    }
}

extension Duration {
    var milliseconds: Int { Int(components.seconds * 1000 + components.attoseconds / 1_000_000_000_000_000) }
}

extension ISO8601DateFormatter {
    static var withFractionalSeconds: ISO8601DateFormatter {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }
}
