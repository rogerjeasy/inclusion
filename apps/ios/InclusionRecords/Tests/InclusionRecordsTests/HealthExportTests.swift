import Compression
import Foundation
import InclusionDomain
import Testing
@testable import InclusionRecords

/// A minimal ZIP writer for the tests: stored and raw-deflate entries, like Health's export.zip.
private func zip(_ files: [(String, Data, Bool)]) -> Data {
    func le16(_ v: Int) -> [UInt8] { [UInt8(v & 0xFF), UInt8((v >> 8) & 0xFF)] }
    func le32(_ v: Int) -> [UInt8] { le16(v & 0xFFFF) + le16((v >> 16) & 0xFFFF) }
    var body: [UInt8] = [], dir: [UInt8] = []
    for (name, data, deflate) in files {
        var payload = [UInt8](data)
        if deflate {
            var out = [UInt8](repeating: 0, count: data.count + 1024)
            let n = data.withUnsafeBytes { src in compression_encode_buffer(&out, out.count, src.bindMemory(to: UInt8.self).baseAddress!, data.count, nil, COMPRESSION_ZLIB) }
            payload = Array(out.prefix(n))
        }
        let n = [UInt8](name.utf8)
        let offset = body.count
        let common = le16(deflate ? 8 : 0) + le32(0) + le32(0) + le32(payload.count) + le32(data.count) + le16(n.count) + le16(0)
        body += le32(0x0403_4B50) + le16(20) + le16(0) + common + n + payload
        dir += le32(0x0201_4B50) + le16(20) + le16(20) + le16(0) + common + le16(0) + le16(0) + le16(0) + le32(0) + le32(offset) + n
    }
    let end = le32(0x0605_4B50) + le16(0) + le16(0) + le16(files.count) + le16(files.count) + le32(dir.count) + le32(body.count) + le16(0)
    return Data(body + dir + end)
}

private func tempDir() -> URL {
    let d = FileManager.default.temporaryDirectory.appendingPathComponent("hx-\(UUID().uuidString)", isDirectory: true)
    try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
    return d
}

private let condition = Data(#"{"resourceType":"Condition","id":"c1","code":{"text":"Malignant neoplasm of breast","coding":[{"system":"http://snomed.info/sct","code":"254837009"}]},"clinicalStatus":{"coding":[{"code":"active"}]}}"#.utf8)
private let observation = Data(#"{"resourceType":"Observation","id":"o1","status":"final","code":{"text":"ECOG"}}"#.utf8)

@Suite struct HealthExportTests {
    @Test func picksOnlyClinicalRecordFiles() {
        #expect(HealthExport.isClinicalRecord("apple_health_export/clinical-records/Condition-1.json"))
        #expect(HealthExport.isClinicalRecord("clinical-records/Observation.JSON"))
        #expect(!HealthExport.isClinicalRecord("apple_health_export/export.xml"))
        #expect(!HealthExport.isClinicalRecord("__MACOSX/apple_health_export/clinical-records/._x.json"))
        #expect(!HealthExport.isClinicalRecord("apple_health_export/clinical-records/.hidden.json"))
    }

    @Test func readsStoredAndDeflatedClinicalRecordsFromTheZipAndSkipsTheRest() throws {
        let dir = tempDir()
        let url = dir.appendingPathComponent("export.zip")
        try zip([
            ("apple_health_export/export.xml", Data(String(repeating: "<Record/>", count: 1000).utf8), true),
            ("apple_health_export/clinical-records/Condition-c1.json", condition, true),
            ("apple_health_export/clinical-records/Observation-o1.json", observation, false),
            ("apple_health_export/clinical-records/broken.json", Data("{nope".utf8), false),
        ]).write(to: url)
        let resources = try HealthExport.readZip(url)
        #expect(resources.compactMap { $0["resourceType"]?.stringValue }.sorted() == ["Condition", "Observation"])
        let imp = mapFhir(resources, now: "2026-11-18", drugs: DrugTable.parse("[]"))
        #expect(imp.candidates.contains { $0.id == "primary_cancer" && $0.value == "BREAST" })
    }

    @Test func refusesAZipWithoutClinicalRecordsAndAFileThatIsNotAZip() throws {
        let dir = tempDir()
        let empty = dir.appendingPathComponent("export.zip")
        try zip([("apple_health_export/export.xml", Data("<x/>".utf8), false)]).write(to: empty)
        #expect(throws: HealthExportError.NO_CLINICAL_RECORDS) { try HealthExport.readZip(empty) }
        let notZip = dir.appendingPathComponent("notes.zip")
        try Data("hello".utf8).write(to: notZip)
        #expect(throws: HealthExportError.NOT_EXPORT) { try HealthExport.readZip(notZip) }
    }

    @Test func readsTheUnzippedFolderOrItsClinicalRecordsFolder() throws {
        let root = tempDir()
        let records = root.appendingPathComponent("apple_health_export/clinical-records", isDirectory: true)
        try FileManager.default.createDirectory(at: records, withIntermediateDirectories: true)
        try condition.write(to: records.appendingPathComponent("Condition-c1.json"))
        try observation.write(to: records.appendingPathComponent("Observation-o1.json"))
        try Data("<x/>".utf8).write(to: root.appendingPathComponent("apple_health_export/export.xml"))
        #expect(try HealthExport.readFolder(root).count == 2)
        #expect(try HealthExport.readFolder(records).count == 2)
        #expect(throws: HealthExportError.NO_CLINICAL_RECORDS) { try HealthExport.readFolder(tempDir()) }
    }
}
