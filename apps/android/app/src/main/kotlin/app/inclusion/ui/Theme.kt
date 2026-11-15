// One design language with the web: brand tokens in light and dark, both WCAG 2.2 AA. Match device
// (default), Light or Dark.
package app.inclusion.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

enum class ThemeChoice { SYSTEM, LIGHT, DARK }

private val Light = lightColorScheme(
    primary = Color(0xFF0B5C55), onPrimary = Color.White,
    primaryContainer = Color(0xFFCDEDE8), onPrimaryContainer = Color(0xFF022B27),
    secondary = Color(0xFF8A3B12), onSecondary = Color.White,
    secondaryContainer = Color(0xFFFFE2D3), onSecondaryContainer = Color(0xFF3A1400),
    tertiaryContainer = Color(0xFFE6E1F6), onTertiaryContainer = Color(0xFF21183F),
    background = Color(0xFFFBFAF7), onBackground = Color(0xFF1B1C1A),
    surface = Color(0xFFFBFAF7), onSurface = Color(0xFF1B1C1A),
    surfaceVariant = Color(0xFFE4E3DD), onSurfaceVariant = Color(0xFF45463F),
    error = Color(0xFFB3261E), errorContainer = Color(0xFFF9DEDC), onErrorContainer = Color(0xFF410E0B),
    outline = Color(0xFF6F706A),
)

private val Dark = darkColorScheme(
    primary = Color(0xFF8ED6CC), onPrimary = Color(0xFF00382F),
    primaryContainer = Color(0xFF0B4F48), onPrimaryContainer = Color(0xFFCDEDE8),
    secondary = Color(0xFFFFB693), onSecondary = Color(0xFF552000),
    secondaryContainer = Color(0xFF6E2D08), onSecondaryContainer = Color(0xFFFFE2D3),
    tertiaryContainer = Color(0xFF3A3058), onTertiaryContainer = Color(0xFFE6E1F6),
    background = Color(0xFF121412), onBackground = Color(0xFFE4E3DD),
    surface = Color(0xFF121412), onSurface = Color(0xFFE4E3DD),
    surfaceVariant = Color(0xFF45463F), onSurfaceVariant = Color(0xFFC7C7BF),
    error = Color(0xFFF2B8B5), errorContainer = Color(0xFF8C1D18), onErrorContainer = Color(0xFFF9DEDC),
    outline = Color(0xFF91918A),
)

@Composable
fun InclusionTheme(choice: ThemeChoice, content: @Composable () -> Unit) {
    val dark = when (choice) {
        ThemeChoice.SYSTEM -> isSystemInDarkTheme()
        ThemeChoice.LIGHT -> false
        ThemeChoice.DARK -> true
    }
    MaterialTheme(colorScheme = if (dark) Dark else Light, content = content)
}
