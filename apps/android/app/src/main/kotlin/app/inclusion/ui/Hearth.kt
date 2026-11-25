// Hearth, the family circle (PRV-14) on Android: start or join a circle with a pairing code and the
// six-number check, see who is in it, alerts with "Call the clinic", lend this phone's Gemini Nano
// or borrow a family device's, and the privacy ladder. Everything shared is end-to-end encrypted.
package app.inclusion.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.inclusion.BuildConfig
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.HearthShare
import app.inclusion.application.ModelAvailability
import app.inclusion.domain.engine.Group
import app.inclusion.application.PatientView
import app.inclusion.domain.hearth.CircleRole
import app.inclusion.domain.hearth.DirectStatus
import app.inclusion.domain.hearth.Envelope
import app.inclusion.records.engineFacts
import app.inclusion.domain.hearth.JudgeRung
import app.inclusion.domain.hearth.Ladder
import app.inclusion.domain.hearth.LadderInput
import app.inclusion.domain.hearth.Pairing
import kotlinx.coroutines.launch

@Composable
fun HearthScreen(app: InclusionApplication, view: PatientView, onOpen: (String) -> Unit) {
    val hearth = app.hearth
    // Without a circle on this device, the rest of the section (Brief, People, Privacy) stays reachable.
    if (hearth == null) {
        Screen {
            item { PageHeader(t(R.string.hearth_eyebrow), t(R.string.hearth_title), t(R.string.hearth_lede)) }
            item { SectionLinks(Section.CIRCLE, view, onOpen) }
        }
        return
    }
    val ui by hearth.ui.collectAsState()
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    val m = ui.membership
    Screen {
        item { PageHeader(t(R.string.hearth_eyebrow), t(R.string.hearth_title), t(R.string.hearth_lede)) }
        item { SectionLinks(Section.CIRCLE, view, onOpen) }
        item { Muted(t(R.string.hearth_profileNote, "name" to (view.activeProfile?.label ?: t(R.string.hearth_profileSelf)))) }
        val joining = ui.joining
        if (joining != null) {
            item {
                SectionCard(t(R.string.hearth_sasTitle)) {
                    Text(t(R.string.hearth_sasBody))
                    Sas(joining.sas)
                    if (ui.joinConfirmed) Muted(t(R.string.hearth_joinWaiting)) else FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { hearth.confirmJoin() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_sasMatch)) }
                        TextButton(onClick = { hearth.cancelJoin() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_sasNoMatch)) }
                    }
                }
            }
        } else if (m == null) {
            item {
                var name by remember { mutableStateOf("") }
                var device by remember { mutableStateOf("") }
                SectionCard(t(R.string.hearth_startTitle)) {
                    Muted(t(R.string.hearth_startBody))
                    OutlinedTextField(name, { name = it.take(40) }, label = { Text(t(R.string.hearth_createName)) }, singleLine = true)
                    OutlinedTextField(device, { device = it.take(40) }, label = { Text(t(R.string.hearth_createDevice)) }, singleLine = true)
                    Button(enabled = name.isNotBlank() && device.isNotBlank(), onClick = { scope.launch { hearth.create(name, device) } }, modifier = Modifier.heightIn(min = Tap)) {
                        Text(t(R.string.hearth_create))
                    }
                }
            }
            item {
                var code by remember { mutableStateOf("") }
                var device by remember { mutableStateOf("") }
                var error by remember { mutableStateOf<String?>(null) }
                var scanning by remember { mutableStateOf(false) }
                var read by remember { mutableStateOf(false) }
                SectionCard(t(R.string.hearth_joinTitle)) {
                    Muted(t(R.string.hearth_joinBody))
                    if (scanning) QrScanner(onCode = { c -> code = Pairing.format(c); scanning = false; read = true; error = null }, onClose = { scanning = false })
                    else OutlinedButton(onClick = { scanning = true; read = false }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearthScan_scan)) }
                    if (read) Text(t(R.string.hearthScan_read), fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(code, { code = it.take(24); read = false }, label = { Text(t(R.string.hearth_joinCode)) }, singleLine = true, isError = error != null)
                    error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    OutlinedTextField(device, { device = it.take(40) }, label = { Text(t(R.string.hearth_createDevice)) }, singleLine = true)
                    val notFound = t(R.string.hearth_joinNotFound)
                    val expired = t(R.string.hearth_joinExpired)
                    Button(enabled = device.isNotBlank(), onClick = {
                        scope.launch { error = when (hearth.join(code, device)) { null -> null; "EXPIRED" -> expired; else -> notFound } }
                    }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_join)) }
                }
            }
        } else {
            item {
                SectionCard(t(R.string.hearth_circleOf, "name" to m.keys.name)) {
                    Text(t(R.string.hearth_yourRole, "role" to roleLabel(m.keys.role)))
                    Text(t(R.string.hearth_membersTitle), fontWeight = FontWeight.SemiBold)
                    for ((id, member) in ui.view.members) FlowRow(verticalArrangement = Arrangement.Center, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("${member.name} · ${roleLabel(member.role)}" + if (id == m.deviceId) " · ${t(R.string.hearth_thisDevice)}" else "",
                            modifier = Modifier.align(Alignment.CenterVertically))
                        ui.routes[id]?.let { r ->
                            Text(routeLabel(r), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.align(Alignment.CenterVertically))
                        }
                        if (m.keys.role == CircleRole.owner && id != m.deviceId) {
                            TextButton(onClick = { scope.launch { hearth.revoke(id) } }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_revoke)) }
                        }
                    }
                    if (ui.routes.isNotEmpty()) Muted(t(R.string.hearthDirect_routeHint))
                }
            }
            // Owner: caregiver changes to the facts, accepted or ignored one at a time (as on the web).
            if (m.keys.role == CircleRole.owner) {
                val facts = engineFacts(view.state.facts)
                val suggestions = hearth.suggestions(facts)
                if (suggestions.isNotEmpty()) item {
                    SectionCard(t(R.string.hearth_suggestTitle)) {
                        for (sug in suggestions) {
                            val v = sug.value
                            val head = t(if (v == null) R.string.hearth_suggestRemoved else R.string.hearth_suggestItem, "name" to sug.by, "fact" to ctx.factLabel(sug.id))
                            Text(if (v == null) head else "$head ${ctx.valueLabel(sug.id, v.value)}")
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { if (v == null) app.patient.remove(sug.id) else app.patient.setFactValue(sug.id, v) }, modifier = Modifier.heightIn(min = Tap)) {
                                    Text(t(R.string.hearth_suggestApply))
                                }
                                TextButton(onClick = { scope.launch { hearth.ignoreSuggestion(sug.id, facts[sug.id]) } }, modifier = Modifier.heightIn(min = Tap)) {
                                    Text(t(R.string.hearth_suggestIgnore))
                                }
                            }
                        }
                    }
                }
            }
            if (m.keys.role == CircleRole.owner) item {
                SectionCard(t(R.string.hearth_inviteTitle)) {
                    val inv = ui.invite
                    val pending = ui.pending
                    when {
                        inv == null -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { scope.launch { hearth.invite(CircleRole.caregiver) } }, modifier = Modifier.heightIn(min = Tap)) { Text("${t(R.string.hearth_invite)}: ${t(R.string.hearth_roles_caregiver)}") }
                            OutlinedButton(onClick = { scope.launch { hearth.invite(CircleRole.viewer) } }, modifier = Modifier.heightIn(min = Tap)) { Text("${t(R.string.hearth_invite)}: ${t(R.string.hearth_roles_viewer)}") }
                        }
                        pending != null -> {
                            Text(t(R.string.hearth_sasOwnerBody, "name" to pending.name))
                            Sas(pending.sas)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { scope.launch { hearth.admit() } }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_sasMatch)) }
                                TextButton(onClick = { hearth.cancelInvite() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_sasNoMatch)) }
                            }
                        }
                        else -> {
                            Text(t(R.string.hearth_inviteHow))
                            QrCode(Pairing.joinLink(BuildConfig.PUBLIC_APP_URL, inv.code), t(R.string.hearthScan_qrLabel))
                            Text(Pairing.format(inv.code), fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.headlineSmall,
                                modifier = Modifier.semantics { contentDescription = inv.code.toList().joinToString(" ") })
                            TextButton(onClick = { hearth.cancelInvite() }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_inviteCancel)) }
                        }
                    }
                }
            }
            // Owner: what the circle sees. Off withdraws what was shared of that kind; alerts always go.
            if (m.keys.role == CircleRole.owner) item {
                SectionCard(t(R.string.hearth_shareTitle)) {
                    Muted(t(R.string.hearth_shareBody))
                    Toggle(t(R.string.hearth_shareRecords), m.share) { v -> scope.launch { hearth.setSharing(records = v) } }
                    Muted(t(R.string.hearth_shareRecordsBody))
                    Toggle(t(R.string.hearth_sharePulse), m.sharePulse) { v -> scope.launch { hearth.setSharing(pulse = v) } }
                    Muted(t(R.string.hearth_sharePulseBody, "days" to Envelope.PULSE_SHARE_DAYS))
                    Muted(t(R.string.hearth_shareOffNote))
                    Text(t(R.string.hearth_shareAlertsNote))
                }
            }
            // Caregiver: what the patient shares, copied into this profile; this profile's changes go back for approval.
            if (m.keys.role == CircleRole.caregiver) item {
                // A kind the patient turned off shows as one plain line, never as an empty list.
                val sharing = ui.shared.sharing
                val shared = ui.shared.let {
                    it.copy(
                        facts = if (sharing.records) it.facts else emptyMap(),
                        results = if (sharing.records) it.results else emptyMap(),
                        screening = it.screening.takeIf { sharing.records },
                        pulse = if (sharing.pulse) it.pulse else emptyList(),
                    )
                }
                val facts = engineFacts(view.state.facts)
                var notice by remember { mutableStateOf<String?>(null) }
                SectionCard(t(R.string.hearth_sharedTitle, "name" to m.keys.name)) {
                    if (!sharing.records) Muted(t(R.string.hearth_notSharingRecords, "name" to m.keys.name))
                    if (!sharing.pulse) Muted(t(R.string.hearth_notSharingPulse, "name" to m.keys.name))
                    if (sharing.records && sharing.pulse && shared.facts.isEmpty() && shared.results.isEmpty() && shared.screening == null && shared.pulse.isEmpty()) Muted(t(R.string.hearth_sharedEmpty))
                    shared.screening?.let { s ->
                        Text(t(R.string.hearth_sharedScreening, "date" to ctx.formatDate(s.at), "possible" to s.possible, "conversation" to s.conversation))
                    }
                    for ((nct, group) in shared.results) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        runCatching { Group.valueOf(group) }.getOrNull()?.let { GroupChip(it) }
                        Text(view.programsById[nct]?.title ?: nct, modifier = Modifier.align(Alignment.CenterVertically))
                    }
                    if (shared.pulse.isNotEmpty()) SharedPulse(m.keys.name, shared.pulse)
                    if (shared.facts.isNotEmpty()) {
                        Text(t(R.string.hearth_sharedFacts, "count" to shared.facts.size), fontWeight = FontWeight.SemiBold)
                        for ((id, f) in shared.facts) Text("${ctx.factLabel(id)}: ${ctx.valueLabel(id, f.value)}")
                    }
                    val changes = HearthShare.localChanges(facts, shared.facts)
                    val sent = t(R.string.hearth_sendDone, "name" to m.keys.name)
                    if (sharing.records) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(enabled = shared.facts.isNotEmpty(), onClick = {
                            val copy = HearthShare.toCopy(facts, shared.facts)
                            for ((id, f) in copy) app.patient.setFactValue(id, f)
                            notice = ctx.t(R.string.hearth_copyDone, "count" to copy.size)
                        }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_copyFacts)) }
                        Button(enabled = changes.isNotEmpty(), onClick = {
                            scope.launch { if (hearth.sendLocalChanges(facts) > 0) notice = sent }
                        }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_sendChanges, "count" to changes.size)) }
                    }
                    if (sharing.records && changes.isEmpty()) Muted(t(R.string.hearth_sendNone, "name" to m.keys.name))
                    notice?.let { Text(it, fontWeight = FontWeight.SemiBold) }
                }
            }
            item {
                SectionCard(t(R.string.hearth_alertsTitle)) {
                    if (ui.alerts.isEmpty()) Muted(t(R.string.hearth_alertsEmpty))
                    for (a in ui.alerts.take(5)) {
                        Text(t(if (a.key == "hearth.alertMsg.redFlag") R.string.hearth_alertMsg_redFlag else R.string.hearth_alertMsg_test, "name" to a.name), fontWeight = FontWeight.SemiBold)
                        val phone = ui.clinicPhone
                        if (phone != null) Button(onClick = {
                            ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + phone.filter { it.isDigit() || it == '+' })))
                        }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_callClinic)) } else Muted(t(R.string.hearth_noClinicPhone))
                    }
                    // Owner: the clinic's number, so every alert has its Call the clinic button.
                    if (m.keys.role == CircleRole.owner) {
                        var phone by remember(ui.clinicPhone) { mutableStateOf(ui.clinicPhone ?: "") }
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.Center) {
                            OutlinedTextField(phone, { phone = it.take(24) }, label = { Text(t(R.string.hearth_clinicPhone)) }, singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
                            OutlinedButton(onClick = { scope.launch { hearth.setClinicPhone(phone) } }, modifier = Modifier.heightIn(min = Tap).align(Alignment.CenterVertically)) {
                                Text(t(R.string.hearth_save))
                            }
                        }
                    }
                    if (m.keys.role != CircleRole.viewer) OutlinedButton(onClick = {
                        scope.launch { hearth.publishCircleAlert("TEST", "hearth.alertMsg.test", mapOf("name" to m.keys.name)) }
                    }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_sendTest)) }
                }
            }
            hearth.push?.let { p -> item { HearthPushCard(p, m) } }
            item {
                SectionCard(t(R.string.hearth_relayTitle)) {
                    Toggle(t(R.string.hearth_familyToggle), m.familyRelay) { v -> scope.launch { hearth.setSettings(familyRelay = v) } }
                    Muted(t(R.string.hearth_familyToggleBody))
                    // A viewer gets alerts only: it never hosts.
                    if (m.keys.role == CircleRole.viewer) Unit
                    else if (view.modelAvailability == ModelAvailability.AVAILABLE) {
                        Toggle(t(R.string.hearth_hostToggle), m.host) { v -> scope.launch { hearth.setSettings(host = v) } }
                        if (m.host) Toggle(t(R.string.hearth_autoServe), m.autoServe) { v -> scope.launch { hearth.setSettings(autoServe = v) } }
                    } else Muted(t(R.string.hearth_hostNoModel))
                    for (r in ui.requests) {
                        val id = r["id"].toString().trim('"')
                        Text(t(R.string.hearth_requestTitle, "name" to r["name"].toString().trim('"')), fontWeight = FontWeight.SemiBold)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { scope.launch { hearth.answerRequest(id, true) } }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_requestYes)) }
                            TextButton(onClick = { scope.launch { hearth.answerRequest(id, false) } }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_requestNo)) }
                        }
                    }
                }
            }
            item {
                val rung = Ladder.choose(LadderInput(view.modelAvailability == ModelAvailability.AVAILABLE, m.familyRelay, ui.host != null,
                    view.state.privacy.name == "CLOUD_BACKUP", view.config.cloudBackupEnabled)).rung
                SectionCard(t(R.string.hearth_ladderTitle)) {
                    Muted(t(R.string.hearth_ladderLede))
                    for (r in Ladder.ORDER) Text((if (r == rung) "● " else "○ ") + rungLabel(r) + if (r == rung) " · ${t(R.string.hearth_rungInUse)}" else "",
                        fontWeight = if (r == rung) FontWeight.SemiBold else FontWeight.Normal)
                    ui.host?.let { if (rung == JudgeRung.FAMILY_DEVICE) Text(t(R.string.hearth_badge, "name" to it.name)) }
                    Text(t(R.string.hearth_zeroCloud).takeIf { view.ledger.none { it.purpose.name == "MODEL_CLOUD_BACKUP" } } ?: "")
                }
            }
            item { TextButton(onClick = { scope.launch { hearth.leave() } }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearth_leave)) } }
        }
        item { Muted(t(R.string.hearth_careTeam)) }
    }
}

