// Hearth, the family circle (PRV-14), on iOS: start or join a circle, pair a device with a QR or the
// 16-character code and the six-number check, manage who is in it and what they see, share facts
// and results, review a caregiver's suggestions, alerts, lending and borrowing on-device AI, the
// privacy ladder and the relay log. Mirrors apps/web/src/ui/pages/HearthPage.tsx.
import CoreImage
import CoreImage.CIFilterBuiltins
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI
import VisionKit

/// The join link a QR carries, the same as the web's (any device can scan it, or open it).
let HEARTH_JOIN_URL = "https://inclusion-2fd28-app.web.app/circle/join#code="

func roleName(_ r: CircleRole) -> String { t("hearth_roles_\(r.rawValue)") }

func hearthTime(_ iso: String) -> String { isoDate(iso)?.formatted(date: .abbreviated, time: .shortened) ?? iso }

func hostBlockText(_ r: HostReadiness) -> String? {
    guard case .cannot(let why) = r else { return nil }
    return t("hearthIos_hostCannot", ["reason": t("hearthIos_hostReason_\(why.rawValue)")])
}

struct HearthView: View {
    @Environment(PatientController.self) private var patient
    @Environment(HearthController.self) private var hearth
    @State private var note: String?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Header(eyebrow: t("hearth_eyebrow"), title: t("hearth_title"), lede: t("hearth_lede"))
                SectionLinks(tab: .circle)
                if patient.isDemo { Synthetic() }
                Muted(t("hearth_profileNote", ["name": patient.activeProfile?.label ?? t("hearth_profileSelf")]))
                if let note { Banner(text: note, tone: .success) }
                if !hearth.loaded {
                    ProgressView(t("app_loading"))
                } else if hearth.membership == nil {
                    if hearth.joining != nil { JoinCheckCard() } else { StartCircleCard(); JoinCircleCard(); if patient.isDemo { DemoLaptopCard() } }
                } else {
                    CircleSummaryCard()
                    HearthAlertsCard(manage: true)
                    // A viewer gets alerts only: nothing shared is sealed to it, so there is no shared card.
                    if hearth.role == .owner { SuggestionsCard(note: $note) } else if hearth.role == .caregiver { SharedCard(note: $note) }
                    RelayRequestsCard()
                    MembersCard(note: $note)
                    if hearth.role == .owner { InviteCard(); ShareSettingsCard() }
                    RelaySettingsCard()
                    HearthPushCard()
                    Card(title: t("hearth_ladderTitle")) { HearthLadder() }
                    RelayLogCard()
                    LeaveCircleButton()
                }
                Muted(t("hearth_careTeam"))
            }.padding()
        }
        .navigationTitle(t("hearth_nav"))
        .navigationBarTitleDisplayMode(.inline)
        .task { await hearth.refreshHost(); await hearth.sync() }
        .refreshable { await hearth.sync() }
    }
}

// MARK: - Start, join, the six numbers

struct StartCircleCard: View {
    @Environment(HearthController.self) private var hearth
    @State private var name = ""
    @State private var device = ""
    @State private var busy = false
    var body: some View {
        Card(title: t("hearth_startTitle")) {
            Muted(t("hearth_startBody"))
            TextField(t("hearth_createName"), text: $name).textFieldStyle(.roundedBorder).textContentType(.givenName)
            Muted(t("hearth_createNameHint"))
            TextField(t("hearth_createDevice"), text: $device).textFieldStyle(.roundedBorder)
            Muted(t("hearth_createDeviceHint"))
            Button(t("hearth_create")) {
                busy = true
                Task { _ = await hearth.create(name: name, deviceName: device); busy = false }
            }
            .buttonStyle(.borderedProminent).tapTarget()
            .disabled(busy || cleanHearthName(name) == nil || cleanHearthName(device) == nil)
        }
    }
}

