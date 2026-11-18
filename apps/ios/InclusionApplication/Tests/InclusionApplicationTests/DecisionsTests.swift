import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

func copy(_ p: CriteriaProgram, nctId: String? = nil, diff: ProgramDiff? = nil, family: TrialFamily? = nil, lastUpdated: String? = nil, sites: [Site]? = nil) -> CriteriaProgram {
    CriteriaProgram(nctId: nctId ?? p.nctId, schemaVersion: p.schemaVersion, programVersion: p.programVersion, compilerVersion: p.compilerVersion,
                    sourceHash: p.sourceHash, scope: p.scope, phase: p.phase, startDate: p.startDate, lastUpdated: lastUpdated ?? p.lastUpdated,
                    title: p.title, plainSummary: p.plainSummary, sites: sites ?? p.sites, hard: p.hard, soft: p.soft, burden: p.burden,
                    diff: diff ?? p.diff, family: family ?? p.family, review: p.review)
}

@Suite struct RemoteConfigTests {
    @Test func defaultsMatchTheTemplate() throws {
        let template = try #require(RecordsJSON.parse(String(contentsOf: Files.conformance.deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("firebase/remoteconfig.template.json"), encoding: .utf8)))
        let params = try #require(template["parameters"]?.objectValue)
        for (key, value) in RemoteSettings.defaultValues {
            guard let raw = params[key]?["defaultValue"]?["value"]?.stringValue else { continue } // a key the backend adds later
            #expect("\(value)" == raw || (value as? Int).map { String($0) } == raw, "\(key)")
        }
        #expect(params["telemetry_enabled_default"]?["defaultValue"]?["value"]?.stringValue == "\(RemoteSettings.defaults.telemetryEnabledDefault)")
    }

    @Test func readsEveryKeyAndFallsBackOnABadValue() {
        let s = RemoteSettings.read(
            bool: { ["feature_trial_qa": false, "cloud_backup_enabled": false][$0] },
            number: { ["judge_batch_size": 3, "judge_timeout_ms": 50, "shortlist_size": 12.5][$0] },
            string: { ["min_app_version_ios": "1.2.0", "judge_prompt_version": "judge 2!"][$0] })
        #expect(!s.featureTrialQa && !s.cloudBackupEnabled && s.featureLensModel)
        #expect(s.judgeBatchSize == 3 && s.judgeTimeoutMs == 8000 && s.shortlistSize == 30)
        #expect(s.minAppVersionIos == "1.2.0" && s.judgePromptVersion == "judge-1")
        #expect(JudgePromptVariant.of("judge-9") == .judge1)
    }

    @Test func aBuildBelowTheMinimumMustUpdate() {
        #expect(isUpdateRequired(current: "1.0", minimum: "1.0.1"))
        #expect(!isUpdateRequired(current: "1.0.1", minimum: "1.0.1"))
        #expect(!isUpdateRequired(current: "2.0", minimum: "1.9.9"))
        #expect(!isUpdateRequired(current: "1.0", minimum: "0.0.0"))
        #expect(!isUpdateRequired(current: "1.0", minimum: "soon"))
    }
}