/** Daily Pulse as the patient shares it: each day's level and its worst symptoms, as words. */
@Composable
private fun SharedPulse(name: String, days: List<app.inclusion.application.HearthPulseDay>) {
    val ctx = LocalContext.current
    Text(t(R.string.hearth_pulseTitle), fontWeight = FontWeight.SemiBold)
    for (d in days.take(7)) {
        val level = ctx.key("hearth_pulseLevel_${d.level ?: "NONE"}")
        Text(t(R.string.hearth_pulseDay, "date" to ctx.formatDate(d.date), "level" to level), fontWeight = FontWeight.SemiBold)
        val worst = d.worst.entries.sortedByDescending { it.value }.joinToString(", ") { (s, n) ->
            ctx.t(R.string.hearth_pulseSymptom, "symptom" to ctx.key("pulse_symptoms_$s", s), "level" to ctx.key("pulse_scale_severity$n"))
        }
        if (worst.isNotEmpty()) Text(t(R.string.hearth_pulseWorst, "list" to worst))
        d.temperatureC?.let { Text(t(R.string.hearth_pulseTemp, "value" to ctx.formatNumber(it))) }
    }
    Muted(t(R.string.hearth_pulseNote, "name" to name))
}

@Composable
private fun Sas(digits: String) = Text(digits, style = MaterialTheme.typography.displaySmall, fontFamily = FontFamily.Monospace,
    color = MaterialTheme.colorScheme.primary, modifier = Modifier.semantics { contentDescription = digits.filter { it.isDigit() }.toList().joinToString(" ") })

