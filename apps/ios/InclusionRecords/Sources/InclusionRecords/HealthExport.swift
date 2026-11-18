// Apple Health export import (REC-04). In the Health app, "Export All Health Data" writes
// export.zip; its `apple_health_export/clinical-records/` folder holds one FHIR resource per JSON
// file. Inclusion reads only those files, on the device, from the zip or from the unzipped folder,
// and maps them like any other record file. A small, bounded ZIP reader (stored and deflate
// entries, ZIP64 offsets) seeks straight to the clinical records: export.xml, often hundreds of
// megabytes, is never read.
import Compression
import Foundation
import InclusionDomain

public enum HealthExportError: String, Error, Sendable { case NOT_EXPORT, NO_CLINICAL_RECORDS, TOO_LARGE }

public enum HealthExport {
    /// At most this many clinical-record files, each at most `maxEntryBytes`, are read.
    public static let maxFiles = 20_000
    public static let maxEntryBytes = 20 * 1024 * 1024
    public static let maxTotalBytes = 300 * 1024 * 1024

    /// A clinical-record file inside an export: `…/clinical-records/<name>.json`.
    public static func isClinicalRecord(_ path: String) -> Bool {
        let parts = path.split(separator: "/").map(String.init)
        guard let name = parts.last, parts.count >= 2, !parts.contains("__MACOSX"), !name.hasPrefix(".") else { return false }
        return parts[parts.count - 2].lowercased() == "clinical-records" && name.lowercased().hasSuffix(".json")
    }

    /// The FHIR resources in an export.zip.
    public static func readZip(_ url: URL) throws(HealthExportError) -> [JSONValue] {
        guard let zip = try? ZipReader(url) else { throw .NOT_EXPORT }
        let entries = zip.entries.filter { isClinicalRecord($0.name) }
        if entries.isEmpty { throw .NO_CLINICAL_RECORDS }
        var total = 0
        var out: [JSONValue] = []
        for e in entries.prefix(maxFiles) {
            guard e.size <= maxEntryBytes else { continue }
            total += e.size
            if total > maxTotalBytes { throw .TOO_LARGE }
            if let data = try? zip.read(e), let v = parse(data) { out.append(contentsOf: v) }
        }
        if out.isEmpty { throw .NO_CLINICAL_RECORDS }
        return out
    }

    /// The FHIR resources in an unzipped export, its `apple_health_export` folder or its
    /// `clinical-records` folder.
    public static func readFolder(_ url: URL) throws(HealthExportError) -> [JSONValue] {
        let fm = FileManager.default
        guard let walker = fm.enumerator(at: url, includingPropertiesForKeys: [.fileSizeKey, .isRegularFileKey], options: [.skipsHiddenFiles]) else {
            throw .NOT_EXPORT
        }
        let root = url.standardizedFileURL.pathComponents.count
        var files: [URL] = []
        for case let f as URL in walker {
            if walker.level > 4 { walker.skipDescendants(); continue }
            let rel = f.standardizedFileURL.pathComponents.dropFirst(root - 1).joined(separator: "/")
            if isClinicalRecord(rel) { files.append(f) }
            if files.count >= maxFiles { break }
        }
        if files.isEmpty { throw .NO_CLINICAL_RECORDS }
        var total = 0
        var out: [JSONValue] = []
        for f in files.sorted(by: { $0.path < $1.path }) {
            let size = (try? f.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            guard size <= maxEntryBytes else { continue }
            total += size
            if total > maxTotalBytes { throw .TOO_LARGE }
            if let data = try? Data(contentsOf: f), let v = parse(data) { out.append(contentsOf: v) }
        }
        if out.isEmpty { throw .NO_CLINICAL_RECORDS }
        return out
    }

    /// One file: a resource, or (rarely) an array or bundle of them. Anything else is skipped.
    static func parse(_ data: Data) -> [JSONValue]? {
        guard let text = String(data: data, encoding: .utf8), let resources = try? parseFhirText(text) else { return nil }
        return resources
    }
}

// MARK: - ZIP

struct ZipEntry: Sendable, Equatable {
    let name: String
    let method: UInt16
    let flags: UInt16
    let compressedSize: Int
    let size: Int
    let localHeaderOffset: UInt64
}

enum ZipError: Error { case notZip, unsupported, corrupt }

/// Random-access ZIP reading: the central directory first, then only the entries asked for.
final class ZipReader {
    private let handle: FileHandle
    private let length: UInt64
    let entries: [ZipEntry]

    init(_ url: URL) throws {
        handle = try FileHandle(forReadingFrom: url)
        length = try handle.seekToEnd()
        entries = try Self.centralDirectory(handle, length)
    }

    deinit { try? handle.close() }

    private static func bytes(_ h: FileHandle, _ at: UInt64, _ n: Int) throws -> [UInt8] {
        try h.seek(toOffset: at)
        guard let d = try h.read(upToCount: n), d.count == n else { throw ZipError.corrupt }
        return [UInt8](d)
    }