@Suite struct ManifestSigningTests {
    struct Accepts: SignatureVerifier { let ok: Bool; func verify(message: Data, signature: Data, spki: Data) -> Bool { ok } }
    let key = SigningKey(keyId: "k1", spki: Data([1, 2, 3]))
    func manifest(keyId: String? = "k1", signature: String? = "AQID") -> BundleManifest {
        var m = parseManifest(RecordsJSON.parse(#"{"scope":"oncology-us","version":7,"path":"/bundles/oncology-us-v7.bundle","sha256":"\#(String(repeating: "b", count: 64))","bytes":12345,"trials":3,"schemaVersion":"facts-onc-1","namedQuery":"oncology-us-trials","builtAt":"2026-11-18T03:00:00.000Z"}"#)!)!
        m.keyId = keyId; m.signature = signature
        return m
    }

    @Test func theSignedMessageIsTheContractsCanonicalText() {
        #expect(manifestMessage(manifest()) == "inclusion-bundle-manifest-1\noncology-us\n7\n/bundles/oncology-us-v7.bundle\n\(String(repeating: "b", count: 64))\n12345\n3\nfacts-onc-1\noncology-us-trials\n2026-11-18T03:00:00.000Z")
    }

    @Test func withAKeyOnlyAGoodSignatureFromAKnownKeyPasses() {
        #expect(checkManifest(manifest(), keys: [key], allowUnsigned: true, verifier: Accepts(ok: true)) == .verified(keyId: "k1"))
        #expect(checkManifest(manifest(), keys: [key], allowUnsigned: true, verifier: Accepts(ok: false)) == .rejected)
        #expect(checkManifest(manifest(keyId: "other"), keys: [key], allowUnsigned: true, verifier: Accepts(ok: true)) == .rejected)
        #expect(checkManifest(manifest(signature: nil), keys: [key], allowUnsigned: true, verifier: Accepts(ok: true)) == .rejected)
        #expect(checkManifest(manifest(signature: "%%%"), keys: [key], allowUnsigned: true, verifier: Accepts(ok: true)) == .rejected)
    }

    @Test func withoutKeysOnlyDebugAndTestBuildsFallBackToTheHash() {
        #expect(checkManifest(manifest(), keys: [], allowUnsigned: true, verifier: Accepts(ok: false)) == .unsignedDevelopment)
        #expect(checkManifest(manifest(), keys: [], allowUnsigned: false, verifier: Accepts(ok: true)) == .rejected)
    }

    @Test func aKeyEntryThatDoesNotParseIsAnError() throws {
        #expect(try parseSigningKeys(["keys": []]).isEmpty)
        #expect(try parseSigningKeys(["keys": [["keyId": "a", "alg": "ECDSA_P256_SHA256", "spki": "AQID"]]]) == [SigningKey(keyId: "a", spki: Data([1, 2, 3]))])
        #expect(throws: SigningKeysError.self) { try parseSigningKeys(["keys": [["keyId": "a", "alg": "RSA", "spki": "AQID"]]]) }
        #expect(throws: SigningKeysError.self) { try parseSigningKeys(["keys": [["keyId": "a", "alg": "ECDSA_P256_SHA256", "spki": "%%"]]]) }
        #expect(throws: SigningKeysError.self) { try parseSigningKeys(["nope": true]) }
    }
}

@Suite struct RoutingTests {
    @Test func thePrivacyDialIsTheInferenceMode() {
        #expect(routeJudge(mode: .DEVICE_ONLY, cloudEnabled: true, device: .available).route == .device)
        #expect(routeJudge(mode: .CLOUD_BACKUP, cloudEnabled: true, device: .available).route == .device)
        #expect(routeJudge(mode: .DEVICE_ONLY, cloudEnabled: true, device: .notEnabled) == (.none(.unavailable), .unavailable))
        #expect(routeJudge(mode: .CLOUD_BACKUP, cloudEnabled: true, device: .downloading) == (.cloud, .unavailable))
        // The Remote Config kill switch wins over consent.
        #expect(routeJudge(mode: .CLOUD_BACKUP, cloudEnabled: false, device: .notEligible) == (.none(.disabled), .disabled))
    }

    @Test func oneScreeningMakesAtMostOneContentFreeEvent() {
        var t = RouteTally()
        #expect(t.event(.available, rulesOnly: false) == nil)
        t.add(JudgeResult(reply: .text("[]"), source: .ON_DEVICE, latencyMs: 300), questions: 5)
        t.add(JudgeResult(reply: .error(.timeout), source: nil, latencyMs: 8000), questions: 2)
        let e = t.event(.available, rulesOnly: false)
        #expect(e == RoutingEvent(feature: .judge, route: .ON_DEVICE, availability: .available, latencyMs: 4150, fallback: .timeout))
        #expect(e?.fields["platform"] == "ios" && e?.fields.count == 6)
        #expect(RouteTally().event(.notEligible, rulesOnly: true)?.route == .RULES_ONLY)
        #expect(RouteTally().event(.notEligible, rulesOnly: true)?.availability == .unavailable)
    }
}

@Suite struct PressureTests {
    @Test func blockerAndRandomizedResponseMatchTheSharedMethod() {
        #expect(topBlocker([["anc"], ["ecog", "anc"], ["platelets", "hemoglobin"]]) == .BLOOD_COUNTS)
        #expect(topBlocker([["ecog"], ["ecog", "anc"], ["anc", "platelets"]]) == .PERFORMANCE_STATUS, "a tie goes to the earlier category")
        #expect(topBlocker([["ecog"], ["anc"]]) == .PERFORMANCE_STATUS)
        #expect(topBlocker([["nope"]]) == nil)
        #expect(abs(truthProbability() - 4.0 / 13.0) < 1e-12)
        #expect(randomize(.BIOMARKER, { 0.1 }) == .BIOMARKER)
        var draws = [0.9, 0.0].makeIterator()
        #expect(randomize(.BIOMARKER, { draws.next()! }) == .PRIOR_TREATMENT)
    }

    @Test func reportsAtMostWeeklyNeverInADemoAndKeepsItsAnswer() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        #expect(pressureDue(optedIn: true, lastSentAt: nil, isDemo: false, now: now))
        #expect(!pressureDue(optedIn: true, lastSentAt: nil, isDemo: true, now: now))
        #expect(!pressureDue(optedIn: false, lastSentAt: nil, isDemo: false, now: now))
        let recent = ISO8601DateFormatter().string(from: now.addingTimeInterval(-3 * 86_400))
        #expect(!pressureDue(optedIn: true, lastSentAt: recent, isDemo: false, now: now))
    }

    @Test func estimatesHideSmallNumbers() {
        #expect(!estimatePressure(["BIOMARKER": 10]).enough)
        let m = estimatePressure(Dictionary(uniqueKeysWithValues: PressureCategory.allCases.map { ($0.rawValue, $0 == .PRIOR_TREATMENT ? 200 : 20) }))
        #expect(m.enough && m.categories.first?.category == .PRIOR_TREATMENT && m.suppressed == 9)
    }
}

@Suite struct ProfilesTests {
    @Test func addSwitchRenameRemove() throws {
        let a = try #require(addProfile(.empty, "  Mom  ", id: "abcdefgh1234", at: "t"))
        #expect(a.active == "abcdefgh1234" && a.list.first?.label == "Mom")
        #expect(addProfile(a, "Dad", id: "abcdefgh1234", at: "t") == nil)
        #expect(addProfile(a, "   ", id: "zzzzzzzz0000", at: "t") == nil)
        #expect(switchProfile(a, nil).active == nil && switchProfile(a, "unknown1234").active == a.active)
        #expect(renameProfile(a, "abcdefgh1234", "Mother").list.first?.label == "Mother")
        #expect(removeProfile(a, "abcdefgh1234") == .empty)
        #expect(parseProfiles(encodeProfiles(a)) == a)
        #expect(profileOwner("u", nil) == "u" && profileOwner("u", "x") == "u.p.x")
        #expect(newProfileId { 0.999 }.count == 12)
        var full = ProfilesIndex.empty
        for i in 0..<MAX_PROFILES { full = addProfile(full, "P\(i)", id: "person000\(i)aa", at: "t")! }
        #expect(addProfile(full, "One more", id: "personextra1", at: "t") == nil)
    }
}

@Suite struct TrialQaTests {
    let p = Files.programs[0]
    @Test func answersOnlyFromCitedPublicSentences() {
        let sources = qaSources(p)
        #expect(sources.first?.id == "S1" && sources.first?.text == p.title)
        let prompt = qaPrompt(sources, "How often are the visits?")
        #expect(prompt.contains("S1 (summary): \(p.title)") && prompt.hasSuffix(#"Return JSON: {"found":true,"answer":"...","cites":["S1"]}"#))
        #expect(validateQa(["found": true, "answer": "It tests a new drug.", "cites": ["S1"]], sources) == .answer("It tests a new drug.", cites: [sources[0]]))
        #expect(validateQa(["found": true, "answer": "Visits are every 3 weeks.", "cites": ["S1"]], sources) == .notFound, "a number not in the cited text")
        #expect(validateQa(["found": true, "answer": "You may be eligible.", "cites": ["S1"]], sources) == .notFound)
        #expect(validateQa(["found": true, "answer": "Yes.", "cites": ["S999"]], sources) == .notFound)
        #expect(validateQa(["found": true, "answer": "Yes.", "cites": []], sources) == .notFound)
        #expect(validateQa(["found": false, "answer": "", "cites": []], sources) == .notFound)
        #expect(cleanQuestion(" a ") == nil && cleanQuestion("Is   there\na placebo?") == "Is there a placebo?")
    }
}

@Suite struct WatchTests {
    @Test func alertsOnlyForSavedOrPossibleTrialsWhoseGroupChanged() {
        let before: [String: MatchGroup] = ["A": .possibleMatch, "B": .needsConversation, "C": .notAMatch, "D": .needsConversation]
        let after: [String: MatchGroup] = ["A": .needsConversation, "B": .possibleMatch, "C": .needsConversation, "D": .needsConversation, "E": .possibleMatch]
        #expect(watchAlerts(previous: before, next: after, saved: []).map(\.nctId) == ["A", "B", "E"])
        #expect(watchAlerts(previous: before, next: after, saved: ["C"]).map(\.nctId) == ["A", "B", "C", "E"])
        #expect(watchAlerts(previous: nil, next: after, saved: ["C"]).isEmpty)
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        #expect(quietNoticeDue(lastAt: nil, now: now))
        #expect(!quietNoticeDue(lastAt: ISO8601DateFormatter().string(from: now.addingTimeInterval(-3600)), now: now))
    }