struct JoinCircleCard: View {
    @Environment(HearthController.self) private var hearth
    @State private var code = ""
    @State private var device = ""
    @State private var error: HearthJoinError?
    @State private var scanning = false
    @State private var busy = false
    var body: some View {
        Card(title: t("hearth_joinTitle")) {
            Muted(t("hearth_joinBody"))
            TextField(t("hearth_createDevice"), text: $device).textFieldStyle(.roundedBorder)
            Button { scanning = true } label: { Label(t("hearthIos_scan"), systemImage: "qrcode.viewfinder") }
                .buttonStyle(.bordered).tapTarget()
                .disabled(cleanHearthName(device) == nil)
            TextField(t("hearth_joinCode"), text: $code)
                .textFieldStyle(.roundedBorder).textInputAutocapitalization(.characters).autocorrectionDisabled()
                .font(.body.monospaced())
            if let error { Banner(text: t(error == .EXPIRED ? "hearth_joinExpired" : "hearth_joinNotFound"), tone: .error) }
            Button(t("hearth_join")) { submit(code) }
                .buttonStyle(.borderedProminent).tapTarget()
                .disabled(busy || cleanHearthName(device) == nil || HearthPairing.normalize(code) == nil)
        }
        .sheet(isPresented: $scanning) {
            NavigationStack {
                PairingScanner { payload in scanning = false; code = HearthPairing.code(fromFragment: payload) ?? payload; submit(payload) }
                    .navigationTitle(t("hearthIos_scanTitle")).navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button(t("hearthIos_scanCancel")) { scanning = false } } }
            }
        }
    }

    private func submit(_ raw: String) {
        busy = true; error = nil
        Task { error = await hearth.join(raw, deviceName: device); busy = false }
    }
}

