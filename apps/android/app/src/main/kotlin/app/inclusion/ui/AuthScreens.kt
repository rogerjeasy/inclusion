// Welcome, sign-in, account creation and phone sign-in. "Try the demo" needs no form; Apple is
// offered next to Google (App Store 4.8 parity); errors never reveal whether an email exists.
package app.inclusion.ui

import android.app.Activity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.AuthException
import kotlinx.coroutines.launch

private val EMAIL = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
private val E164 = Regex("^\\+[1-9]\\d{6,14}$")

/** Normalizes a typed number to E.164 ("+1 555 123-4567" → "+15551234567"). */
fun normalizePhone(raw: String): String? = raw.replace(Regex("[\\s().-]"), "").takeIf { E164.matches(it) }

@Composable
private fun Busy(busy: Boolean, label: String, busyLabel: String = label) = Text(if (busy) busyLabel else label)

@Composable
fun WelcomeScreen(app: InclusionApplication, nav: NavHostController) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    Screen {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(t(R.string.landing_eyebrow).uppercase(), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                Text(t(R.string.landing_titleCloud), style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.SemiBold)
                Text(t(R.string.landing_titleDevice), style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                Text(t(R.string.landing_lede), style = MaterialTheme.typography.bodyLarge)
                Muted(t(R.string.landing_heroNote))
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = {
                        busy = true; error = null
                        scope.launch {
                            try { app.auth.startDemo() } catch (e: AuthException) { error = "errors_${e.error.key}" }
                            busy = false
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = Tap),
                ) { Busy(busy, t(R.string.demo_start), t(R.string.demo_starting)) }
                OutlinedButton(onClick = { nav.navigate(Routes.SIGN_IN) }, modifier = Modifier.fillMaxWidth().heightIn(min = Tap)) { Text(t(R.string.auth_signInTitle)) }
                error?.let { Banner(key(it), Tone.ERROR) }
            }
        }
        item {
            SectionCard(t(R.string.landing_deviceTitle)) { Muted(t(R.string.landing_deviceBody)) }
        }
        item { SectionCard(t(R.string.landing_noAccountTitle)) { Muted(t(R.string.landing_noAccountBody)) } }
        item { SectionCard(t(R.string.landing_demoTitle)) { Muted(t(R.string.landing_demoBody)) } }
        item {
            SectionCard(t(R.string.landing_stepsTitle)) {
                Text(t(R.string.landing_step1Title), fontWeight = FontWeight.SemiBold); Muted(t(R.string.landing_step1Body))
                Text(t(R.string.landing_step2Title), fontWeight = FontWeight.SemiBold); Muted(t(R.string.landing_step2Body))
                Text(t(R.string.landing_step3Title), fontWeight = FontWeight.SemiBold); Muted(t(R.string.landing_step3Body))
            }
        }
        item { Muted(t(R.string.footer_disclaimer)) }
    }
}