    @Test func amendmentsShowEachRuleBeforeAndAfter() {
        let p = copy(Files.programs[0], diff: ProgramDiff(fromVersion: 4, changed: ["h1"], changedOn: "2026-11-09",
                                                         changes: [RuleChange(criterionId: "h1", kind: .changed, rule: .hard, before: "2 lines", after: "3 lines")], sitesChanged: 1))
        #expect(amendment(p) == Amendment(nctId: p.nctId, fromVersion: 4, changedOn: "2026-11-09", changes: p.diff!.changes!, sitesChanged: 1))
        #expect(amendment(copy(Files.programs[0], diff: ProgramDiff(fromVersion: 4, changed: []))) == nil)
    }

    @Test func familiesCollapseIntoOneRowWhereTheirBestMemberRanks() {
        let fam = TrialFamily(id: "fam-adc", label: "ADC", size: 3)
        let ps = [copy(Files.programs[0], nctId: "N1"), copy(Files.programs[0], nctId: "N2", family: fam), copy(Files.programs[0], nctId: "N3"),
                  copy(Files.programs[0], nctId: "N4", family: fam), copy(Files.programs[0], nctId: "N5", family: TrialFamily(id: "fam-x", size: 2))]
        let byId = Dictionary(uniqueKeysWithValues: ps.map { ($0.nctId, $0) })
        #expect(collapseFamilies(["N1", "N2", "N3", "N4", "N5"], byId) == [.trial("N1"), .family(id: "fam-adc", label: "ADC", members: ["N2", "N4"]), .trial("N3"), .trial("N5")])
    }

