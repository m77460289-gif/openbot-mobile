package run.openbot.mobile.feature.shell

import android.content.Context
import androidx.appcompat.app.AppCompatDelegate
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.os.LocaleListCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import run.openbot.mobile.R
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentProvider
import run.openbot.mobile.platform.runtime.termux.DebianEnvironmentState
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeNotice
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeStatus

private val Page = Color(0xFF0A0E0C)
private val Panel = Color(0xFF121916)
private val Accent = Color(0xFFB8F3D2)

@Composable
fun OpenbotApp(viewModel: OpenbotViewModel) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val preferences = remember(context) {
        context.getSharedPreferences("openbot_mobile_preferences", Context.MODE_PRIVATE)
    }
    var showRuntimeOnboarding by rememberSaveable {
        mutableStateOf(!preferences.getBoolean("runtime_onboarding_seen", false))
    }

    fun closeOnboarding() {
        preferences.edit().putBoolean("runtime_onboarding_seen", true).apply()
        showRuntimeOnboarding = false
    }

    Scaffold(
        containerColor = Page,
        bottomBar = {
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
                        selected = state.destination == destination,
                        onClick = { viewModel.selectDestination(destination) },
                        icon = { Icon(icon, contentDescription = destinationLabel(destination)) },
                        label = { Text(destinationLabel(destination)) }
                    )
                }
            }
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(18.dp)) {
            Text("OPENBOT", color = Accent, style = MaterialTheme.typography.labelLarge)
            Text(
                stringResource(R.string.mobile_workspace),
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold
            )
            state.errorMessage?.let { message ->
                Text(message, color = MaterialTheme.colorScheme.error)
                TextButton(onClick = viewModel::clearError) {
                    Text(stringResource(R.string.dismiss))
                }
            }
            Spacer(Modifier.height(16.dp))
            when (state.destination) {
                AppDestination.DASHBOARD ->
                    Dashboard(state.agentProfiles.size, state.runtimeStatus)
                AppDestination.AGENTS ->
                    AgentsScreen(state.agentProfiles, viewModel)
                AppDestination.WORKSPACES ->
                    Placeholder(
                        stringResource(R.string.workspace_placeholder_title),
                        stringResource(R.string.workspace_placeholder_body)
                    )
                AppDestination.QUEUE ->
                    Placeholder(
                        stringResource(R.string.queue_placeholder_title),
                        stringResource(R.string.queue_placeholder_body)
                    )
                AppDestination.SETTINGS ->
                    SettingsScreen(
                        status = state.runtimeStatus,
                        onRefresh = viewModel::refreshTermuxStatus,
                        onOpenTermux = viewModel::openTermux,
                        onOpenPermissions = viewModel::openAppPermissionSettings,
                        onTestConnection = viewModel::testTermuxConnection,
                        onInspectDebian = viewModel::inspectDebianEnvironment
                    )
            }
        }
    }

    if (showRuntimeOnboarding) {
        AlertDialog(
            onDismissRequest = ::closeOnboarding,
            title = { Text(stringResource(R.string.onboarding_title)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(stringResource(R.string.onboarding_body))
                    HorizontalDivider()
                    Text(
                        stringResource(R.string.onboarding_warning_title),
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.error
                    )
                    Text(stringResource(R.string.onboarding_warning_body))
                }
            },
            confirmButton = {
                Button(onClick = {
                    closeOnboarding()
                    viewModel.selectDestination(AppDestination.SETTINGS)
                }) {
                    Text(stringResource(R.string.setup_now))
                }
            },
            dismissButton = {
                TextButton(onClick = ::closeOnboarding) {
                    Text(stringResource(R.string.later))
                }
            }
        )
    }
}

@Composable
private fun Dashboard(agentCount: Int, runtimeStatus: TermuxRuntimeStatus) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Card(
            colors = CardDefaults.cardColors(containerColor = Panel),
            shape = RoundedCornerShape(20.dp)
        ) {
            Column(
                Modifier.fillMaxWidth().padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                GeometryMark(Modifier.size(100.dp).align(Alignment.CenterHorizontally))
                Text(
                    stringResource(R.string.dashboard_hero_title),
                    style = MaterialTheme.typography.titleLarge
                )
                Text(
                    stringResource(R.string.dashboard_hero_body),
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Metric(
                stringResource(R.string.metric_agent_profiles),
                agentCount.toString(),
                Modifier.weight(1f)
            )
            Metric(
                stringResource(R.string.metric_runtime),
                runtimeSummary(runtimeStatus),
                Modifier.weight(1f)
            )
        }
        Placeholder(
            stringResource(R.string.next_milestone),
            stringResource(R.string.next_milestone_description)
        )
    }
}