@Composable
private fun Toggle(label: String, value: Boolean, onChange: (Boolean) -> Unit) =
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.heightIn(min = Tap)) {
        Switch(checked = value, onCheckedChange = onChange)
        Text(label)
    }

@Composable
private fun routeLabel(r: DirectStatus) = t(when (r) {
    DirectStatus.DIRECT -> R.string.hearthDirect_route_DIRECT
    DirectStatus.CONNECTING -> R.string.hearthDirect_route_CONNECTING
    DirectStatus.MAILBOX -> R.string.hearthDirect_route_MAILBOX
})

@Composable
private fun roleLabel(r: CircleRole) = t(when (r) {
    CircleRole.owner -> R.string.hearth_roles_owner
    CircleRole.caregiver -> R.string.hearth_roles_caregiver
    CircleRole.viewer -> R.string.hearth_roles_viewer
})

@Composable
private fun rungLabel(r: JudgeRung) = t(when (r) {
    JudgeRung.THIS_DEVICE -> R.string.hearth_rung_THIS_DEVICE
    JudgeRung.FAMILY_DEVICE -> R.string.hearth_rung_FAMILY_DEVICE
    JudgeRung.CLOUD -> R.string.hearth_rung_CLOUD
    JudgeRung.RULES_ONLY -> R.string.hearth_rung_RULES_ONLY
})
