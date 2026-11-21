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
        .package(path: "../InclusionRecords"),
        .package(url: "https://github.com/firebase/firebase-ios-sdk", from: "13.2.0"),
        // Google sign-in on iOS. 10.1.0 is the first line that accepts app-check 12 (firebase-ios-sdk 13).
        .package(url: "https://github.com/google/GoogleSignIn-iOS", exact: "10.1.0"),
    ],
    targets: [
        .target(
            name: "InclusionInfra",
            dependencies: [
                "InclusionDomain",
                "InclusionApplication",
                "InclusionRecords",
                .product(name: "FirebaseAILogic", package: "firebase-ios-sdk"),
                .product(name: "FirebaseAuth", package: "firebase-ios-sdk"),
                .product(name: "FirebaseRemoteConfig", package: "firebase-ios-sdk"),
                .product(name: "FirebaseFirestore", package: "firebase-ios-sdk"),
                .product(name: "FirebaseAppCheck", package: "firebase-ios-sdk"),
                .product(name: "FirebaseFunctions", package: "firebase-ios-sdk"),
                .product(name: "FirebaseMessaging", package: "firebase-ios-sdk"),
                .product(name: "GoogleSignIn", package: "GoogleSignIn-iOS"),
            ]
        ),
        .testTarget(name: "InclusionInfraTests", dependencies: ["InclusionInfra", "InclusionApplication", "InclusionDomain"]),
    ]
)