@Composable
private fun SettingsScreen(
    status: TermuxRuntimeStatus,
    onRefresh: () -> Unit,
    onOpenTermux: () -> Unit,
    onOpenPermissions: () -> Unit,
    onTestConnection: () -> Unit,
    onInspectDebian: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(stringResource(R.string.nav_settings), style = MaterialTheme.typography.headlineSmall)
        LanguageSettings()

        Card(
            colors = CardDefaults.cardColors(containerColor = Panel),
            shape = RoundedCornerShape(18.dp)
        ) {
            Column(
                Modifier.fillMaxWidth().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(stringResource(R.string.termux_bridge), style = MaterialTheme.typography.titleLarge)
                Text(
                    runtimeSummary(status),
                    color = if (status.isConnected) Accent else MaterialTheme.colorScheme.onSurfaceVariant
                )
                StatusLine(
                    stringResource(R.string.termux_app),
                    if (status.isInstalled) stringResource(R.string.detected)
                    else stringResource(R.string.not_detected)
                )
                StatusLine(
                    stringResource(R.string.run_command_permission),
                    if (status.hasRunCommandPermission) stringResource(R.string.granted)
                    else stringResource(R.string.not_granted)
                )

                if (!status.hasRunCommandPermission || !status.isConnected) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    Text(
                        stringResource(R.string.termux_setup_heading),
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(stringResource(R.string.termux_setup_line_1))
                    CodeSurface(stringResource(R.string.termux_setup_command))
                    Text(stringResource(R.string.termux_setup_line_2))
                    CodeSurface(stringResource(R.string.termux_allow_external))
                    Text(stringResource(R.string.termux_setup_line_3))
                    Text(stringResource(R.string.termux_setup_line_4))
                    Text(
                        stringResource(R.string.termux_setup_security_note),
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall
                    )
                }

                OutlinedButton(onClick = onOpenTermux, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.open_termux))
                }
                OutlinedButton(onClick = onOpenPermissions, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.open_app_permissions))
                }
                OutlinedButton(onClick = onRefresh, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.refresh_status))
                }
                Button(
                    onClick = onTestConnection,
                    enabled = status.canTestConnection,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        if (status.isTesting) stringResource(R.string.testing)
                        else stringResource(R.string.test_termux_connection)
                    )
                }

                status.notice?.let { notice ->
                    Text(
                        runtimeNoticeText(notice),
                        color = if (
                            notice == TermuxRuntimeNotice.CONNECTION_SUCCESS ||
                            notice == TermuxRuntimeNotice.DEBIAN_INSTALLED
                        ) Accent else MaterialTheme.colorScheme.onSurface
                    )
                }
                status.detail?.let {
                    Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                status.output?.let {
                    Text(stringResource(R.string.connection_output), style = MaterialTheme.typography.labelLarge)
                    CodeSurface(it)
                }
            }
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = Panel),
            shape = RoundedCornerShape(18.dp)
        ) {
            Column(
                Modifier.fillMaxWidth().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(stringResource(R.string.debian_environment), style = MaterialTheme.typography.titleLarge)
                Text(debianStatusText(status.debianState))
                Button(
                    onClick = onInspectDebian,
                    enabled = status.canInspectDebian,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        if (status.isCheckingDebian) stringResource(R.string.checking_debian)
                        else stringResource(R.string.check_debian_status)
                    )
                }
                Text(
                    stringResource(R.string.notice_debian_waiting),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }
    }
}

