// swift-tools-version: 6.2
import PackageDescription

// Use cases and ports (mirror apps/web/src/application and the Android :application module).
// No Firebase, network or crypto: InclusionInfra implements the ports; the UI talks only to this.
let package = Package(
    name: "InclusionApplication",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [.library(name: "InclusionApplication", targets: ["InclusionApplication"])],
    dependencies: [.package(path: "../InclusionDomain"), .package(path: "../InclusionRecords")],
    targets: [
        .target(name: "InclusionApplication", dependencies: ["InclusionDomain", "InclusionRecords"]),
        .testTarget(name: "InclusionApplicationTests", dependencies: ["InclusionApplication"]),
    ]
)
