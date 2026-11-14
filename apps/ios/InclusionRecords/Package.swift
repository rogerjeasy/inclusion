// swift-tools-version: 6.2
import PackageDescription

// Record adapters (HealthKit, FHIR file, manual, sample patients), mappers, note reader, Fact Forge.
// Adapters return Phi<...>; this package may not use egress.
let package = Package(
    name: "InclusionRecords",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [.library(name: "InclusionRecords", targets: ["InclusionRecords"])],
    dependencies: [.package(path: "../InclusionDomain")],
    targets: [
        .target(name: "InclusionRecords", dependencies: ["InclusionDomain"]),
        .testTarget(name: "InclusionRecordsTests", dependencies: ["InclusionRecords"]),
    ]
)
