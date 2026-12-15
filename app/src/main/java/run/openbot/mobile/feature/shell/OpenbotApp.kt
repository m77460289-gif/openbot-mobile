package run.openbot.mobile.feature.shell

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentProvider
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeStatus

private val Page = Color(0xFF0A0E0C)
private val Panel = Color(0xFF121916)
private val Accent = Color(0xFFB8F3D2)

@Composable
fun OpenbotApp(viewModel: OpenbotViewModel) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    Scaffold(containerColor = Page, bottomBar = {
        NavigationBar(containerColor = Panel) {
            AppDestination.entries.forEach { destination ->
                val icon = when (destination) {
                    AppDestination.DASHBOARD -> Icons.Outlined.Dashboard
                    AppDestination.AGENTS -> Icons.Outlined.SmartToy
                    AppDestination.WORKSPACES -> Icons.Outlined.FolderOpen
                    AppDestination.QUEUE -> Icons.Outlined.Timeline
                    AppDestination.SETTINGS -> Icons.Outlined.Settings
                }
                NavigationBarItem(
                    state.destination == destination,
                    { viewModel.selectDestination(destination) },
                    { Icon(icon, destination.label) },
                    label = { Text(destination.label) }
                )
            }
        }
    }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(18.dp)) {
            Text("OPENBOT", color = Accent, style = MaterialTheme.typography.labelLarge)
            Text("Mobile workspace", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            state.errorMessage?.let { message ->
                Text(message, color = MaterialTheme.colorScheme.error)
                TextButton(onClick = viewModel::clearError) { Text("Dismiss") }
            }
            Spacer(Modifier.height(16.dp))
            when (state.destination) {
                AppDestination.DASHBOARD -> Dashboard(state.agentProfiles.size, state.runtimeStatus)
                AppDestination.AGENTS -> AgentsScreen(state.agentProfiles, viewModel)
                AppDestination.WORKSPACES -> Placeholder("Workspaces", "Workspace registry and scoped project access are planned.")
                AppDestination.QUEUE -> Placeholder("Task queue", "Durable tasks, execution logs and cancellation are planned.")
                AppDestination.SETTINGS -> SettingsScreen(
                    status = state.runtimeStatus,
                    onRefresh = viewModel::refreshTermuxStatus,
                    onOpenTermux = viewModel::openTermux,
                    onOpenPermissions = viewModel::openAppPermissionSettings,
                    onTestConnection = viewModel::testTermuxConnection
                )
            }
        }
    }
}

@Composable
private fun Dashboard(agentCount: Int, runtimeStatus: TermuxRuntimeStatus) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(20.dp)) {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                GeometryMark(Modifier.size(100.dp).align(Alignment.CenterHorizontally))
                Text("Your agents. Your device.", style = MaterialTheme.typography.titleLarge)
                Text("A native Android workspace for terminal-based AI agents. The phone is the execution host.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Metric("Agent profiles", agentCount.toString(), Modifier.weight(1f))
            Metric("Runtime", runtimeStatus.summary, Modifier.weight(1f))
        }
        Placeholder("Next milestone", "Debian PRoot bootstrap and local process lifecycle.")
    }
}

