// Hearth push on the Family circle screen: turn the generic "Inclusion has an update" notice on or
// off for this phone. Turning it on first explains the notice and asks for POST_NOTIFICATIONS.
package app.inclusion.ui

import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import app.inclusion.R
import app.inclusion.application.HearthMembership
import app.inclusion.application.HearthPush
import app.inclusion.application.PushEnableResult
import app.inclusion.application.PushStatus
import kotlinx.coroutines.launch

@Composable
fun HearthPushCard(push: HearthPush, membership: HearthMembership) {
    val scope = rememberCoroutineScope()
    val ask = rememberNotificationAsk()
    val on by push.on.collectAsState()
    var tick by remember { mutableIntStateOf(0) }
    var notice by remember { mutableStateOf<Int?>(null) }
    // Permission can change in the system settings: re-read it after each action.
    val status = remember(on, tick) { push.status() }
    SectionCard(t(R.string.hearthPush_cardTitle)) {
        Text(t(R.string.hearthPush_lede))
        when (status) {
            PushStatus.UNAVAILABLE -> Muted(t(R.string.hearthPush_unavailable))
            PushStatus.BLOCKED -> Muted(t(R.string.hearthPush_blocked))
            PushStatus.ON, PushStatus.OFF -> {
                Text(t(if (status == PushStatus.ON) R.string.hearthPush_statusOn else R.string.hearthPush_statusOff), fontWeight = FontWeight.SemiBold)
                if (status == PushStatus.ON) {
                    OutlinedButton(onClick = {
                        scope.launch { push.disable(membership); notice = R.string.hearthPush_turnedOff; tick++ }
                    }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearthPush_turnOff)) }
                } else {
                    Button(onClick = {
                        ask.ask {
                            scope.launch {
                                notice = when (push.enable(membership)) {
                                    PushEnableResult.ON -> R.string.hearthPush_turnedOn
                                    PushEnableResult.BLOCKED -> R.string.hearthPush_blocked
                                    PushEnableResult.FAILED -> R.string.hearthPush_failed
                                }
                                tick++
                            }
                        }
                    }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearthPush_turnOn)) }
                }
            }
        }
        notice?.let { Text(t(it)) }
        Muted(t(R.string.hearthPush_privacy))
    }
}
