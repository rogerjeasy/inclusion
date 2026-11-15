// Offline US ZIP → centroid lookup (mirror apps/web/src/records/geo/zip.ts).
import Foundation

public struct LatLon: Sendable, Equatable { public let lat: Double; public let lon: Double }

public func normalizeZip(_ input: String) -> String? {
    Rx(#"^(\d{5})(?:-\d{4})?$"#).first(input.trimmingCharacters(in: .whitespaces))?.g(1)
}

public struct ZipIndex: Sendable {
    private let data: [UInt8]
    public let size: Int
    public init(_ text: String) {
        data = Array(text.utf8)
        precondition(data.count % 11 == 0, "ZIP data length is not a multiple of 11")
        size = data.count / 11
    }
    private func str(_ at: Int, _ n: Int) -> String { String(decoding: data[at..<(at + n)], as: UTF8.self) }
    public func lookup(_ zip5: String) -> LatLon? {
        guard zip5.utf8.count == 5, zip5.allSatisfy(\.isASCII), zip5.allSatisfy(\.isNumber) else { return nil }
        var lo = 0, hi = size - 1
        while lo <= hi {
            let mid = (lo + hi) / 2, at = mid * 11
            let key = str(at, 5)
            if key == zip5 { return LatLon(lat: Double(Int(str(at + 5, 3), radix: 36)! - 9000) / 100, lon: Double(Int(str(at + 8, 3), radix: 36)! - 18000) / 100) }
            if key < zip5 { lo = mid + 1 } else { hi = mid - 1 }
        }
        return nil
    }
}