/// The six numbers, on the joiner's screen.
struct JoinCheckCard: View {
    @Environment(HearthController.self) private var hearth
    var body: some View {
        Card(title: t("hearth_sasTitle")) {
            if let j = hearth.joining {
                SasNumbers(sas: j.sas)
                if hearth.joinConfirmed {
                    HStack { ProgressView(); Muted(t("hearth_joinWaiting")) }
                    Button(t("hearth_inviteCancel")) { Task { await hearth.cancelJoin() } }.tapTarget()
                } else {
                    Muted(t("hearth_sasBody"))
                    ButtonRow {
                        Button(t("hearth_sasMatch")) { hearth.confirmJoin() }.buttonStyle(.borderedProminent).tapTarget()
                        Button(t("hearth_sasNoMatch")) { Task { await hearth.cancelJoin() } }.buttonStyle(.bordered).tapTarget()
                    }
                }
            }
        }
        .task(id: hearth.joinConfirmed) {
            // The mailbox listener wakes it too; this also covers a missed wake-up.
            while hearth.joinConfirmed && !Task.isCancelled {
                await hearth.pollWelcome()
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }
}

struct SasNumbers: View {
    let sas: String
    var body: some View {
        Text(sas).font(.system(.largeTitle, design: .monospaced).weight(.bold))
            .accessibilityLabel("\(t("hearth_sasLabel")): \(sas.map(String.init).joined(separator: " "))")
    }
}

struct DemoLaptopCard: View {
    @Environment(PatientController.self) private var patient
    @Environment(HearthController.self) private var hearth
    @State private var busy = false
    var body: some View {
        Card {
            Muted(t("hearth_demoNote"))
            Button(t("hearth_demoSimulate")) {
                busy = true
                Task {
                    let verdicts = await patient.hearthDemoVerdicts()
                    await hearth.simulateLaptop(patientName: t("hearth_demoPatient"), phoneName: t("hearth_demoPhone"), laptopName: t("hearth_demoLaptop"), verdicts: verdicts)
                    busy = false
                }
            }.buttonStyle(.borderedProminent).tapTarget().disabled(busy)
        }
    }
}

// MARK: - The circle

struct CircleSummaryCard: View {
    @Environment(HearthController.self) private var hearth
    var body: some View {
        if let m = hearth.membership {
            Card(title: t("hearth_circleOf", ["name": m.keys.name])) {
                Label(t("hearth_yourRole", ["role": roleName(m.keys.role)]), systemImage: "person.crop.circle")
                Muted(t("hearth_roleBody_\(m.keys.role.rawValue)"))
                if m.simulateNoModel { Banner(text: t("hearth_demoNoModel"), tone: .warning) }
            }
        }
    }
}

/// Alerts from the circle, in the app (the lock screen only ever shows the quiet text).
struct HearthAlertsCard: View {
    @Environment(HearthController.self) private var hearth
    var manage = false
    @State private var phone = ""
    @State private var sent = false
    var body: some View {
        let alerts = hearth.alerts
        if manage || !alerts.isEmpty, let m = hearth.membership {
            Card(title: t("hearth_alertsTitle")) {
                if alerts.isEmpty { Muted(t("hearth_alertsEmpty")) }
                ForEach(alerts) { a in
                    VStack(alignment: .leading, spacing: 6) {
                        Label(t(a.key.replacingOccurrences(of: ".", with: "_"), ["name": a.name]), systemImage: "bell.badge.fill").font(.callout.weight(.semibold))
                        Muted(t("hearth_alertFrom", ["name": a.from.isEmpty ? m.keys.name : a.from, "time": hearthTime(a.at)]))
                        ButtonRow {
                            if let p = hearth.clinicPhone, let url = URL(string: "tel:\(p.filter { $0.isNumber || $0 == "+" })") {
                                Link(destination: url) { Label(t("hearth_callClinic"), systemImage: "phone.fill") }.buttonStyle(.borderedProminent).tapTarget()
                            }
                            if manage { Button(t("hearth_dismiss")) { Task { await hearth.dismissAlert(a.id) } }.tapTarget() }
                        }
                    }
                    .accessibilityElement(children: .contain)
                }
                if manage {
                    if hearth.clinicPhone == nil { Muted(t("hearth_noClinicPhone")) }
                    if m.keys.role == .owner {
                        HStack {
                            TextField(t("hearth_clinicPhone"), text: $phone).textFieldStyle(.roundedBorder).keyboardType(.phonePad).textContentType(.telephoneNumber)
                            Button(t("hearth_save")) { Task { await hearth.setClinicPhone(phone) } }.tapTarget()
                        }
                    }
                    if m.keys.role != .viewer {
                        Button(t("hearth_sendTest")) {
                            Task { sent = await hearth.publishCircleAlert(kind: "TEST", messageKey: "hearth.alertMsg.test", params: ["name": m.keys.name]) }
                        }.buttonStyle(.bordered).tapTarget()
                        if sent { Banner(text: t("hearth_testSent"), tone: .success) }
                    }
                }
            }
            .onAppear { phone = hearth.clinicPhone ?? "" }
        }
    }
}

/// The patient reviews each fact a caregiver suggested: use it, or keep their own.
struct SuggestionsCard: View {
    @Environment(PatientController.self) private var patient
    @Environment(HearthController.self) private var hearth
    @Binding var note: String?
    var body: some View {
        let facts = engineFacts(patient.state.facts)
        let items = hearth.suggestions(facts)
        if !items.isEmpty {
            Card(title: t("hearth_suggestTitle")) {
                ForEach(items) { s in
                    VStack(alignment: .leading, spacing: 6) {
                        if let v = s.value {
                            Text(t("hearth_suggestItem", ["name": s.by, "fact": factLabel(s.id)])).font(.callout.weight(.semibold))
                            Text(valueLabel(s.id, v.value))
                        } else {
                            Text(t("hearth_suggestRemoved", ["name": s.by, "fact": factLabel(s.id)])).font(.callout.weight(.semibold))
                        }
                        ButtonRow {
                            Button(t("hearth_suggestApply")) {
                                if let v = s.value { patient.setValue(s.id, v) } else { patient.remove(s.id) }
                            }.buttonStyle(.borderedProminent).tapTarget()
                            Button(t("hearth_suggestIgnore")) { Task { await hearth.ignoreSuggestion(s.id, current: facts[s.id]) } }.buttonStyle(.bordered).tapTarget()
                        }
                    }
                    .accessibilityElement(children: .contain)
                }
            }
        }
    }
}

/// A caregiver's or viewer's view of what the patient shares.
/// Daily Pulse as the patient shares it: each day's level and its worst symptoms, as words.
struct SharedPulseList: View {
    let name: String
    let days: [HearthPulseDay]
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(t("hearth_pulseTitle")).font(.headline)
            ForEach(days.prefix(7), id: \.date) { d in
                VStack(alignment: .leading, spacing: 2) {
                    Text(t("hearth_pulseDay", ["date": formatDate(d.date), "level": t("hearth_pulseLevel_\(d.level ?? "NONE")")])).bold()
                    let worst = d.worst.sorted { $0.value > $1.value }.map { s, n in
                        t("hearth_pulseSymptom", ["symptom": t("pulse_symptoms_\(s)"), "level": t("pulse_scale_severity\(n)")])
                    }
                    if !worst.isEmpty { Text(t("hearth_pulseWorst", ["list": worst.formatted(.list(type: .and))])) }
                    if let c = d.temperatureC { Text(t("hearth_pulseTemp", ["value": c.formatted()])) }
                }
            }
            Muted(t("hearth_pulseNote", ["name": name]))
        }
    }
}