    @Test func remindersFireTheDayBeforeAndNameNoTrial() {
        let r = reminder(nctId: "NCT01234567", date: "2026-12-03", today: "2026-11-18", body: "soon")
        #expect(r?.date == "2026-12-02" && r?.hour == 9 && r?.body == "soon")
        #expect(r?.id.contains("NCT") == false && r?.id == reminderId("NCT01234567"))
        #expect(reminder(nctId: "N", date: "2026-11-19", today: "2026-11-18", body: "x") == nil)
    }

    @Test func aListingIsStaleOnlyAfterTwelveMonths() {
        #expect(!isListingStale("2025-12-01", today: "2026-11-18"))
        #expect(isListingStale("2025-10-01", today: "2026-11-18"))
        #expect(!isListingStale(nil, today: "2026-11-18"))
    }
}

@Suite struct PrivacyToolsTests {
    @Test func theLockAsksAgainAfterTheTimeout() {
        let s: UInt64 = 1_000_000_000
        let now = 5_000 * s
        #expect(!LockPolicy(enabled: false).shouldLock(backgroundedAt: nil, now: now))
        #expect(LockPolicy(enabled: true).shouldLock(backgroundedAt: nil, now: now))
        #expect(!LockPolicy(enabled: true, timeout: 60).shouldLock(backgroundedAt: now - 30 * s, now: now))
        #expect(LockPolicy(enabled: true, timeout: 60).shouldLock(backgroundedAt: now - 60 * s, now: now))
        #expect(LockPolicy(enabled: true, timeout: 0).shouldLock(backgroundedAt: now - 1, now: now))
        // A clock that went backwards locks; it can never unlock early.
        #expect(LockPolicy(enabled: true, timeout: 900).shouldLock(backgroundedAt: now + s, now: now))
        #expect(LockPolicy(enabled: true, timeout: 42).timeout == 60)
    }

