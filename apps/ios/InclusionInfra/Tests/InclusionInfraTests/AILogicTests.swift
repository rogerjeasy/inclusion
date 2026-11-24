// The model adapter (AILogic.swift: Apple's SystemLanguageModel on the device, Firebase AI Logic's
// GeminiLanguageModel in the cloud): the inference modes the app applies, the ONLY_ON_DEVICE device
// tasks and their ledger lines, and a sweep that keeps every model session inside the adapter. Plus the
// on-device page reader (Vision text recognition) on a synthetic page it drew itself.
import Foundation
import InclusionApplication
import InclusionDomain
import Testing
@testable import InclusionInfra

final class FakeGenerator: DeviceGenerator, @unchecked Sendable {
    var device = ModelAvailability.available
    var calls: [DeviceTask] = []
    var fails = false
    func availability() -> ModelAvailability { device }
    func prewarm() {}
    func generate(_ task: DeviceTask, _ prompt: String) async throws -> InclusionDomain.JSONValue {
        calls.append(task)
        if fails { throw CloudUnavailable() }
        return ["ok": true]
    }
}

@Suite struct AILogicTests {
    @Test func onlyOnDeviceNeverListsTheCloud() {
        for device in [true, false] {
            for cloud in [true, false] {
                #expect(!inferenceOrder(.onlyOnDevice, deviceAvailable: device, cloudAllowed: cloud).contains(.IN_CLOUD))
            }
        }
        #expect(inferenceOrder(.onlyOnDevice, deviceAvailable: false, cloudAllowed: true).isEmpty)
        #expect(inferenceOrder(.preferOnDevice, deviceAvailable: true, cloudAllowed: true) == [.ON_DEVICE, .IN_CLOUD])
        #expect(inferenceOrder(.preferOnDevice, deviceAvailable: false, cloudAllowed: true) == [.IN_CLOUD])
        #expect(inferenceOrder(.preferInCloud, deviceAvailable: true, cloudAllowed: true) == [.IN_CLOUD, .ON_DEVICE])
        #expect(inferenceOrder(.preferInCloud, deviceAvailable: true, cloudAllowed: false) == [.ON_DEVICE])
    }

    @Test func theModesMatchTheWebAndAndroid() {
        #expect(AILogicDeviceModel.mode == .onlyOnDevice)
        #expect(ExplainerRouter.mode == .preferInCloud)
        #expect(InferenceMode.allCases.map(\.rawValue) == ["ONLY_ON_DEVICE", "PREFER_ON_DEVICE", "PREFER_IN_CLOUD"])
    }

    @Test func everyDeviceTaskRunsOnTheDeviceAndIsLedgeredAsNothingSent() async throws {
        let g = FakeGenerator(), ledger = ExplainerLedger()
        let model = AILogicDeviceModel(generator: g, ledger: ledger)
        for task in DeviceTask.allCases { _ = try await model.generate(task, "private words") }
        #expect(g.calls == DeviceTask.allCases)
        let entries = await ledger.entries
        #expect(entries.count == DeviceTask.allCases.count)
        #expect(entries.allSatisfy { $0.host == "this device" && $0.purpose == .MODEL_ON_DEVICE && $0.bytesOut == 0 && !$0.carriesPatientData })
    }

    @Test func anUnavailableOrFailingDeviceModelFailsClosed() async {
        let g = FakeGenerator(), ledger = ExplainerLedger()
        g.device = .downloading
        let model = AILogicDeviceModel(generator: g, ledger: ledger)
        await #expect(throws: (any Error).self) { try await model.generate(.lens, "x") }
        #expect(g.calls.isEmpty, "nothing runs when the device can't")
        g.device = .available; g.fails = true
        await #expect(throws: (any Error).self) { try await model.generate(.pulse, "x") }
        #expect(await ledger.entries.isEmpty, "a failed answer is not ledgered as an answer")
    }

    @Test func reportPhotoReplyIsTheJsonValidatePhotoReads() {
        let r = ReportPhotoReply(title: "CBC", date: "2026-11-10",
                                 labs: [ReportPhotoLab(name: "Platelets", value: 172, unit: "x10^9/L", low: 150, high: nil)],
                                 impression: ["Stable."], comparison: [])
        let labs = r.json["labs"]?.arrayValue ?? []
        #expect(labs.first?["low"] == .number(150) && labs.first?["high"] == nil)
        #expect(r.json["impression"] == ["Stable."])
    }
}

/// Every model session is opened in AILogic.swift (on the device) or Egress.swift (the cloud, with its
/// ledger line), so no call can skip the inference mode or the ledger.
@Suite struct AILogicScanTests {
    static let patterns = [#"LanguageModelSession\("#, #"SystemLanguageModel\.default"#, #"\bgeminiLanguageModel\b"#]
    static let allowed: [String: [String]] = [
        "InclusionInfra/Sources/InclusionInfra/AILogic.swift": [#"LanguageModelSession\("#, #"SystemLanguageModel\.default"#],
        "InclusionInfra/Sources/InclusionInfra/Egress.swift": [#"LanguageModelSession\("#, #"\bgeminiLanguageModel\b"#],
    ]

    @Test func modelSessionsOpenOnlyInTheAILogicAdapterAndTheEgressModule() throws {
        var offenders: [String] = []
        for f in EgressScanTests.sources() {
            let rel = f.path.replacingOccurrences(of: EgressScanTests.ios.path + "/", with: "")
            let text = try String(contentsOf: f, encoding: .utf8)
                .split(separator: "\n").filter { !$0.trimmingCharacters(in: .whitespaces).hasPrefix("//") }.joined(separator: "\n")
            for p in Self.patterns where !(Self.allowed[rel] ?? []).contains(p) {
                if text.range(of: p, options: .regularExpression) != nil { offenders.append("\(rel): \(p)") }
            }
        }
        #expect(offenders == [])
    }
}

@Suite struct PageReaderTests {
    @Test func readsBackTheSyntheticPageItDrew() async throws {
        let text = "COMPLETE BLOOD COUNT (synthetic)\nCollected: 2026-11-10\nPlatelets 172 x10^9/L (150-400)\nHemoglobin 11.9 g/dL (12.0-16.0)"
        let reader = VisionPageReader()
        let image = try #require(reader.renderPage(text))
        let page = try #require(await reader.read(image))
        let read = page.text.lowercased()
        #expect(read.contains("platelets") && read.contains("172") && read.contains("hemoglobin"))
        #expect(page.lines.first?.lowercased().contains("complete blood count") == true, "in reading order")
    }

    @Test func notAnImageIsUnreadable() async {
        #expect(await VisionPageReader().read(Data("not an image".utf8)) == nil)
    }
}