struct SharedCard: View {
    @Environment(PatientController.self) private var patient
    @Environment(HearthController.self) private var hearth
    @Binding var note: String?
    var body: some View {
        if let m = hearth.membership {
            // A kind the patient turned off shows as one plain line, never as an empty list.
            let sharing = hearth.sharing
            let shared = sharing.records ? hearth.sharedFacts : [:]
            let screening = sharing.records ? hearth.sharedScreening : nil
            let pulse = sharing.pulse ? hearth.sharedPulse : []
            let mine = engineFacts(patient.state.facts)
            let changes = hearth.localChanges(mine).count
            Card(title: t("hearth_sharedTitle", ["name": m.keys.name])) {
                if !sharing.records { Muted(t("hearth_notSharingRecords", ["name": m.keys.name])) }
                if !sharing.pulse { Muted(t("hearth_notSharingPulse", ["name": m.keys.name])) }
                if sharing.records && sharing.pulse && shared.isEmpty && screening == nil && pulse.isEmpty { Muted(t("hearth_sharedEmpty")) }
                if let s = screening {
                    Text(t("hearth_sharedScreening", ["date": formatDate(s.at), "possible": s.possible, "conversation": s.conversation]))
                }
                if !pulse.isEmpty { SharedPulseList(name: m.keys.name, days: pulse) }
                if !shared.isEmpty {
                    Text(t("hearth_sharedFacts", ["count": shared.count]))
                    ForEach(shared.keys.sorted(), id: \.self) { id in
                        LabeledContent(factLabel(id), value: valueLabel(id, shared[id]!.value)).font(.callout)
                    }
                }
                if m.keys.role == .caregiver && sharing.records {
                    ButtonRow {
                        if !shared.isEmpty {
                            Button(t("hearth_copyFacts")) {
                                for (id, f) in shared where mine[id] != f { patient.setValue(id, f) }
                                note = t("hearth_copyDone", ["count": shared.count])
                            }.buttonStyle(.bordered).tapTarget()
                        }
                        Button(t("hearth_sendChanges", ["count": changes])) {
                            Task {
                                let n = await hearth.sendLocalChanges(mine)
                                note = n > 0 ? t("hearth_sendDone", ["name": m.keys.name]) : t("hearth_sendNone", ["name": m.keys.name])
                            }
                        }.buttonStyle(.borderedProminent).tapTarget().disabled(changes == 0)
                    }
                    if changes == 0 { Muted(t("hearth_sendNone", ["name": m.keys.name])) }
                }
            }
        }
    }
}

