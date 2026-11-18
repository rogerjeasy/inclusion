// swift-tools-version: 6.2
import PackageDescription

// The only package allowed to import Firebase, network or crypto APIs (AGENTS.md §4.1). It
// implements the ports of InclusionApplication.
let package = Package(
    name: "InclusionInfra",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [.library(name: "InclusionInfra", targets: ["InclusionInfra"])],
    dependencies: [
        .package(path: "../InclusionDomain"),
        .package(path: "../InclusionApplication"),
        .package(url: "https://github.com/firebase/firebase-ios-sdk", from: "13.2.0"),
    ],
    targets: [
        .target(
            name: "InclusionInfra",
            dependencies: [
                "InclusionDomain",
                "InclusionApplication",
                .product(name: "FirebaseAILogic", package: "firebase-ios-sdk"),
                .product(name: "FirebaseAuth", package: "firebase-ios-sdk"),
                .product(name: "FirebaseRemoteConfig", package: "firebase-ios-sdk"),
                .product(name: "FirebaseFirestore", package: "firebase-ios-sdk"),
                .product(name: "FirebaseAppCheck", package: "firebase-ios-sdk"),
                .product(name: "FirebaseFunctions", package: "firebase-ios-sdk"),
                .product(name: "FirebaseMessaging", package: "firebase-ios-sdk"),
            ]
        ),
        .testTarget(name: "InclusionInfraTests", dependencies: ["InclusionInfra", "InclusionApplication", "InclusionDomain"]),
    ]
)