@Composable
private fun LanguageSettings() {
    val configuration = LocalConfiguration.current
    val appLocaleTags = AppCompatDelegate.getApplicationLocales().toLanguageTags()
    val language = when {
        appLocaleTags.isBlank() -> "system"
        appLocaleTags.startsWith("fa") -> "fa"
        else -> "en"
    }
    val systemLanguage = configuration.locales[0].language
    val currentLanguageLabel = when {
        language == "system" && systemLanguage == "fa" -> stringResource(R.string.language_persian)
        language == "system" -> stringResource(R.string.language_english)
        language == "fa" -> stringResource(R.string.language_persian)
        else -> stringResource(R.string.language_english)
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.language), style = MaterialTheme.typography.titleMedium)
        Text(
            currentLanguageLabel,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = language == "system",
                onClick = {
                    AppCompatDelegate.setApplicationLocales(LocaleListCompat.getEmptyLocaleList())
                },
                label = { Text(stringResource(R.string.language_system)) }
            )
            FilterChip(
                selected = language == "fa",
                onClick = {
                    AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags("fa"))
                },
                label = { Text(stringResource(R.string.language_persian)) }
            )
            FilterChip(
                selected = language == "en",
                onClick = {
                    AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags("en"))
                },
                label = { Text(stringResource(R.string.language_english)) }
            )
        }
    }
}

@Composable
private fun AgentsScreen(profiles: List<AgentProfile>, viewModel: OpenbotViewModel) {
    var showDialog by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                stringResource(R.string.agents_title),
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.weight(1f)
            )
            Button(onClick = { showDialog = true }) {
                Text(stringResource(R.string.add_agent))
            }
        }
        if (profiles.isEmpty()) {
            Placeholder(
                stringResource(R.string.no_agent_profiles),
                stringResource(R.string.no_agent_profiles_description)
            )
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(profiles, key = { it.id }) { profile ->
                Card(colors = CardDefaults.cardColors(containerColor = Panel)) {
                    Column(Modifier.fillMaxWidth().padding(14.dp)) {
                        Text(profile.name, style = MaterialTheme.typography.titleMedium)
                        Text(
                            agentProviderName(profile.provider) + " · " + profile.executable,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            stringResource(R.string.profile_saved_not_running),
                            color = MaterialTheme.colorScheme.tertiary,
                            style = MaterialTheme.typography.labelSmall
                        )
                        TextButton(
                            onClick = { viewModel.deleteAgent(profile) },
                            modifier = Modifier.align(Alignment.End)
                        ) {
                            Text(stringResource(R.string.remove))
                        }
                    }
                }
            }
        }
    }
    if (showDialog) {
        CreateAgentDialog(
            onDismiss = { showDialog = false },
            onSave = { name, provider, executable ->
                viewModel.createAgent(name, provider, executable)
                showDialog = false
            }
        )
    }
}

@Composable
private fun CreateAgentDialog(
    onDismiss: () -> Unit,
    onSave: (String, AgentProvider, String) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var provider by remember { mutableStateOf(AgentProvider.OPENCODE) }
    var executable by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.new_agent_profile)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text(stringResource(R.string.agent_name)) },
                    singleLine = true
                )
                AgentProvider.entries.forEach { item ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        RadioButton(selected = provider == item, onClick = { provider = item })
                        Text(agentProviderName(item))
                    }
                }
                if (provider == AgentProvider.CUSTOM) {
                    OutlinedTextField(
                        value = executable,
                        onValueChange = { executable = it },
                        label = { Text(stringResource(R.string.executable_name)) },
                        singleLine = true
                    )
                }
                Text(
                    stringResource(R.string.profile_only_notice),
                    style = MaterialTheme.typography.bodySmall
                )
            }
        },
        confirmButton = {
            Button(onClick = { onSave(name, provider, executable) }) {
                Text(stringResource(R.string.save))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(stringResource(R.string.cancel))
            }
        }
    )
}