@Composable
private fun SettingsScreen(
    status: TermuxRuntimeStatus,
    onRefresh: () -> Unit,
    onOpenTermux: () -> Unit,
    onOpenPermissions: () -> Unit,
    onTestConnection: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Local runtime", style = MaterialTheme.typography.headlineSmall)
        Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(18.dp)) {
            Column(
                Modifier.fillMaxWidth().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Termux bridge", style = MaterialTheme.typography.titleLarge)
                Text("Status: " + status.summary, color = if (status.isConnected) Accent else MaterialTheme.colorScheme.onSurfaceVariant)
                Text(
                    "Termux app: " + if (status.isInstalled) "Detected" else "Not detected",
                    style = MaterialTheme.typography.bodyMedium
                )
                Text(
                    "RUN_COMMAND permission: " + if (status.hasRunCommandPermission) "Granted" else "Not granted",
                    style = MaterialTheme.typography.bodyMedium
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                Text("One-time Termux configuration", style = MaterialTheme.typography.titleMedium)
                Text("1. Open Termux and edit this file:")
                Text("mkdir -p ~/.termux && nano ~/.termux/termux.properties", color = Accent, style = MaterialTheme.typography.bodySmall)
                Text("2. Add or update the following line. Keep other existing settings:")
                Surface(color = Page, shape = RoundedCornerShape(8.dp)) {
                    Text(
                        "allow-external-apps = true",
                        modifier = Modifier.fillMaxWidth().padding(10.dp),
                        color = Accent,
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
                Text("3. Save the file and restart Termux.")
                Text("4. Use Termux 0.109 or newer. In Android Settings, open OpenBot Mobile → Permissions → Additional permissions and allow 'Run commands in Termux environment'.")
                OutlinedButton(onClick = onOpenTermux, modifier = Modifier.fillMaxWidth()) {
                    Text("Open Termux")
                }
                OutlinedButton(onClick = onOpenPermissions, modifier = Modifier.fillMaxWidth()) {
                    Text("Open OpenBot app permissions")
                }
                OutlinedButton(onClick = onRefresh, modifier = Modifier.fillMaxWidth()) {
                    Text("Refresh status")
                }
                Button(
                    onClick = onTestConnection,
                    enabled = status.canTestConnection,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(if (status.isTesting) "Testing..." else "Test Termux connection")
                }
                status.resultMessage?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                status.output?.let {
                    Text("Command output", style = MaterialTheme.typography.labelLarge)
                    Text(it, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

@Composable
private fun AgentsScreen(profiles: List<AgentProfile>, viewModel: OpenbotViewModel) {
    var showDialog by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Agents", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
            Button(onClick = { showDialog = true }) { Text("Add agent") }
        }
        if (profiles.isEmpty()) Placeholder("No agent profiles", "Add a CLI profile. Saving it does not install or launch the tool.")
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(profiles, key = { it.id }) { profile ->
                Card(colors = CardDefaults.cardColors(containerColor = Panel)) {
                    Column(Modifier.fillMaxWidth().padding(14.dp)) {
                        Text(profile.name, style = MaterialTheme.typography.titleMedium)
                        Text(profile.provider.displayName + " · " + profile.executable, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("Saved profile · not verified as installed or running", color = MaterialTheme.colorScheme.tertiary, style = MaterialTheme.typography.labelSmall)
                        TextButton(onClick = { viewModel.deleteAgent(profile) }, modifier = Modifier.align(Alignment.End)) { Text("Remove") }
                    }
                }
            }
        }
    }
    if (showDialog) CreateAgentDialog(onDismiss = { showDialog = false }, onSave = { name, provider, executable ->
        viewModel.createAgent(name, provider, executable)
        showDialog = false
    })
}

@Composable
private fun CreateAgentDialog(onDismiss: () -> Unit, onSave: (String, AgentProvider, String) -> Unit) {
    var name by remember { mutableStateOf("") }
    var provider by remember { mutableStateOf(AgentProvider.OPENCODE) }
    var executable by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = onDismiss, title = { Text("New agent profile") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(name, { name = it }, label = { Text("Name") }, singleLine = true)
            AgentProvider.entries.forEach { item ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(provider == item, { provider = item })
                    Text(item.displayName)
                }
            }
            if (provider == AgentProvider.CUSTOM) OutlinedTextField(executable, { executable = it }, label = { Text("Executable name") }, singleLine = true)
            Text("This only saves configuration. It does not install or run the CLI.", style = MaterialTheme.typography.bodySmall)
        }
    }, confirmButton = { Button(onClick = { onSave(name, provider, executable) }) { Text("Save") } }, dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } })
}

@Composable
private fun Placeholder(title: String, detail: String) {
    Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(detail, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun Metric(label: String, value: String, modifier: Modifier = Modifier) {
    Card(modifier, colors = CardDefaults.cardColors(containerColor = Panel)) {
        Column(Modifier.padding(14.dp)) {
            Text(value, color = Accent, style = MaterialTheme.typography.titleLarge)
            Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun GeometryMark(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val d = size.minDimension
        drawCircle(Accent, d * .18f, Offset(d * .28f, d * .30f), style = Stroke(d * .045f))
        drawRoundRect(Color(0xFF7FAE91), Offset(d * .55f, d * .12f), androidx.compose.ui.geometry.Size(d * .30f, d * .30f), style = Stroke(d * .045f))
        val triangle = Path().apply {
            moveTo(d * .5f, d * .48f)
            lineTo(d * .82f, d * .86f)
            lineTo(d * .18f, d * .86f)
            close()
        }
        drawPath(triangle, Color(0xFFB2C9A9), style = Stroke(d * .045f))
    }
}
