package run.openbot.mobile.ui.theme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
private val OpenbotColors = darkColorScheme(primary = Color(0xFFB8F3D2), onPrimary = Color(0xFF092016), secondary = Color(0xFF9BC8B0), background = Color(0xFF0A0E0C), surface = Color(0xFF121916), surfaceVariant = Color(0xFF1C2721), onSurface = Color(0xFFE8F1EB), onSurfaceVariant = Color(0xFFAAB9AF), outline = Color(0xFF39473E), error = Color(0xFFFFB4AB))
@Composable fun OpenbotTheme(content: @Composable () -> Unit) { MaterialTheme(colorScheme = OpenbotColors, content = content) }
