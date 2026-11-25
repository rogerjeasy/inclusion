import Foundation
import InclusionApplication
import InclusionDomain
import Testing
@testable import InclusionInfra

enum Repo {
    static let root: URL = {
        var dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        while dir.path != "/" {
            if FileManager.default.fileExists(atPath: dir.appendingPathComponent("packages/conformance/signing").path) { return dir }
            dir = dir.deletingLastPathComponent()
        }
        fatalError("repository root not found")
    }()
    static func json(_ path: String) throws -> InclusionDomain.JSONValue {
        try InclusionDomain.JSONValue.parse(String(contentsOf: root.appendingPathComponent(path), encoding: .utf8))
    }
}

// MARK: - TRI-11: the shared signing vectors, verified with CryptoKit

@Suite struct SigningVectorsTests {
    @Test func everyVectorVerifiesExactlyAsTheContractSays() throws {
        let keys = try parseSigningKeys(try Repo.json("packages/conformance/signing/test-keys.json"))
        let vectors = try #require(try Repo.json("packages/conformance/signing/vectors.json")["vectors"]?.arrayValue)
        #expect(vectors.count >= 8)
        for v in vectors {
            let name = v["name"]?.stringValue ?? "?"
            let trust = parseManifest(v["manifest"]!).map { checkManifest($0, keys: keys, allowUnsigned: false, verifier: P256Verifier()) } ?? .rejected
            if v["expect"]?.stringValue == "valid" { #expect(trust == .verified(keyId: "test-p256-1"), "\(name)") } else { #expect(trust == .rejected, "\(name)") }
        }
    }

    @Test func theProductionKeysFileParsesAndAMalformedOneTrustsNothing() throws {
        _ = try parseSigningKeys(try Repo.json("packages/conformance/signing/keys.json"))
        let bad = FileManager.default.temporaryDirectory.appendingPathComponent("keys-\(UUID().uuidString).json")
        try Data(#"{"keys":[{"keyId":"x","alg":"ECDSA_P256_SHA256","spki":"!!"}]}"#.utf8).write(to: bad)
        #expect(loadSigningKeys(bad) == nil)
        #expect(loadSigningKeys(nil) == nil)
    }

    @Test func aSignatureFromAnotherKeyOrOverOtherBytesFails() throws {
        let keys = try parseSigningKeys(try Repo.json("packages/conformance/signing/test-keys.json"))
        let valid = try #require(try Repo.json("packages/conformance/signing/vectors.json")["vectors"]?.arrayValue?.first { $0["expect"]?.stringValue == "valid" })
        let m = try #require(parseManifest(valid["manifest"]!))
        let sig = try #require(Data(base64Encoded: m.signature ?? ""))
        #expect(P256Verifier().verify(message: Data(manifestMessage(m).utf8), signature: sig, spki: keys[0].spki))
        #expect(!P256Verifier().verify(message: Data((manifestMessage(m) + "\n").utf8), signature: sig, spki: keys[0].spki))
        #expect(!P256Verifier().verify(message: Data(manifestMessage(m).utf8), signature: sig, spki: Data([0x30, 0x00])))
    }
}

// MARK: - PRV-09 / REC-14: the Keychain vault

@Suite(.serialized) struct KeychainVaultTests {
    let service = "app.inclusion.vault.tests.\(UUID().uuidString)"
    let base = FileManager.default.temporaryDirectory.appendingPathComponent("vaults-\(UUID().uuidString)", isDirectory: true)

    /// Complete file protection is unavailable while the session is locked (a locked phone, or a
    /// locked Mac running these tests unattended): then the vault must write nothing at all.
    static let protectedDataAvailable: Bool = {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("protection-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: url) }
        return (try? Data([0]).write(to: url, options: [.atomic, .completeFileProtection])) != nil
    }()

    @Test(.disabled(if: protectedDataAvailable, "protected data is available"))
    func whileLockedNothingIsWritten() async throws {
        let v = KeychainVault(owner: "locked", service: service, base: base)
        await v.set("patient", ["facts": ["her2_status": "LOW"]])
        let files = (try? FileManager.default.subpathsOfDirectory(atPath: base.path)) ?? []
        #expect(!files.contains { $0.hasSuffix(".bin") })
        #expect(await v.get("patient") == Optional<InclusionDomain.JSONValue>.none)
        await v.wipe()
    }

    @Test(.enabled(if: protectedDataAvailable, "needs an unlocked session for complete file protection"))
    func sealsEachOwnerUnderItsOwnKeyAndWipesTheKeyFirst() async throws {
        let a = KeychainVault(owner: "u1", service: service, base: base)
        let b = KeychainVault(owner: "u1.p.mom12345", service: service, base: base)
        await a.set("patient", ["facts": ["her2_status": "LOW"]])
        await b.set("patient", ["facts": ["ecog": 1]])
        #expect(await a.get("patient") == ["facts": ["her2_status": "LOW"]])
        #expect(await b.get("patient") == ["facts": ["ecog": 1]])
        // Nothing readable on disk: only nonce and ciphertext.
        let files = try FileManager.default.contentsOfDirectory(at: base, includingPropertiesForKeys: nil).flatMap {
            try FileManager.default.contentsOfDirectory(at: $0, includingPropertiesForKeys: nil)
        }
        #expect(files.count == 2)
        for f in files { #expect(!(String(data: try Data(contentsOf: f), encoding: .utf8) ?? "").contains("her2")) }
        await b.wipe()
        #expect(await b.get("patient") == nil)
        #expect(await a.get("patient") != nil, "wiping one person leaves the others")
        await a.wipe()
        #expect(await KeychainVault(owner: "u1", service: service, base: base).get("patient") == nil)
    }

    @Test func aRecordSealedUnderAnotherKeyReadsAsAbsent() async throws {
        let v = KeychainVault(owner: "u2", service: service, base: base)
        await v.set("ledger", [1, 2])
        await KeychainVault(owner: "u2", service: service + ".other", base: base).set("ledger", [3])
        #expect(await v.get("ledger") == nil, "tampered or foreign ciphertext is never data")
        await v.wipe()
    }
}

// MARK: - PRV-01 / PLT-01: routing and the tool channel, with a fake model

final class FakeBackend: JudgeBackend, @unchecked Sendable {
    var device = ModelAvailability.available
    var reply: InclusionDomain.JSONValue? = ["verdicts": [["id": "q1", "verdict": "APPLIES", "facts": ["F33"]]]]
    var delayMs = 0
    var error: Error?
    var calls: [String] = []
    func availability() -> ModelAvailability { device }
    func onDevice(_ s: DeidentifiedSummary, _ b: JudgeBatch, today: String) async throws -> InclusionDomain.JSONValue? { try await run("device") }
    func inCloud(_ s: DeidentifiedSummary, _ b: JudgeBatch, today: String, model: String) async throws -> InclusionDomain.JSONValue? { try await run("cloud:\(model)") }
    var auditReply: InclusionDomain.JSONValue = ["value": "1", "check": "1 <= 1", "verdict": "TRUE"]
    private(set) var auditPrompts: [String] = []
    func audit(_ s: DeidentifiedSummary, _ q: JudgeQuestion) async throws -> InclusionDomain.JSONValue {
        auditPrompts.append(buildAuditPrompt(s, q))
        _ = try await run("audit")
        return auditReply
    }
    private func run(_ where_: String) async throws -> InclusionDomain.JSONValue? {
        calls.append(where_)
        if delayMs > 0 { try await Task.sleep(nanoseconds: UInt64(delayMs) * 1_000_000) }
        if let error { throw error }
        return reply
    }
}

final class AskedVersions: @unchecked Sendable {
    private(set) var list: [Int] = []
    func add(_ v: Int) { list.append(v) }
}

final class Settings: ConfigPort, @unchecked Sendable {
    var value = RemoteSettings.defaults
    func settings() -> RemoteSettings { value }
    func refresh() async {}
}

@Suite struct JudgeRouterTests {
    let summary = try! summarize(["ecog": FactInput(value: 1, observedAt: "2026-11-01")], "2026-11-18")
    let batch = JudgeBatch(questions: [JudgeQuestion(label: "q1", qhash: "sha256:1", question: "ECOG 0-1?", facts: ["ecog"])])

    func router(_ b: FakeBackend, _ c: Settings = Settings()) -> JudgeRouter { JudgeRouter(backend: b, config: c, clock: SystemClock()) }

    @Test func deviceOnlyNeverReachesTheCloud() async {
        let b = FakeBackend(); b.device = .notEnabled
        let r = await router(b).judge(summary, batch, .DEVICE_ONLY)
        #expect(b.calls.isEmpty && r.source == nil && r.fallback == .unavailable)
        #expect(r.reply == .error(.sdk))
    }

    @Test func theBackupIsUsedOnlyWhenTheDeviceCantAndTheKillSwitchIsOff() async {
        let b = FakeBackend()
        #expect(await router(b).judge(summary, batch, .CLOUD_BACKUP).source == .ON_DEVICE, "the device first, always")
        b.device = .downloading
        let c = Settings(); c.value.judgeCloudModel = "gemini-x"
        let cloud = await router(b, c).judge(summary, batch, .CLOUD_BACKUP)
        #expect(cloud.source == .IN_CLOUD && cloud.fallback == .unavailable && b.calls == ["device", "cloud:gemini-x"])
        c.value.cloudBackupEnabled = false
        let off = await router(b, c).judge(summary, batch, .CLOUD_BACKUP)
        #expect(off.source == nil && off.fallback == .disabled && b.calls.count == 2)
    }

    @Test func aHybridRetryGoesStraightToTheCloudOnlyWithTheBackupOnAndTheKillSwitchOff() async {
        let b = FakeBackend()
        let c = Settings(); c.value.judgeCloudModel = "gemini-x"
        let retry = await router(b, c).judge(summary, batch, .CLOUD_BACKUP, options: JudgeOptions(cloud: true))
        #expect(retry.source == .IN_CLOUD && b.calls == ["cloud:gemini-x"], "the device is available, yet the retry skips it")
        let deviceOnly = await router(b, c).judge(summary, batch, .DEVICE_ONLY, options: JudgeOptions(cloud: true))
        #expect(deviceOnly.source == nil && deviceOnly.reply == .error(.sdk) && b.calls.count == 1)
        c.value.cloudBackupEnabled = false
        let off = await router(b, c).judge(summary, batch, .CLOUD_BACKUP, options: JudgeOptions(cloud: true))
        #expect(off.source == nil && off.fallback == .disabled && b.calls.count == 1)
    }

    @Test func aDemoLooksBackAFewTrialListsForAPackNewestFirst() async {
        let asked = AskedVersions()
        let pack = await firstDemoPack(demoPackVersions(7)) { v in asked.add(v); return v == 5 ? ["v": 1] : nil }
        #expect(pack == ["v": 1] && asked.list == [7, 6, 5])
        let none = AskedVersions()
        #expect(await firstDemoPack(demoPackVersions(7)) { v in none.add(v); return nil } == nil)
        #expect(none.list == [7, 6, 5, 4], "the current list and at most three before it")
    }

    @Test func theReplyIsTheToolCallsArgumentsAndPassesTheValidator() async {
        let r = await router(FakeBackend()).judge(summary, batch, .DEVICE_ONLY)
        guard case .tool(let args) = r.reply else { Issue.record("expected a tool reply"); return }
        #expect(validateJudgeReply(r.reply, batch, summary).map(\.reason) == [.accepted])
        #expect(args["verdicts"]?.arrayValue?.count == 1)
        let none = FakeBackend(); none.reply = nil
        #expect(validateJudgeReply(await router(none).judge(summary, batch, .DEVICE_ONLY).reply, batch, summary).map(\.verdict) == [.unknown])
    }

    @Test func aSlowOrFailingModelBecomesAnErrorNeverAGuess() async {
        let slow = FakeBackend(); slow.delayMs = 3000
        var device = router(slow); device.deviceTimeoutMs = 1000
        let started = Date()
        let r = await device.judge(summary, batch, .DEVICE_ONLY)
        #expect(r.reply == .error(.timeout) && r.fallback == .timeout && Date().timeIntervalSince(started) < 2.5)
        let busy = FakeBackend(); busy.error = NSError(domain: "x", code: 1, userInfo: [NSLocalizedDescriptionKey: "Quota exceeded (429)"])
        #expect(await router(busy).judge(summary, batch, .DEVICE_ONLY).reply == .error(.quota))
    }

    @Test func theRecordVerdictsToolIsTheOutputChannel() async throws {
        let sink = VerdictSink()
        #expect(sink.payload == Optional<InclusionDomain.JSONValue>.none)
        let tool = RecordVerdictsTool(sink: sink)
        let out = try await tool.call(arguments: .init(verdicts: [.init(id: "q1", verdict: "APPLIES", facts: ["F33"])]))
        #expect(out == "Recorded 1 answers.")
        #expect(sink.payload == JudgeTools.verdictsPayload([("q1", "APPLIES", ["F33"])]))
        #expect(try await LookUpFactTool(summary: summary).call(arguments: .init(id: "F33")) == "F33 ecog=1")
        #expect(try await DaysSinceTool(today: "2026-11-18").call(arguments: .init(date: "2026-11-08")) == "10 days have passed since 2026-11-08.")
        #expect(try await LatestLabTool(summary: summary).call(arguments: .init(name: "performance status")) == "F33 ecog=1")
    }

    @Test func theAuditRunsOnTheDeviceOnlyNeverTheCloudAndNotWithoutADeviceModel() async {
        let q = batch.questions[0]
        let none = FakeBackend(); none.device = .notEnabled
        let c = Settings(); c.value.cloudBackupEnabled = true
        let off = await router(none, c).audit(summary, q)
        #expect(off?.reply == .error(.sdk) && off?.source == nil && none.calls.isEmpty, "no device model: an error, never the cloud")
        let b = FakeBackend()
        let r = await router(b, c).audit(summary, q)
        #expect(r?.source == .ON_DEVICE && b.calls == ["audit"])
        #expect(r.map { readAuditReply($0.reply) } == .applies)
        #expect(b.auditPrompts == [buildAuditPrompt(summary, q)])
    }

    @Test func onDeviceCallsGetTheDeviceTimeoutAndTheCloudGetsJudgeTimeoutMs() async {
        #expect(router(FakeBackend()).deviceTimeoutMs == 60_000, "as on the web and Android")
        let c = Settings(); c.value.judgeTimeoutMs = 1000; c.value.cloudBackupEnabled = true
        // A device answer slower than judge_timeout_ms still arrives: that limit is the cloud's.
        let slowDevice = FakeBackend(); slowDevice.delayMs = 1500
        #expect(await router(slowDevice, c).judge(summary, batch, .DEVICE_ONLY).source == .ON_DEVICE)
        #expect(await router(slowDevice, c).audit(summary, batch.questions[0])?.source == .ON_DEVICE)
        // The cloud stays bounded by judge_timeout_ms.
        let slowCloud = FakeBackend(); slowCloud.device = .notEnabled; slowCloud.delayMs = 3000
        #expect(await router(slowCloud, c).judge(summary, batch, .CLOUD_BACKUP).reply == .error(.timeout))
    }

    @Test func aSlowOrFailingAuditBecomesAnErrorNeverAGuess() async {
        let q = batch.questions[0]
        let slow = FakeBackend(); slow.delayMs = 3000
        var device = router(slow); device.deviceTimeoutMs = 1000
        let r = await device.audit(summary, q)
        #expect(r?.reply == .error(.timeout) && r?.source == nil)
        let busy = FakeBackend(); busy.error = NSError(domain: "x", code: 1, userInfo: [NSLocalizedDescriptionKey: "busy"])
        let e = await router(busy).audit(summary, q)
        #expect(e?.reply == .error(.busy) && e?.source == nil)
    }

    @Test func theAuditReadingIsTheJsonTheAuditReaderReads() {
        let reading = AuditReading(value: "50", check: "50 is not > 50", verdict: "FALSE")
        #expect(readAuditReply(.tool(args: reading.json)) == .doesNotApply)
    }

    @Test func guidedReadingsBecomeTheJsonTheValidatorsRead() {
        #expect(InterviewReply(value: " ", quote: "x").json["value"] == .null)
        #expect(QaReply(found: true, answer: "a", cites: ["S1"]).json == ["found": true, "answer": "a", "cites": ["S1"]])
        #expect(LensReading(facts: [LensFactReading(id: "her2_status", value: "LOW", quote: "HER2 1+")]).json["facts"]?.arrayValue?.count == 1)
    }
}

// MARK: - REC-01: what HealthKit hands over

@Suite struct HealthRecordsMappingTests {
    @Test func onlyR4JsonObjectsReachTheMapper() throws {
        let records = [
            ClinicalRecordData(isR4: true, data: Data(#"{"resourceType":"Condition","id":"c1"}"#.utf8)),
            ClinicalRecordData(isR4: false, data: Data(#"{"resourceType":"Condition","id":"dstu2"}"#.utf8)),
            ClinicalRecordData(isR4: true, data: Data("not json".utf8)),
            ClinicalRecordData(isR4: true, data: Data(#"["array"]"#.utf8)),
            ClinicalRecordData(isR4: true, data: Data(#"{"resourceType":"Observation","id":"o1"}"#.utf8)),
        ]
        let text = clinicalRecordsJSON(records)
        let parsed = try InclusionDomain.JSONValue.parse(text)
        #expect(parsed.arrayValue?.compactMap { $0["id"]?.stringValue } == ["c1", "o1"])
        #expect(clinicalRecordsJSON(records, limit: 1) == #"[{"resourceType":"Condition","id":"c1"}]"#)
        #expect(clinicalRecordsJSON([]) == "[]")
    }
}
