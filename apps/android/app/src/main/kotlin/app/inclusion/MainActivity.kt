package app.inclusion

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import app.inclusion.ui.InclusionApp
import app.inclusion.ui.InclusionTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val app = application as InclusionApplication
        setContent {
            val theme by app.preferences.theme.collectAsState()
            InclusionTheme(theme) { InclusionApp(app) }
        }
    }
}