/// Relay requests waiting for this device's yes or no (hosting without auto-answer).
struct RelayRequestsCard: View {
    @Environment(HearthController.self) private var hearth
    var body: some View {
        ForEach(hearth.requests) { r in
            Card(title: t("hearth_requestTitle", ["name": r.name])) {
                Muted(t("hearth_requestBody", ["count": r.questions.count]))
                ButtonRow {
                    Button(t("hearth_requestYes")) { Task { await hearth.answerRequest(r.id, yes: true) } }.buttonStyle(.borderedProminent).tapTarget()
                    Button(t("hearth_requestNo")) { Task { await hearth.answerRequest(r.id, yes: false) } }.buttonStyle(.bordered).tapTarget()
                }
            }
        }
    }
}

struct MembersCard: View {
    @Environment(HearthController.self) private var hearth
    @Binding var note: String?
    @State private var removing: (id: String, name: String)?
    @State private var changing: (id: String, name: String, role: CircleRole)?
    var body: some View {
        if let m = hearth.membership {
            let owner = m.keys.role == .owner
            Card(title: t("hearth_membersTitle")) {
                ForEach(hearth.view.members.sorted { ($0.value.role == .owner ? 0 : 1, $0.value.name) < ($1.value.role == .owner ? 0 : 1, $1.value.name) }, id: \.key) { id, info in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(info.name).font(.body.weight(.semibold))
                        HStack(spacing: 8) {
                            Text(roleName(info.role))
                            if id == m.deviceId { Text("· " + t("hearth_thisDevice")) }
                            if hearth.view.hosts[id] != nil { Label(t("hearth_lendsAi"), systemImage: "cpu") }
                        }.font(.caption).foregroundStyle(.secondary)
                        if owner && id != m.deviceId && info.role != .owner {
                            ButtonRow {
                                Menu(t("hearthIos_changeRole")) {
                                    ForEach([CircleRole.caregiver, .viewer], id: \.self) { r in
                                        Button(roleName(r)) { changing = (id, info.name, r) }.disabled(r == info.role)
                                    }
                                }.tapTarget()
                                Button(t("hearth_revoke"), role: .destructive) { removing = (id, info.name) }.tapTarget()
                            }
                        }
                    }
                    .accessibilityElement(children: .contain)
                }
            }
            .alert(t("hearth_revoke"), isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } })) {
                Button(t("hearth_revoke"), role: .destructive) {
                    guard let r = removing else { return }
                    Task { await hearth.revoke(r.id); note = t("hearth_revokeDone", ["name": r.name]) }
                }
                Button(t("hearth_inviteCancel"), role: .cancel) {}
            } message: { Text(t("hearth_revokeConfirm", ["name": removing?.name ?? ""])) }
            .alert(t("hearthIos_changeRole"), isPresented: Binding(get: { changing != nil }, set: { if !$0 { changing = nil } })) {
                Button(t("hearthIos_changeRole")) {
                    guard let c = changing else { return }
                    Task { await hearth.changeRole(c.id, to: c.role); note = t("hearthIos_roleChanged", ["name": c.name, "role": roleName(c.role)]) }
                }
                Button(t("hearth_inviteCancel"), role: .cancel) {}
            } message: { Text(t("hearthIos_roleConfirm", ["name": changing?.name ?? "", "role": changing.map { roleName($0.role) } ?? ""])) }
        }
    }
}