    private static func centralDirectory(_ h: FileHandle, _ length: UInt64) throws -> [ZipEntry] {
        guard length >= 22 else { throw ZipError.notZip }
        let tailLength = Int(min(length, 22 + 65_535))
        let tail = try bytes(h, length - UInt64(tailLength), tailLength)
        guard let eocd = stride(from: tail.count - 22, through: 0, by: -1).first(where: { u32(tail, $0) == 0x0605_4B50 }) else { throw ZipError.notZip }
        var count = UInt64(u16(tail, eocd + 10))
        var size = UInt64(u32(tail, eocd + 12))
        var offset = UInt64(u32(tail, eocd + 16))
        if offset == 0xFFFF_FFFF || count == 0xFFFF || size == 0xFFFF_FFFF {
            // ZIP64: the locator sits just before the end record and points at the ZIP64 end record.
            let locatorAt = length - UInt64(tailLength) + UInt64(eocd) - 20
            let locator = try bytes(h, locatorAt, 20)
            guard u32(locator, 0) == 0x0706_4B50 else { throw ZipError.corrupt }
            let record = try bytes(h, u64(locator, 8), 56)
            guard u32(record, 0) == 0x0606_4B50 else { throw ZipError.corrupt }
            count = u64(record, 32); size = u64(record, 40); offset = u64(record, 48)
        }
        guard offset + size <= length, size < 512 * 1024 * 1024, count <= 2_000_000 else { throw ZipError.corrupt }
        let dir = try bytes(h, offset, Int(size))
        var out: [ZipEntry] = []
        var p = 0
        for _ in 0..<count {
            guard p + 46 <= dir.count, u32(dir, p) == 0x0201_4B50 else { throw ZipError.corrupt }
            let flags = u16(dir, p + 8), method = u16(dir, p + 10)
            var comp = UInt64(u32(dir, p + 20)), raw = UInt64(u32(dir, p + 24))
            let nameLen = Int(u16(dir, p + 28)), extraLen = Int(u16(dir, p + 30)), commentLen = Int(u16(dir, p + 32))
            var local = UInt64(u32(dir, p + 42))
            guard p + 46 + nameLen + extraLen + commentLen <= dir.count else { throw ZipError.corrupt }
            let name = String(decoding: dir[(p + 46)..<(p + 46 + nameLen)], as: UTF8.self)
            // ZIP64 extended information: only the fields that overflowed, in this order.
            var e = p + 46 + nameLen
            let extraEnd = e + extraLen
            while e + 4 <= extraEnd {
                let id = u16(dir, e), len = Int(u16(dir, e + 2))
                if id == 0x0001 {
                    var q = e + 4
                    if raw == 0xFFFF_FFFF, q + 8 <= e + 4 + len { raw = u64(dir, q); q += 8 }
                    if comp == 0xFFFF_FFFF, q + 8 <= e + 4 + len { comp = u64(dir, q); q += 8 }
                    if local == 0xFFFF_FFFF, q + 8 <= e + 4 + len { local = u64(dir, q) }
                }
                e += 4 + len
            }
            if raw <= UInt64(Int.max), comp <= UInt64(Int.max) {
                out.append(ZipEntry(name: name, method: method, flags: flags, compressedSize: Int(comp), size: Int(raw), localHeaderOffset: local))
            }
            p += 46 + nameLen + extraLen + commentLen
        }
        return out
    }

    /// The uncompressed bytes of one entry. Encrypted entries and other methods are refused.
    func read(_ e: ZipEntry) throws -> Data {
        guard e.flags & 1 == 0, e.method == 0 || e.method == 8 else { throw ZipError.unsupported }
        let header = try Self.bytes(handle, e.localHeaderOffset, 30)
        guard u32(header, 0) == 0x0403_4B50 else { throw ZipError.corrupt }
        let dataAt = e.localHeaderOffset + 30 + UInt64(u16(header, 26)) + UInt64(u16(header, 28))
        guard dataAt + UInt64(e.compressedSize) <= length else { throw ZipError.corrupt }
        let body = try Self.bytes(handle, dataAt, e.compressedSize)
        if e.method == 0 { return Data(body) }
        return try inflate(body, size: e.size)
    }
}

/// Raw DEFLATE (RFC 1951), as ZIP stores it: Compression's ZLIB algorithm reads it without a header.
func inflate(_ input: [UInt8], size: Int) throws -> Data {
    if size == 0 { return Data() }
    var out = Data(count: size)
    let written = out.withUnsafeMutableBytes { dst in
        input.withUnsafeBufferPointer { src in
            compression_decode_buffer(dst.bindMemory(to: UInt8.self).baseAddress!, size, src.baseAddress!, input.count, nil, COMPRESSION_ZLIB)
        }
    }
    guard written == size else { throw ZipError.corrupt }
    return out
}

private func u16(_ b: [UInt8], _ i: Int) -> UInt16 { UInt16(b[i]) | UInt16(b[i + 1]) << 8 }
private func u32(_ b: [UInt8], _ i: Int) -> UInt32 { UInt32(u16(b, i)) | UInt32(u16(b, i + 2)) << 16 }
private func u64(_ b: [UInt8], _ i: Int) -> UInt64 { UInt64(u32(b, i)) | UInt64(u32(b, i + 4)) << 32 }
