// PRV-05: the egress sweep. Every network call in the iOS app goes through Egress.swift (and sign-in
// through the auth adapter), so every request is in the privacy ledger. This test reads every Swift
// source of the app and its packages and fails if a networking API appears anywhere else, or if any
// file tries to make health data (`Phi`) an egress payload.
import Foundation
import Testing

@Suite struct EgressScanTests {
    static let ios = Repo.root.appendingPathComponent("apps/ios")

    /// Every Swift source of the app and its packages (tests and build products excluded).
    static func sources() -> [URL] {
        let dirs = ["App/Sources", "InclusionDomain/Sources", "InclusionRecords/Sources", "InclusionApplication/Sources", "InclusionInfra/Sources"]
        return dirs.flatMap { d -> [URL] in
            let e = FileManager.default.enumerator(at: ios.appendingPathComponent(d), includingPropertiesForKeys: nil)
            return (e?.allObjects as? [URL] ?? []).filter { $0.pathExtension == "swift" }
        }
    }

    static let network = [
        #"\bURLSession\b"#, #"\bURLRequest\b"#, #"\bNSURLConnection\b"#, #"\bNWConnection\b"#, #"\bNWListener\b"#, #"\bNWBrowser\b"#,
        #"\bURLSessionWebSocketTask\b"#, #"\bCFStream\w*\b"#, #"\bData\(contentsOf:\s*URL\(string"#, #"String\(contentsOf:\s*URL\(string"#,
        #"\bFirestore\b"#, #"\.collection\("#, #"\.getDocuments?\("#, #"\.setData\("#, #"\.addDocument\("#, #"\bloadBundle\("#,
        #"\bFunctions\.functions\b"#, #"\bhttpsCallable\b"#, #"\bRemoteConfig\.remoteConfig\b"#, #"\bfetchAndActivate\b"#,
        #"\bMessaging\.messaging\b"#, #"subscribe\(toTopic"#, #"\bFirebaseAI\.firebaseAI\b"#, #"\bgeminiLanguageModel\b"#,
        #"import\s+FirebaseFirestore"#, #"import\s+FirebaseFunctions"#, #"import\s+FirebaseRemoteConfig"#, #"import\s+FirebaseMessaging"#,
        #"import\s+FirebaseAILogic"#, #"import\s+FirebaseStorage"#,
    ]

    /// The egress module, and the auth adapter that owns sign-in (AGENTS.md §2.8).
    static let allowed: [String: [String]] = [
        "InclusionInfra/Sources/InclusionInfra/Egress.swift": network,
        // FirebaseFirestore's own types (Firestore handle, Timestamp) are created once in the factory.
        "InclusionInfra/Sources/InclusionInfra/Infra.swift": [#"\bFirestore\b"#, #"import\s+FirebaseFirestore"#],
    ]

    @Test func networkCallsAppearOnlyInTheEgressModule() throws {
        let files = Self.sources()
        #expect(files.count > 30, "the sweep must see the sources")
        var offenders: [String] = []
        for f in files {
            let rel = f.path.replacingOccurrences(of: Self.ios.path + "/", with: "")
            let text = try String(contentsOf: f, encoding: .utf8)
                .split(separator: "\n").filter { !$0.trimmingCharacters(in: .whitespaces).hasPrefix("//") }.joined(separator: "\n")
            for pattern in Self.network where !(Self.allowed[rel] ?? []).contains(pattern) {
                if text.range(of: pattern, options: .regularExpression) != nil { offenders.append("\(rel): \(pattern)") }
            }
        }
        #expect(offenders == [])
    }

    @Test func healthDataIsNeverMadeAnEgressPayload() throws {
        for f in Self.sources() {
            let text = try String(contentsOf: f, encoding: .utf8)
            #expect(text.range(of: #"extension\s+Phi\b[^{]*EgressPayload"#, options: .regularExpression) == nil, "\(f.lastPathComponent)")
        }
    }

    @Test func theSweepWouldCatchAStrayCall() {
        let stray = #"let (d, _) = try await URLSession.shared.data(from: url)"#
        #expect(Self.network.contains { stray.range(of: $0, options: .regularExpression) != nil })
    }
}
