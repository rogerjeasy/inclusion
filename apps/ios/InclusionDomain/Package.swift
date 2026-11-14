// swift-tools-version: 6.2
import PackageDescription

// Pure, deterministic Swift engine. No I/O, clocks, randomness, models or third-party dependencies.
let package = Package(
    name: "InclusionDomain",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [.library(name: "InclusionDomain", targets: ["InclusionDomain"])],
    targets: [
        .target(name: "InclusionDomain"),
        .testTarget(name: "InclusionDomainTests", dependencies: ["InclusionDomain"]),
    ]
)
