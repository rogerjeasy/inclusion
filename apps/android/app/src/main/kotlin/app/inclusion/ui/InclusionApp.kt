// App shell: guests see the welcome and sign-in screens (GuestOnly); a signed-in person or a demo
// sees the workspace (RequireSession). The security rules remain the boundary (AGENTS.md §2.6).
package app.inclusion.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.PortalStatus
import app.inclusion.application.SessionUser
import app.inclusion.application.TherapySeed
import app.inclusion.system.HearthPushNotice

object Routes {
    const val WELCOME = "welcome"
    const val SIGN_IN = "signin"
    const val CREATE = "create"
    const val PHONE = "phone"
    const val HOME = "home"
    const val RECORDS = "records"
    const val FACTS = "facts"
    const val TIMELINE = "timeline"
    const val RESULTS = "results"
    const val TRIAL = "trial/{id}"
    const val DOOR = "door"
    const val CROSSROADS = "crossroads"
    const val BRIEF = "brief"
    const val PRIVACY = "privacy"
    const val SETTINGS = "settings"
    const val SAVED = "saved"
    const val BROWSE = "browse"
    const val GLOSSARY = "glossary"
    const val INTERVIEW = "interview"
    const val PROFILES = "profiles"
    const val PRESSURE = "pressure"
    const val VISITS = "visits"
    const val NEW_RESULTS = "new-results"
    const val PULSE = "pulse"
    const val CIRCLE = "circle"
    fun trial(id: String) = "trial/$id"
}

@Composable
fun InclusionApp(app: InclusionApplication) {
    var user by remember { mutableStateOf(app.auth.current) }
    DisposableEffect(Unit) { onDispose(app.auth.observe { user = it }) }
    val nav = rememberNavController()
    val view by app.patient.view.collectAsState()
    // OPS-05: a build below min_app_version_android shows only the update screen.
    if (view.updateRequired) { UpdateRequiredScreen(); return }
    if (user == null) GuestApp(app, nav) else Workspace(app, nav, user!!)
}

@Composable
private fun GuestApp(app: InclusionApplication, nav: NavHostController) {
    Scaffold { pad ->
        NavHost(nav, startDestination = Routes.WELCOME, modifier = Modifier.padding(pad)) {
            composable(Routes.WELCOME) { WelcomeScreen(app, nav) }
            composable(Routes.SIGN_IN) { EmailAuthScreen(app, nav, create = false) }
            composable(Routes.CREATE) { EmailAuthScreen(app, nav, create = true) }
            composable(Routes.PHONE) { PhoneScreen(app, nav) }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Workspace(app: InclusionApplication, nav: NavHostController, user: SessionUser) {
    val view by app.patient.view.collectAsState()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: Routes.HOME
    val isTab = Section.isLanding(route)
    val section = Section.of(route)
    val portal by app.patient.portal.collectAsState()
    // Door Check hands the checked drug to Crossroads in memory (never in a route string).
    var crossroadsSeed by remember { mutableStateOf<TherapySeed?>(null) }
    // Results Before the Call: door news on the Doors tab until the Doors section is opened.
    val doorNews = if (view.ready) app.results.inbox(view.state).doorNews.size else 0
    LaunchedEffect(section, doorNews) { if (section == Section.DOORS && doorNews > 0) app.results.doorsSeen() }
    val ctx = androidx.compose.ui.platform.LocalContext.current
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(t(R.string.app_name), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = {
                    if (!isTab) IconButton(onClick = { nav.popBackStack() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, t(R.string.common_back)) }
                },
                actions = {
                    // PRV-08: where trial questions are answered, always visible.
                    CapabilityBadge(view, app.hearth)
                    IconButton(onClick = { nav.navigate(Routes.SETTINGS) }) { Icon(Icons.Filled.Settings, t(R.string.preferences_label)) }
                },
            )
        },
        bottomBar = {
            // Today, Doors, Records, Circle: a tab stays selected on every screen of its section.
            val tabsLabel = t(R.string.appNav_tabsLabel)
            NavigationBar(Modifier.semantics { isTraversalGroup = true; contentDescription = tabsLabel }) {
                for (tab in Section.entries) {
                    val selected = section == tab
                    val news = if (tab == Section.DOORS) doorNews else 0
                    NavigationBarItem(
                        selected = selected,
                        onClick = { nav.navigate(tab.landing) { popUpTo(Routes.HOME); launchSingleTop = true } },
                        icon = { DoorNewsIcon(tab.icon(selected), news) },
                        modifier = if (news > 0) Modifier.semantics { stateDescription = ctx.doorNewsLabel(news) } else Modifier,
                        label = { Text(t(tab.label), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    )
                }
            }
        },
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize()) {
            if (!view.ready) { Screen { item { Muted(t(R.string.app_loading)) } }; return@Column }
            // Back from the patient portal's sign-in (REC-03): show the read where it was started.
            LaunchedEffect(portal) { if (portal == PortalStatus.Reading && route != Routes.RECORDS) nav.navigate(Routes.RECORDS) }
            // A tap on a circle alert's notice: the Family circle, with the alert and Call the clinic.
            val open by app.openRequest.collectAsState()
            LaunchedEffect(open) {
                if (open == HearthPushNotice.OPEN_CIRCLE) {
                    app.openRequest.value = null
                    nav.navigate(Routes.CIRCLE) { launchSingleTop = true }
                }
            }
            NavHost(nav, startDestination = Routes.HOME) {
                composable(Routes.HOME) { HomeScreen(app, nav, view) }
                composable(Routes.RECORDS) { RecordsScreen(app, nav, view) }
                composable(Routes.FACTS) { FactsScreen(app, nav, view) }
                composable(Routes.TIMELINE) { TimelineScreen(app, view) }
                composable(Routes.RESULTS) { ResultsScreen(app, nav, view) }
                composable(Routes.TRIAL) { e -> TrialScreen(app, nav, view, e.arguments?.getString("id") ?: "") }
                composable(Routes.DOOR) { DoorCheckScreen(app, view) { seed -> crossroadsSeed = seed; nav.navigate(Routes.CROSSROADS) } }
                composable(Routes.CROSSROADS) { CrossroadsScreen(app, view, crossroadsSeed, { crossroadsSeed = null }) { nav.navigate(Routes.BRIEF) } }
                composable(Routes.BRIEF) { BriefScreen(app, view) }
                composable(Routes.PRIVACY) { PrivacyScreen(app, view) { nav.navigate(it) } }
                composable(Routes.SETTINGS) { SettingsScreen(app, user) { nav.navigate(it) } }
                composable(Routes.SAVED) { SavedCompareScreen(app, nav, view) }
                composable(Routes.BROWSE) { BrowseScreen(nav, view) }
                composable(Routes.GLOSSARY) { GlossaryScreen(app) }
                composable(Routes.INTERVIEW) { InterviewScreen(app, nav, view) }
                composable(Routes.PROFILES) { ProfilesScreen(app, view) }
                composable(Routes.PRESSURE) { PressureScreen(app, view) }
                composable(Routes.VISITS) { VisitsScreen(app, nav, view) }
                composable(Routes.NEW_RESULTS) { NewResultsScreen(app, nav, view) }
                composable(Routes.PULSE) { PulseScreen(app) }
                composable(Routes.CIRCLE) { HearthScreen(app, view) { nav.navigate(it) } }
            }
        }
    }
}