@Composable
fun EmailAuthScreen(app: InclusionApplication, nav: NavHostController, create: Boolean) {
    val scope = rememberCoroutineScope()
    val activity = LocalContext.current as Activity
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<Pair<String, Tone>?>(null) }
    val run = { block: suspend () -> Unit ->
        busy = true; message = null
        scope.launch {
            try { block() } catch (e: AuthException) { message = activity.key("errors_${e.error.key}") to Tone.ERROR }
            busy = false
        }
    }
    Screen {
        item { PageHeader(t(R.string.app_name), t(if (create) R.string.auth_createTitle else R.string.auth_signInTitle)) }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = { run { app.auth.signInGoogle(activity) } }, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = Tap)) { Text(t(R.string.auth_google)) }
                OutlinedButton(onClick = { run { app.auth.signInApple(activity) } }, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = Tap)) { Text(t(R.string.auth_apple)) }
                OutlinedButton(onClick = { nav.navigate(Routes.PHONE) }, modifier = Modifier.fillMaxWidth().heightIn(min = Tap)) { Text(t(R.string.auth_phone)) }
                Muted(t(R.string.auth_orEmail))
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(email, { email = it }, label = { Text(t(R.string.auth_email)) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), modifier = Modifier.fillMaxWidth())
                OutlinedTextField(password, { password = it }, label = { Text(t(R.string.auth_password)) }, singleLine = true, visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), modifier = Modifier.fillMaxWidth())
                Button(
                    onClick = {
                        when {
                            !EMAIL.matches(email.trim()) -> message = activity.getString(R.string.validation_email) to Tone.ERROR
                            password.isEmpty() -> message = activity.getString(R.string.validation_passwordRequired) to Tone.ERROR
                            create && password.length < 8 -> message = activity.t(R.string.validation_passwordLength, "min" to 8) to Tone.ERROR
                            else -> run { if (create) app.auth.createAccount(email, password) else app.auth.signInEmail(email, password) }
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = Tap),
                ) { Text(t(if (create) R.string.auth_createSubmit else R.string.auth_signInSubmit)) }
                if (!create) {
                    TextButton(onClick = {
                        if (!EMAIL.matches(email.trim())) message = activity.getString(R.string.validation_email) to Tone.ERROR
                        else run { app.auth.sendPasswordReset(email); message = activity.getString(R.string.auth_resetSent) to Tone.SUCCESS }
                    }) { Text(t(R.string.auth_forgotPassword)) }
                }
                message?.let { (m, tone) -> Banner(m, tone) }
                TextButton(onClick = { nav.navigate(if (create) Routes.SIGN_IN else Routes.CREATE) }) {
                    Text(t(if (create) R.string.auth_haveAccount else R.string.auth_newHere) + " " + t(if (create) R.string.auth_signInLink else R.string.auth_createLink))
                }
            }
        }
    }
}

@Composable
fun PhoneScreen(app: InclusionApplication, nav: NavHostController) {
    val scope = rememberCoroutineScope()
    val activity = LocalContext.current as Activity
    var number by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var verification by remember { mutableStateOf<Pair<String, String>?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    Screen {
        item { PageHeader(t(R.string.app_name), t(R.string.phone_title), t(R.string.phone_hint)) }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val v = verification
                if (v == null) {
                    OutlinedTextField(number, { number = it }, label = { Text(t(R.string.phone_number)) }, placeholder = { Text(t(R.string.phone_placeholder)) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.fillMaxWidth())
                    Button(onClick = {
                        val e164 = normalizePhone(number)
                        if (e164 == null) { error = activity.getString(R.string.validation_phone); return@Button }
                        busy = true; error = null
                        scope.launch {
                            try { verification = app.auth.sendPhoneCode(activity, e164) to e164 } catch (e: AuthException) { error = activity.key("errors_${e.error.key}") }
                            busy = false
                        }
                    }, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = Tap)) { Text(t(R.string.phone_send)) }
                } else {
                    Muted(t(R.string.phone_codeSent, "phone" to v.second))
                    OutlinedTextField(code, { code = it.filter(Char::isDigit).take(6) }, label = { Text(t(R.string.phone_code)) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword), modifier = Modifier.fillMaxWidth())
                    Button(onClick = {
                        if (code.length != 6) { error = activity.getString(R.string.validation_code); return@Button }
                        busy = true; error = null
                        scope.launch {
                            try { app.auth.confirmPhoneCode(v.first, code) } catch (e: AuthException) { error = activity.key("errors_${e.error.key}") }
                            busy = false
                        }
                    }, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = Tap)) { Text(t(R.string.phone_confirm)) }
                    TextButton(onClick = { verification = null; code = "" }) { Text(t(R.string.phone_changeNumber)) }
                }
                error?.let { Banner(it, Tone.ERROR) }
                TextButton(onClick = { nav.popBackStack() }) { Text(t(R.string.phone_otherMethods)) }
            }
        }
    }
}