struct InviteCard: View {
    @Environment(HearthController.self) private var hearth
    @State private var role: CircleRole = .caregiver
    var body: some View {
        Card(title: t("hearth_inviteTitle")) {
            if let inv = hearth.invite {
                if let p = hearth.pending {
                    Text(t("hearth_sasTitle")).font(.headline)
                    Muted(t("hearth_sasOwnerBody", ["name": p.name]))
                    SasNumbers(sas: p.sas)
                    ButtonRow {
                        Button(t("hearth_sasMatch")) { Task { await hearth.admit() } }.buttonStyle(.borderedProminent).tapTarget()
                        Button(t("hearth_sasNoMatch")) { Task { await hearth.cancelInvite() } }.buttonStyle(.bordered).tapTarget()
                    }
                } else {
                    Muted(t("hearth_inviteHow"))
                    QRCodeImage(text: HEARTH_JOIN_URL + inv.code)
                        .frame(maxWidth: 240).frame(maxWidth: .infinity)
                        .accessibilityLabel(t("hearthIos_qrLabel"))
                    LabeledContent(t("hearth_inviteCode")) {
                        Text(HearthPairing.format(inv.code)).font(.title3.monospaced().weight(.semibold)).textSelection(.enabled)
                    }
                    Muted(t("hearth_inviteExpires", ["time": isoDate(inv.expiresAt)?.formatted(date: .omitted, time: .shortened) ?? inv.expiresAt]))
                    Button(t("hearth_inviteCancel")) { Task { await hearth.cancelInvite() } }.tapTarget()
                }
            } else {
                Picker(t("hearth_inviteRole"), selection: $role) {
                    ForEach([CircleRole.caregiver, .viewer], id: \.self) { r in Text(roleName(r)).tag(r) }
                }.pickerStyle(.segmented)
                Muted(t("hearth_roleBody_\(role.rawValue)"))
                Button(t("hearth_invite")) { Task { await hearth.startInvite(role: role) } }.buttonStyle(.borderedProminent).tapTarget()
            }
        }
        .task(id: hearth.invite?.code) {
            // The mailbox listener wakes it too; this also covers a missed wake-up.
            while hearth.invite != nil && hearth.pending == nil && !Task.isCancelled {
                await hearth.pollInvite()
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }
}

/// Owner: what the circle sees. Off withdraws what was shared of that kind; alerts always go.
struct ShareSettingsCard: View {
    @Environment(HearthController.self) private var hearth
    var body: some View {
        if let m = hearth.membership {
            Card(title: t("hearth_shareTitle")) {
                Muted(t("hearth_shareBody"))
                Toggle(t("hearth_shareRecords"), isOn: Binding(get: { m.share }, set: { v in Task { await hearth.setSharing(records: v) } }))
                Muted(t("hearth_shareRecordsBody"))
                Toggle(t("hearth_sharePulse"), isOn: Binding(get: { m.sharePulse }, set: { v in Task { await hearth.setSharing(pulse: v) } }))
                Muted(t("hearth_sharePulseBody", ["days": HearthEnvelope.pulseShareDays]))
                Muted(t("hearth_shareOffNote"))
                Text(t("hearth_shareAlertsNote")).font(.callout)
            }
        }
    }
}

struct RelaySettingsCard: View {
    @Environment(HearthController.self) private var hearth
    var body: some View {
        if let m = hearth.membership {
            Card(title: t("hearth_relayTitle")) {
                Toggle(t("hearth_familyToggle"), isOn: Binding(get: { m.familyRelay }, set: { v in Task { await hearth.setSettings(familyRelay: v) } }))
                Muted(t("hearth_familyToggleBody"))
                Muted(t("hearthIos_relayNote"))
                // A viewer never hosts (the roster gives it no say over the patient's questions).
                if hearth.role != .viewer {
                    Toggle(t("hearth_hostToggle"), isOn: Binding(get: { m.host && hearth.hostReadiness == .ready }, set: { v in Task { await hearth.setSettings(host: v) } }))
                        .disabled(hearth.hostReadiness != .ready)
                    if let why = hostBlockText(hearth.hostReadiness) { Banner(text: why) } else { Muted(t("hearth_hostToggleBody")) }
                }
                if hearth.hosting {
                    Toggle(t("hearth_autoServe"), isOn: Binding(get: { m.autoServe }, set: { v in Task { await hearth.setSettings(autoServe: v) } }))
                }
            }
        }
    }
}

/// Content-free push (lane D): a quiet notice on this device when the circle raises an alert.
struct HearthPushCard: View {
    @Environment(HearthController.self) private var hearth
    @State private var message: String?
    var body: some View {
        if let m = hearth.membership {
            Card(title: t("hearthPush_cardTitle")) {
                Muted(t("hearthPush_lede"))
                if m.transport == .DEMO {
                    Muted(t("hearthPush_demo"))
                } else {
                    switch hearth.pushStatus {
                    case .unavailable: Muted(t("hearthPush_unavailable"))
                    case .blocked: Banner(text: t("hearthPush_blocked"))
                    case .on, .off:
                        Toggle(t("hearthPush_cardTitle"), isOn: Binding(
                            get: { hearth.pushStatus == .on },
                            set: { on in Task {
                                let r = await hearth.setPush(on)
                                message = on ? (r == .on ? t("hearthPush_turnedOn") : r == .blocked ? t("hearthPush_blocked") : t("hearthPush_failed"))
                                             : t("hearthPush_turnedOff")
                            } }))
                        Muted(t(hearth.pushStatus == .on ? "hearthPush_statusOn" : "hearthPush_statusOff"))
                    }
                    if let message { Muted(message) }
                    Muted(t("hearthPush_privacy"))
                }
            }
            .task(id: m.keys.circle) { await hearth.refreshPush() }
        }
    }
}

struct RelayLogCard: View {
    @Environment(HearthController.self) private var hearth
    var body: some View {
        if let m = hearth.membership {
            Card(title: t("hearth_logTitle")) {
                if m.relayLog.isEmpty { Muted(t("hearth_logEmpty")) }
                ForEach(Array(m.relayLog.reversed().prefix(10).enumerated()), id: \.offset) { _, e in
                    let outcome = t("hearth_outcome_\(e.outcome.rawValue)")
                    let k = e.dir == .SENT ? "hearth_logSent" : e.dir == .SERVED ? "hearth_logServed" : "hearth_logDeclined"
                    VStack(alignment: .leading, spacing: 2) {
                        Text(t(k, ["peer": e.peer, "count": e.questions, "outcome": outcome])).font(.callout)
                        Muted(hearthTime(e.at))
                    }
                }
            }
        }
    }
}

struct LeaveCircleButton: View {
    @Environment(HearthController.self) private var hearth
    @State private var confirm = false
    var body: some View {
        Button(t("hearth_leave"), role: .destructive) { confirm = true }.tapTarget()
            .alert(t("hearth_leave"), isPresented: $confirm) {
                Button(t("hearth_leave"), role: .destructive) { Task { await hearth.leave() } }
                Button(t("hearth_inviteCancel"), role: .cancel) {}
            } message: { Text(t("hearth_leaveConfirm")) }
    }
}

// MARK: - The privacy ladder (also on the Privacy screen)

struct HearthLadder: View {
    @Environment(PatientController.self) private var patient
    @Environment(HearthController.self) private var hearth
    var body: some View {
        let choice = hearth.lastChoice ?? Ladder.choose(LadderInput(
            deviceReady: hearth.membership == nil ? patient.modelAvailability == .available : hearth.deviceReady,
            familyAllowed: hearth.membership?.familyRelay ?? false, familyHostReady: hearth.host != nil,
            cloudConsent: patient.state.privacy == .CLOUD_BACKUP && !patient.isDemo, cloudAllowed: patient.settings.cloudBackupEnabled))
        VStack(alignment: .leading, spacing: 10) {
            Muted(t("hearth_ladderLede"))
            ForEach(JudgeRung.allCases, id: \.self) { rung in
                let inUse = choice.rung == rung
                let skip = choice.skipped.first { $0.rung == rung }
                VStack(alignment: .leading, spacing: 2) {
                    HStack {
                        Image(systemName: inUse ? "checkmark.circle.fill" : skip != nil ? "minus.circle" : "circle").foregroundStyle(inUse ? Brand.primary : .secondary)
                        Text(t("hearth_rung_\(rung.rawValue)")).font(.callout.weight(inUse ? .semibold : .regular))
                        if inUse { Text(t("hearth_rungInUse")).font(.caption.weight(.semibold)).padding(.horizontal, 8).background(Brand.info, in: Capsule()) }
                    }
                    Muted(t(rung == .THIS_DEVICE ? "hearthIos_rungThisDevice" : "hearth_rungBody_\(rung.rawValue)"))
                    if let skip { Muted(t("hearth_skip_\(skip.reason.rawValue)")).font(.caption) }
                }
                .accessibilityElement(children: .combine)
            }
            let cloud = patient.ledger.filter { $0.purpose == .MODEL_CLOUD_BACKUP }.reduce(0) { $0 + $1.bytesOut }
            Label(cloud == 0 ? t("hearth_zeroCloud") : t("hearth_cloudBytes", ["bytes": ByteCountFormatter.string(fromByteCount: Int64(cloud), countStyle: .file)]),
                  systemImage: cloud == 0 ? "lock.shield" : "cloud")
            if hearth.familyAnswered > 0 { Muted(t("hearth_familyCount", ["count": hearth.familyAnswered])) }
        }
    }
}

/// The family rung on the Privacy screen.
struct PrivacyLadderSection: View {
    var body: some View {
        Section(t("hearth_ladderTitle")) {
            HearthLadder()
            NavigationLink(t("hearthIos_privacyLink")) { HearthView() }
        }
    }
}

// MARK: - QR (CoreImage) and scanning (VisionKit)

/// The join link as a QR code, drawn on the device (CoreImage); sharp at any size.
struct QRCodeImage: View {
    let text: String
    var body: some View {
        if let image = Self.render(text) {
            Image(decorative: image, scale: 1).interpolation(.none).resizable().scaledToFit()
                .padding(12).background(Color.white, in: RoundedRectangle(cornerRadius: 12))
        }
    }

    static func render(_ text: String) -> CGImage? {
        let f = CIFilter.qrCodeGenerator()
        f.message = Data(text.utf8)
        f.correctionLevel = "M"
        guard let out = f.outputImage?.transformed(by: CGAffineTransform(scaleX: 8, y: 8)) else { return nil }
        return CIContext().createCGImage(out, from: out.extent)
    }
}

/// Scans a pairing QR with the camera (VisionKit's DataScannerViewController); falls back to the
/// typed code where scanning isn't available. The camera image never leaves the device.
struct PairingScanner: View {
    let onCode: (String) -> Void
    var body: some View {
        if DataScannerViewController.isSupported && DataScannerViewController.isAvailable {
            VStack(spacing: 12) {
                ScannerRepresentable(onCode: onCode).clipShape(RoundedRectangle(cornerRadius: 16))
                Muted(t("hearthIos_scanHint"))
            }.padding()
        } else {
            Banner(text: t("hearthIos_scanUnavailable")).padding()
        }
    }
}

struct ScannerRepresentable: UIViewControllerRepresentable {
    let onCode: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode) }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let vc = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])], qualityLevel: .balanced,
                                           recognizesMultipleItems: false, isHighFrameRateTrackingEnabled: false, isHighlightingEnabled: true)
        vc.delegate = context.coordinator
        return vc
    }

    func updateUIViewController(_ vc: DataScannerViewController, context: Context) {
        if !vc.isScanning { try? vc.startScanning() }
    }

    static func dismantleUIViewController(_ vc: DataScannerViewController, coordinator: Coordinator) { vc.stopScanning() }

    @MainActor final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onCode: (String) -> Void
        private var done = false
        init(onCode: @escaping (String) -> Void) { self.onCode = onCode }

        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            for item in addedItems {
                guard !done, case .barcode(let b) = item, let s = b.payloadStringValue,
                      HearthPairing.code(fromFragment: s) != nil || HearthPairing.normalize(s) != nil else { continue }
                done = true
                dataScanner.stopScanning()
                onCode(s)
            }
        }
    }
}
