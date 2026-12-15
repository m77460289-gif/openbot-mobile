package run.openbot.mobile.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val OpenbotColors = darkColorScheme(
    primary = Color(0xFF9DECC0),
    onPrimary = Color(0xFF052216),
    primaryContainer = Color(0xFF1A4731),
    onPrimaryContainer = Color(0xFFD0F9DE),
    secondary = Color(0xFFB1C7F4),
    onSecondary = Color(0xFF172A48),
    secondaryContainer = Color(0xFF263A5B),
    onSecondaryContainer = Color(0xFFDCE6FF),
    tertiary = Color(0xFFECCB9A),
    onTertiary = Color(0xFF3E2D12),
    background = Color(0xFF080E0B),
    onBackground = Color(0xFFE5F0E8),
    surface = Color(0xFF101A14),
    onSurface = Color(0xFFE5F0E8),
    surfaceVariant = Color(0xFF1B2921),
    onSurfaceVariant = Color(0xFFAAB9AF),
    outline = Color(0xFF3B4C41),
    outlineVariant = Color(0xFF26362D),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005)
)

@Composable
fun OpenbotTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = OpenbotColors,
        content = content
    )
}