@Composable
private fun Placeholder(title: String, detail: String) {
    Card(
        colors = CardDefaults.cardColors(containerColor = Panel),
        shape = RoundedCornerShape(18.dp)
    ) {
        Column(
            Modifier.fillMaxWidth().padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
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
private fun StatusLine(label: String, value: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun CodeSurface(value: String) {
    Surface(color = Page, shape = RoundedCornerShape(8.dp)) {
        Text(
            value,
            modifier = Modifier.fillMaxWidth().padding(10.dp),
            color = Accent,
            style = MaterialTheme.typography.bodySmall
        )
    }
}

@Composable
private fun runtimeSummary(status: TermuxRuntimeStatus): String {
    val resourceId = when {
        !status.isInstalled -> R.string.runtime_termux_not_installed
        !status.hasRunCommandPermission -> R.string.runtime_permission_required
        status.isTesting -> R.string.runtime_testing
        status.isConnected -> R.string.runtime_connected
        else -> R.string.runtime_not_connected
    }
    return stringResource(resourceId)
}

@Composable
private fun runtimeNoticeText(notice: TermuxRuntimeNotice): String {
    val resourceId = when (notice) {
        TermuxRuntimeNotice.TERMUX_NOT_INSTALLED -> R.string.notice_termux_missing
        TermuxRuntimeNotice.PERMISSION_REQUIRED -> R.string.notice_permission_required
        TermuxRuntimeNotice.WAITING_FOR_TERMUX -> R.string.notice_waiting
        TermuxRuntimeNotice.CONNECTION_SUCCESS -> R.string.notice_connection_success
        TermuxRuntimeNotice.CONNECTION_DENIED -> R.string.notice_connection_denied
        TermuxRuntimeNotice.CONNECTION_START_FAILED -> R.string.notice_connection_start_failed
        TermuxRuntimeNotice.CONNECTION_FAILED -> R.string.notice_connection_failed
        TermuxRuntimeNotice.CONNECTION_TIMEOUT -> R.string.notice_connection_timeout
        TermuxRuntimeNotice.TERMUX_OPEN_FAILED -> R.string.notice_termux_open_failed
        TermuxRuntimeNotice.APP_SETTINGS_OPEN_FAILED -> R.string.notice_settings_open_failed
        TermuxRuntimeNotice.DEBIAN_CHECK_WAITING -> R.string.notice_debian_waiting
        TermuxRuntimeNotice.PROOT_DISTRO_MISSING -> R.string.notice_proot_missing
        TermuxRuntimeNotice.DEBIAN_NOT_INSTALLED -> R.string.notice_debian_missing
        TermuxRuntimeNotice.DEBIAN_INSTALLED -> R.string.notice_debian_installed
        TermuxRuntimeNotice.DEBIAN_CHECK_FAILED -> R.string.notice_debian_check_failed
    }
    return stringResource(resourceId)
}

@Composable
private fun debianStatusText(state: DebianEnvironmentState): String {
    val resourceId = when (state) {
        DebianEnvironmentState.NOT_CHECKED -> R.string.debian_not_checked
        DebianEnvironmentState.CHECKING -> R.string.debian_checking
        DebianEnvironmentState.PROOT_DISTRO_MISSING -> R.string.proot_distro_missing
        DebianEnvironmentState.DEBIAN_NOT_INSTALLED -> R.string.debian_not_installed
        DebianEnvironmentState.INSTALLED -> R.string.debian_installed
        DebianEnvironmentState.ERROR -> R.string.debian_check_failed
    }
    return stringResource(resourceId)
}

@Composable
private fun destinationLabel(destination: AppDestination): String {
    val resourceId = when (destination) {
        AppDestination.DASHBOARD -> R.string.nav_home
        AppDestination.AGENTS -> R.string.nav_agents
        AppDestination.WORKSPACES -> R.string.nav_workspaces
        AppDestination.QUEUE -> R.string.nav_queue
        AppDestination.SETTINGS -> R.string.nav_settings
    }
    return stringResource(resourceId)
}

@Composable
private fun agentProviderName(provider: AgentProvider): String {
    val resourceId = when (provider) {
        AgentProvider.OPENCODE -> R.string.provider_opencode
        AgentProvider.CODEX -> R.string.provider_codex
        AgentProvider.CLAUDE_CODE -> R.string.provider_claude
        AgentProvider.GEMINI_CLI -> R.string.provider_gemini
        AgentProvider.CUSTOM -> R.string.provider_custom
    }
    return stringResource(resourceId)
}

@Composable
private fun GeometryMark(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val d = size.minDimension
        drawCircle(Accent, d * .18f, Offset(d * .28f, d * .30f), style = Stroke(d * .045f))
        drawRoundRect(
            Color(0xFF7FAE91),
            Offset(d * .55f, d * .12f),
            androidx.compose.ui.geometry.Size(d * .30f, d * .30f),
            style = Stroke(d * .045f)
        )
        val triangle = Path().apply {
            moveTo(d * .5f, d * .48f)
            lineTo(d * .82f, d * .86f)
            lineTo(d * .18f, d * .86f)
            close()
        }
        drawPath(triangle, Color(0xFFB2C9A9), style = Stroke(d * .045f))
    }
}