    @Test func theAirplaneProofCountsFromTheChallengeStart() {
        func e(_ at: String, _ p: LedgerPurpose, _ data: Bool = false) -> LedgerEntry {
            LedgerEntry(id: at, at: at, NewLedgerEntry(host: "h", purpose: p, bytesOut: 0, bytesIn: 0, dataClass: .NONE, carriesPatientData: data))
        }
        let l = [e("2026-11-18T10:00:00Z", .REMOTE_CONFIG), e("2026-11-18T10:05:00Z", .MODEL_ON_DEVICE), e("2026-11-18T10:06:00Z", .MODEL_ON_DEVICE),
                 e("2026-11-18T10:07:00Z", .TRIAL_LIST_CHECK)]
        #expect(airplaneProof(l, since: "2026-11-18T10:01:00Z") == AirplaneProof(onDevice: 2, requests: 1, carryingData: 0))
    }

    @Test func theReportCardNeverShowsANumberItDoesNotHave() {
        let card = parseReportCard(["generatedAt": "t", "benchmark": "judge-e3-v1", "benchmarkSize": 120, "rows": [
            ["backend": "gemini-nano-web", "model": "nano", "status": "measured", "agreement": 0.9, "unsafeErrorRate": 0.01, "unknownRate": 0.2, "n": 120, "measuredAt": "t"],
            ["backend": "apple-foundation-models", "model": "afm", "status": "not-measured", "agreement": 0.99],
            ["backend": "cloud-judge", "model": "g", "status": "measured", "agreement": 7],
        ]])
        #expect(card?.rows.map(\.backend) == ["apple-foundation-models", "cloud-judge", "gemini-nano-web"])
        #expect(card?.rows.map(\.measured) == [false, false, true])
        #expect(card?.rows.last?.n == 120)
    }

    @Test func theShippedReportCardParses() throws {
        let url = Files.conformance.deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("eval/results/report-card.json")
        let card = try #require(parseReportCard(RecordsJSON.parse(String(contentsOf: url, encoding: .utf8))))
        #expect(card.rows.contains { $0.backend == "apple-foundation-models" })
    }
}

@Suite struct BriefDocumentTests {
    @Test func disputedFactsComeFirstAsQuestions() throws {
        let s = TestData().sample("rosa")!
        let imp = mapFhir(try resourcesOf(s.bundle), now: "2026-11-15", drugs: TestData().drugs)
        var store = InclusionRecords.confirmAll(forge([:], imp.candidates + s.intake, at: "t"), at: "t")
        let her2 = Candidate(id: "her2_status", value: "LOW", method: .DETERMINISTIC, source: FactSource(document: .PATHOLOGY_REPORT, date: "2026-10-01"))
        let her2Old = Candidate(id: "her2_status", value: "NEGATIVE", method: .DETERMINISTIC, source: FactSource(document: .PATHOLOGY_REPORT, date: "2024-01-01"))
        store["her2_status"] = ForgedFact(candidate: her2, status: .EXTRACTED, conflicts: [her2Old], updatedAt: "t")
        let input = ScreenInput(facts: engineFacts(store), trials: Files.programs, profile: nil, verdicts: [:], now: "2026-11-15")
        let r = try screen(input)
        let doc = briefDocument(facts: store, results: r, programs: indexTrials(Files.programs), impacts: try oneFactAway(input, r), calendar: [],
                                doorChecks: [], createdAt: "t", bundleVersion: 4, today: "2026-11-15")
        #expect(doc.questions.first == BriefQuestion(fact: "her2_status", settles: doc.questions.first?.settles ?? 0, openIn: nil, conflict: true))
        #expect(doc.disagreements.map(\.id) == ["her2_status"] && doc.disagreements[0].values.map(\.value) == ["LOW", "NEGATIVE"])
        #expect(!doc.facts.contains { $0.id == "her2_status" })
        #expect(doc.trials.allSatisfy { $0.group != .notAMatch })
        let json = buildBrief(facts: store, results: r, programs: Files.programs, impacts: [], calendar: [], doorChecks: [], createdAt: "t", bundleVersion: 4)
        #expect(json["questions"]?.arrayValue?.first?["conflict"] == true)
    }
}
