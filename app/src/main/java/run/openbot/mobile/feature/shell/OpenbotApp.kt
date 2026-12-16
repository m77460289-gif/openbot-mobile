package run.openbot.mobile.feature.shell

import android.content.Context
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import java.text.DateFormat
import java.util.Date
import androidx.core.os.LocaleListCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import run.openbot.mobile.R
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentProvider
import run.openbot.mobile.core.model.AgentRun
import run.openbot.mobile.core.model.AgentRunStatus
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
    val lifecycleOwner = LocalLifecycleOwner.current
    val preferences = remember(context) {
        context.getSharedPreferences("openbot_mobile_preferences", Context.MODE_PRIVATE)
    }
    var showRuntimeOnboarding by rememberSaveable {
        mutableStateOf(!preferences.getBoolean("runtime_onboarding_seen", false))
    }

    fun closeOnboarding(deferSetup: Boolean) {
        preferences.edit().putBoolean("runtime_onboarding_seen", true).apply()
        if (deferSetup) viewModel.deferTermuxSetup()
        showRuntimeOnboarding = false
    }

    DisposableEffect(lifecycleOwner, viewModel) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) viewModel.onAppResumed()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Scaffold(
        containerColor = Page,
        contentColor = MaterialTheme.colorScheme.onBackground,
        bottomBar = {
            NavigationBar(
                containerColor = Color(0xFF0D1711),
                tonalElevation = 10.dp
            ) {
                AppDestination.entries.forEach { destination ->
                    val icon = when (destination) {
                        AppDestination.DASHBOARD -> Icons.Outlined.Dashboard
                        AppDestination.AGENTS -> Icons.Outlined.SmartToy
                        AppDestination.WORKSPACES -> Icons.Outlined.FolderOpen
                        AppDestination.QUEUE -> Icons.Outlined.History
                        AppDestination.SETTINGS -> Icons.Outlined.Settings
                    }
                    NavigationBarItem(
                        selected = state.destination == destination,
                        onClick = { viewModel.selectDestination(destination) },
                        icon = { Icon(icon, contentDescription = destinationLabel(destination)) },
                        label = { Text(destinationLabel(destination), maxLines = 1) }
                    )
                }
            }
        }
    ) { padding ->
        Column(
            Modifier
                .fillMaxSize()
                .background(Page)
                .padding(padding)
                .padding(horizontal = 18.dp)
        ) {
            AppHeader(
                title = screenTitle(state.destination),
                runtimeStatus = state.runtimeStatus
            )
            state.errorMessage?.let { message ->
                Surface(
                    color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.18f),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            message,
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.weight(1f),
                            style = MaterialTheme.typography.bodySmall
                        )
                        TextButton(onClick = viewModel::clearError) {
                            Text(stringResource(R.string.dismiss))
                        }
                    }
                }
                Spacer(Modifier.height(10.dp))
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                when (state.destination) {
                    AppDestination.DASHBOARD ->
                        Dashboard(
                            agentCount = state.agentProfiles.size,
                            runCount = state.agentRuns.size,
                            runtimeStatus = state.runtimeStatus,
                            onOpenSettings = { viewModel.selectDestination(AppDestination.SETTINGS) },
                            onOpenAgents = { viewModel.selectDestination(AppDestination.AGENTS) },
                            onOpenRuns = { viewModel.selectDestination(AppDestination.QUEUE) }
                        )
                    AppDestination.AGENTS ->
                        AgentsScreen(
                            profiles = state.agentProfiles,
                            runs = state.agentRuns,
                            runtimeStatus = state.runtimeStatus,
                            viewModel = viewModel,
                            onOpenRuns = { viewModel.selectDestination(AppDestination.QUEUE) }
                        )
                    AppDestination.WORKSPACES ->
                        Placeholder(
                            stringResource(R.string.workspace_placeholder_title),
                            stringResource(R.string.workspace_placeholder_body),
                            Icons.Outlined.FolderOpen
                        )
                    AppDestination.QUEUE ->
                        AgentRunsScreen(state.agentRuns)
                    AppDestination.SETTINGS ->
                        SettingsScreen(
                            status = state.runtimeStatus,
                            onRefresh = viewModel::refreshTermuxStatus,
                            onInstallTermux = viewModel::openTermuxInstallPage,
                            onOpenTermux = viewModel::openTermux,
                            onOpenPermissions = viewModel::openAppPermissionSettings,
                            onTestConnection = viewModel::testTermuxConnection,
                            onInspectDebian = viewModel::inspectDebianEnvironment,
                            onInstallDebian = viewModel::installDebianEnvironment,
                            onDeferTermux = viewModel::deferTermuxSetup,
                            onResumeTermux = viewModel::resumeTermuxSetup,
                            onDeferDebian = viewModel::deferDebianSetup,
                            onResumeDebian = viewModel::resumeDebianSetup
                        )
                }
            }
            Spacer(Modifier.height(8.dp))
        }
    }

    if (showRuntimeOnboarding) {
        AlertDialog(
            onDismissRequest = { closeOnboarding(deferSetup = true) },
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
                    closeOnboarding(deferSetup = false)
                    viewModel.selectDestination(AppDestination.SETTINGS)
                }) {
                    Text(stringResource(R.string.setup_now))
                }
            },
            dismissButton = {
                TextButton(onClick = { closeOnboarding(deferSetup = true) }) {
                    Text(stringResource(R.string.later))
                }
            }
        )
    }
}

@Composable
private fun AppHeader(title: String, runtimeStatus: TermuxRuntimeStatus) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 18.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(46.dp)
                .clip(RoundedCornerShape(15.dp))
                .background(Brush.linearGradient(listOf(Color(0xFF234C34), Color(0xFF142A1D)))),
            contentAlignment = Alignment.Center
        ) {
            GeometryMark(Modifier.size(34.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                "OPENBOT",
                color = Accent,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Bold
            )
            Text(
                title,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1
            )
        }
        RuntimeStatusPill(
            text = when {
                runtimeStatus.isLaunchingAgent -> stringResource(R.string.run_launching)
                runtimeStatus.isRuntimeReady -> stringResource(R.string.dashboard_runtime_ready)
                else -> stringResource(R.string.dashboard_runtime_setup)
            },
            success = runtimeStatus.isRuntimeReady || runtimeStatus.isLaunchingAgent
        )
    }
}

@Composable
private fun Dashboard(
    agentCount: Int,
    runCount: Int,
    runtimeStatus: TermuxRuntimeStatus,
    onOpenSettings: () -> Unit,
    onOpenAgents: () -> Unit,
    onOpenRuns: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(28.dp))
                .background(
                    Brush.linearGradient(
                        listOf(
                            Color(0xFF1D3A2A),
                            Color(0xFF14271D),
                            Color(0xFF101A14)
                        )
                    )
                )
                .border(1.dp, Color(0xFF3D624B), RoundedCornerShape(28.dp))
                .padding(20.dp)
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Text(
                            stringResource(R.string.dashboard_eyebrow),
                            color = Color(0xFFB9E8C9),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            stringResource(R.string.dashboard_hero_title),
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFFF0F8F2)
                        )
                    }
                    GeometryMark(Modifier.size(82.dp))
                }
                Text(
                    stringResource(R.string.dashboard_hero_body),
                    color = Color(0xFFC0D1C4),
                    style = MaterialTheme.typography.bodyMedium
                )
                HorizontalDivider(color = Color(0xFF496552))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(
                            stringResource(R.string.dashboard_runtime_heading),
                            color = Color(0xFFE8F5EA),
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            runtimeSummary(runtimeStatus),
                            color = Color(0xFFB7CABC),
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    RuntimeStatusPill(
                        text = when {
                            runtimeStatus.isLaunchingAgent -> stringResource(R.string.run_launching)
                            runtimeStatus.isRuntimeReady -> stringResource(R.string.dashboard_runtime_ready)
                            else -> stringResource(R.string.dashboard_runtime_setup)
                        },
                        success = runtimeStatus.isRuntimeReady || runtimeStatus.isLaunchingAgent
                    )
                }
                Button(
                    onClick = if (runtimeStatus.isRuntimeReady) onOpenAgents else onOpenSettings,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp)
                ) {
                    Text(
                        if (runtimeStatus.canLaunchAgents) {
                            stringResource(R.string.dashboard_open_agents)
                        } else {
                            stringResource(R.string.dashboard_open_settings)
                        }
                    )
                    Spacer(Modifier.width(8.dp))
                    Icon(Icons.Outlined.ChevronRight, contentDescription = null)
                }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            DashboardMetric(
                label = stringResource(R.string.metric_agent_profiles),
                value = agentCount.toString(),
                icon = Icons.Outlined.SmartToy,
                modifier = Modifier.weight(1f)
            )
            DashboardMetric(
                label = stringResource(R.string.dashboard_recent_runs),
                value = runCount.toString(),
                icon = Icons.Outlined.History,
                modifier = Modifier.weight(1f),
                onClick = onOpenRuns
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            DashboardActionTile(
                title = stringResource(R.string.nav_agents),
                subtitle = stringResource(R.string.add_agent),
                icon = Icons.Outlined.SmartToy,
                modifier = Modifier.weight(1f),
                onClick = onOpenAgents
            )
            DashboardActionTile(
                title = stringResource(R.string.nav_runs),
                subtitle = stringResource(R.string.runs_title),
                icon = Icons.Outlined.Terminal,
                modifier = Modifier.weight(1f),
                onClick = onOpenRuns
            )
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = Panel),
            shape = RoundedCornerShape(22.dp),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Column(
                Modifier.fillMaxWidth().padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                Text(
                    stringResource(R.string.next_milestone),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    stringResource(R.string.next_milestone_description),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }
    }
}

@Composable
private fun DashboardMetric(
    label: String,
    value: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null
) {
    Card(
        modifier = modifier.then(if (onClick != null) Modifier else Modifier),
        onClick = onClick ?: {},
        enabled = onClick != null,
        colors = CardDefaults.cardColors(containerColor = Panel),
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            Modifier.fillMaxWidth().padding(15.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(icon, contentDescription = null, tint = Accent)
            Text(value, color = Accent, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun DashboardActionTile(
    title: String,
    subtitle: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Card(
        onClick = onClick,
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = Color(0xFF16221A)),
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Row(
            Modifier.fillMaxWidth().padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(icon, contentDescription = null, tint = Accent)
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                Text(subtitle, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
            }
            Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun SettingsScreen(
    status: TermuxRuntimeStatus,
    onInstallTermux: () -> Unit,
    onOpenTermux: () -> Unit,
    onOpenPermissions: () -> Unit,
    onRefresh: () -> Unit,
    onTestConnection: () -> Unit,
    onInspectDebian: () -> Unit,
    onInstallDebian: () -> Unit,
    onDeferTermux: () -> Unit,
    onResumeTermux: () -> Unit,
    onDeferDebian: () -> Unit,
    onResumeDebian: () -> Unit
) {
    var showDebianInstallConfirmation by rememberSaveable { mutableStateOf(false) }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        SectionHeader(
            title = stringResource(R.string.runtime_section),
            subtitle = stringResource(R.string.termux_bridge_subtitle)
        )

        if (!status.isInstalled && status.isTermuxSetupDeferred) {
            SetupDeferredCard(
                title = stringResource(R.string.termux_setup_deferred_title),
                body = stringResource(R.string.termux_setup_deferred_body),
                onResume = onResumeTermux
            )
        } else if (!status.isInstalled) {
            Card(
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(22.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(11.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Download, contentDescription = null, tint = Accent)
                        Spacer(Modifier.width(10.dp))
                        Text(stringResource(R.string.termux_install_title), style = MaterialTheme.typography.titleLarge)
                        Spacer(Modifier.weight(1f))
                        RuntimeStatusPill(stringResource(R.string.not_detected), success = false)
                    }
                    Text(stringResource(R.string.termux_missing_body), color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Button(onClick = onInstallTermux, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Outlined.Download, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.install_termux))
                    }
                    TextButton(onClick = onDeferTermux, modifier = Modifier.align(Alignment.End)) {
                        Text(stringResource(R.string.setup_later))
                    }
                    Text(
                        stringResource(R.string.termux_source_warning),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }

        if (status.isInstalled && !status.hasRunCommandPermission && status.isTermuxSetupDeferred) {
            SetupDeferredCard(
                title = stringResource(R.string.termux_setup_deferred_title),
                body = stringResource(R.string.termux_setup_deferred_body),
                onResume = onResumeTermux
            )
        } else if (status.isInstalled && !status.hasRunCommandPermission) {
            Card(
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(22.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Security, contentDescription = null, tint = MaterialTheme.colorScheme.tertiary)
                        Spacer(Modifier.width(10.dp))
                        Text(stringResource(R.string.termux_bridge), style = MaterialTheme.typography.titleLarge)
                        Spacer(Modifier.weight(1f))
                        RuntimeStatusPill(stringResource(R.string.runtime_permission_required), success = false)
                    }
                    Text(stringResource(R.string.termux_setup_heading), style = MaterialTheme.typography.titleMedium)
                    Text(stringResource(R.string.termux_setup_line_1))
                    CodeSurface(stringResource(R.string.termux_setup_command))
                    Text(stringResource(R.string.termux_setup_line_2))
                    CodeSurface(stringResource(R.string.termux_allow_external))
                    Text(stringResource(R.string.termux_setup_line_3))
                    Text(stringResource(R.string.termux_setup_line_4))
                    Button(onClick = onOpenPermissions, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.open_app_permissions))
                    }
                    TextButton(onClick = onDeferTermux, modifier = Modifier.align(Alignment.End)) {
                        Text(stringResource(R.string.setup_later))
                    }
                    Text(
                        stringResource(R.string.termux_setup_security_note),
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }

        if (status.isInstalled && status.hasRunCommandPermission) {
            Card(
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(22.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Terminal, contentDescription = null, tint = Accent)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(stringResource(R.string.termux_bridge), style = MaterialTheme.typography.titleLarge)
                            Text(
                                stringResource(R.string.termux_bridge_subtitle),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        RuntimeStatusPill(
                            text = if (status.isConnected) stringResource(R.string.granted)
                            else stringResource(R.string.runtime_not_connected),
                            success = status.isConnected
                        )
                    }
                    StatusLine(
                        stringResource(R.string.termux_app),
                        stringResource(R.string.detected)
                    )
                    StatusLine(
                        stringResource(R.string.run_command_permission),
                        stringResource(R.string.granted)
                    )
                    when {
                        status.isTesting -> {
                            LinearProgressIndicator(Modifier.fillMaxWidth())
                            Text(stringResource(R.string.connection_auto_verifying), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        status.isConnected -> {
                            StatusLine(
                                stringResource(R.string.connection_verified_saved),
                                stringResource(R.string.granted)
                            )
                            Text(
                                stringResource(R.string.connection_recheck_hint),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                style = MaterialTheme.typography.bodySmall
                            )
                            TextButton(onClick = onTestConnection, modifier = Modifier.align(Alignment.End)) {
                                Text(stringResource(R.string.connection_retry))
                            }
                        }
                        else -> {
                            Text(
                                if (status.lastConnectionAttemptAtMillis == 0L) {
                                    stringResource(R.string.connection_auto_verifying)
                                } else {
                                    stringResource(R.string.notice_connection_failed)
                                },
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Button(
                                onClick = onTestConnection,
                                enabled = status.canTestConnection,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(stringResource(R.string.connection_retry))
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(onClick = onOpenTermux, modifier = Modifier.weight(1f)) {
                            Text(stringResource(R.string.open_termux))
                        }
                        OutlinedButton(onClick = onRefresh, modifier = Modifier.weight(1f)) {
                            Text(stringResource(R.string.refresh_status))
                        }
                    }
                    status.notice?.takeIf {
                        it == TermuxRuntimeNotice.CONNECTION_DENIED ||
                            it == TermuxRuntimeNotice.CONNECTION_TIMEOUT ||
                            it == TermuxRuntimeNotice.CONNECTION_START_FAILED
                    }?.let {
                        Text(runtimeNoticeText(it), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }

        SectionHeader(
            title = stringResource(R.string.debian_environment),
            subtitle = stringResource(R.string.debian_card_subtitle)
        )
        if (status.debianState == DebianEnvironmentState.PROOT_DISTRO_MISSING ||
            status.debianState == DebianEnvironmentState.DEBIAN_NOT_INSTALLED
        ) {
            if (status.isDebianSetupDeferred) {
                SetupDeferredCard(
                    title = stringResource(R.string.debian_setup_deferred_title),
                    body = stringResource(R.string.debian_setup_deferred_body),
                    onResume = onResumeDebian
                )
            } else {
                Card(
                    colors = CardDefaults.cardColors(containerColor = Panel),
                    shape = RoundedCornerShape(22.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column(
                        Modifier.fillMaxWidth().padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(11.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.Storage, contentDescription = null, tint = Accent)
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f)) {
                                Text(stringResource(R.string.debian_environment), style = MaterialTheme.typography.titleLarge)
                                Text(debianStatusText(status.debianState), color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            RuntimeStatusPill(debianStatusText(status.debianState), success = false)
                        }
                        if (!status.isConnected) {
                            Text(
                                stringResource(R.string.debian_needs_termux_connection),
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Button(
                            onClick = { showDebianInstallConfirmation = true },
                            enabled = status.canInstallDebian,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Outlined.Download, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text(stringResource(R.string.install_debian))
                        }
                        TextButton(onClick = onDeferDebian, modifier = Modifier.align(Alignment.End)) {
                            Text(stringResource(R.string.setup_later))
                        }
                        Text(
                            stringResource(R.string.debian_check_read_only),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }
        } else {
            Card(
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(22.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Storage, contentDescription = null, tint = Accent)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(stringResource(R.string.debian_environment), style = MaterialTheme.typography.titleLarge)
                            Text(debianStatusText(status.debianState), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        RuntimeStatusPill(
                            text = debianStatusText(status.debianState),
                            success = status.debianState == DebianEnvironmentState.STARTUP_VERIFIED
                        )
                    }
                    when (status.debianState) {
                        DebianEnvironmentState.NOT_CHECKED -> {
                            if (status.isConnected) {
                                LinearProgressIndicator(Modifier.fillMaxWidth())
                                Text(stringResource(R.string.debian_auto_checking), color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                Text(stringResource(R.string.debian_needs_termux_connection), color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        DebianEnvironmentState.CHECKING -> {
                            LinearProgressIndicator(Modifier.fillMaxWidth())
                            Text(stringResource(R.string.debian_auto_checking), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        DebianEnvironmentState.INSTALLING -> {
                            LinearProgressIndicator(Modifier.fillMaxWidth())
                            Text(stringResource(R.string.debian_installing), color = Accent)
                        }
                        DebianEnvironmentState.STARTING,
                        DebianEnvironmentState.INSTALLED -> {
                            LinearProgressIndicator(Modifier.fillMaxWidth())
                            Text(stringResource(R.string.debian_startup_verifying), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        DebianEnvironmentState.STARTUP_VERIFIED -> {
                            Text(
                                stringResource(R.string.debian_ready_saved),
                                color = Accent,
                                style = MaterialTheme.typography.bodyMedium
                            )
                            Text(
                                stringResource(R.string.debian_recheck_hint),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                style = MaterialTheme.typography.bodySmall
                            )
                            status.output?.let { CodeSurface(it) }
                        }
                        DebianEnvironmentState.ERROR -> {
                            Text(
                                runtimeNoticeText(status.notice ?: TermuxRuntimeNotice.DEBIAN_CHECK_FAILED),
                                color = MaterialTheme.colorScheme.error
                            )
                            Button(
                                onClick = onInspectDebian,
                                enabled = status.canInspectDebian,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(stringResource(R.string.debian_check_again))
                            }
                            status.output?.let { CodeSurface(it) }
                        }
                        DebianEnvironmentState.PROOT_DISTRO_MISSING,
                        DebianEnvironmentState.DEBIAN_NOT_INSTALLED -> Unit
                    }
                }
            }
        }

        SectionHeader(
            title = stringResource(R.string.appearance_section),
            subtitle = stringResource(R.string.language_subtitle)
        )
        LanguageSettings()
        Text(
            stringResource(R.string.play_protect_note_body),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(horizontal = 4.dp)
        )
    }

    if (showDebianInstallConfirmation) {
        AlertDialog(
            onDismissRequest = { showDebianInstallConfirmation = false },
            title = { Text(stringResource(R.string.debian_install_confirm_title)) },
            text = { Text(stringResource(R.string.debian_install_confirm_body)) },
            confirmButton = {
                Button(
                    onClick = {
                        showDebianInstallConfirmation = false
                        onResumeDebian()
                        onInstallDebian()
                    }
                ) {
                    Text(stringResource(R.string.debian_install_confirm_action))
                }
            },
            dismissButton = {
                TextButton(onClick = { showDebianInstallConfirmation = false }) {
                    Text(stringResource(R.string.cancel))
                }
            }
        )
    }
}

@Composable
private fun SectionHeader(title: String, subtitle: String) {
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
        Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun SetupDeferredCard(title: String, body: String, onResume: () -> Unit) {
    Card(
        colors = CardDefaults.cardColors(containerColor = Color(0xFF18241C)),
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Row(
            Modifier.fillMaxWidth().padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(Icons.Outlined.PauseCircleOutline, contentDescription = null, tint = MaterialTheme.colorScheme.tertiary)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(body, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            }
            TextButton(onClick = onResume) {
                Text(stringResource(R.string.continue_setup))
            }
        }
    }
}

@Composable
private fun LanguageSettings() {
    val configuration = LocalConfiguration.current
    val systemLanguageTag = configuration.locales[0].language
    val explicitLocale = AppCompatDelegate.getApplicationLocales().get(0)?.language
    val selectedLanguage = when {
        explicitLocale == null -> "system"
        explicitLocale.startsWith("fa") -> "fa"
        else -> "en"
    }
    val effectiveLanguage = if (systemLanguageTag.startsWith("fa")) {
        stringResource(R.string.language_persian)
    } else {
        stringResource(R.string.language_english)
    }
    val selectedLabel = when (selectedLanguage) {
        "fa" -> stringResource(R.string.language_persian)
        "en" -> stringResource(R.string.language_english)
        else -> stringResource(R.string.language_system)
    }
    var expanded by rememberSaveable { mutableStateOf(false) }

    Card(
        colors = CardDefaults.cardColors(containerColor = Panel),
        shape = RoundedCornerShape(20.dp)
    ) {
        Column(
            Modifier.fillMaxWidth().padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Language, contentDescription = null, tint = Accent)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.language), style = MaterialTheme.typography.titleLarge)
                    Text(
                        stringResource(R.string.language_subtitle),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }

            Box {
                OutlinedButton(
                    onClick = { expanded = true },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 13.dp)
                ) {
                    Icon(Icons.Outlined.Translate, contentDescription = null)
                    Spacer(Modifier.width(12.dp))
                    Text(selectedLabel, modifier = Modifier.weight(1f))
                    Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = null)
                }

                DropdownMenu(
                    expanded = expanded,
                    onDismissRequest = { expanded = false },
                    modifier = Modifier.width(260.dp)
                ) {
                    DropdownMenuItem(
                        text = { Text(stringResource(R.string.language_system)) },
                        leadingIcon = { Icon(Icons.Outlined.PhoneAndroid, contentDescription = null) },
                        trailingIcon = {
                            if (selectedLanguage == "system") {
                                Icon(Icons.Outlined.Check, contentDescription = null, tint = Accent)
                            }
                        },
                        onClick = {
                            expanded = false
                            AppCompatDelegate.setApplicationLocales(LocaleListCompat.getEmptyLocaleList())
                        }
                    )
                    DropdownMenuItem(
                        text = { Text(stringResource(R.string.language_persian)) },
                        leadingIcon = { Icon(Icons.Outlined.Translate, contentDescription = null) },
                        trailingIcon = {
                            if (selectedLanguage == "fa") {
                                Icon(Icons.Outlined.Check, contentDescription = null, tint = Accent)
                            }
                        },
                        onClick = {
                            expanded = false
                            AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags("fa"))
                        }
                    )
                    DropdownMenuItem(
                        text = { Text(stringResource(R.string.language_english)) },
                        leadingIcon = { Icon(Icons.Outlined.Translate, contentDescription = null) },
                        trailingIcon = {
                            if (selectedLanguage == "en") {
                                Icon(Icons.Outlined.Check, contentDescription = null, tint = Accent)
                            }
                        },
                        onClick = {
                            expanded = false
                            AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags("en"))
                        }
                    )
                }
            }

            if (selectedLanguage == "system") {
                Text(
                    stringResource(R.string.language_system_current, effectiveLanguage),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }
    }
}

@Composable
private fun RuntimeStatusPill(text: String, success: Boolean) {
    Surface(
        color = if (success) Accent.copy(alpha = 0.13f)
        else MaterialTheme.colorScheme.surfaceVariant,
        shape = RoundedCornerShape(50)
    ) {
        Text(
            text = text,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            color = if (success) Accent else MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.labelSmall,
            maxLines = 1
        )
    }
}

@Composable
private fun AgentsScreen(
    profiles: List<AgentProfile>,
    runs: List<AgentRun>,
    runtimeStatus: TermuxRuntimeStatus,
    viewModel: OpenbotViewModel,
    onOpenRuns: () -> Unit
) {
    var showDialog by rememberSaveable { mutableStateOf(false) }

    Column(
        Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(
                Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                Text(
                    stringResource(R.string.agent_profiles_heading),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    stringResource(R.string.agent_profile_only),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Button(
                onClick = { showDialog = true },
                shape = RoundedCornerShape(14.dp)
            ) {
                Icon(Icons.Outlined.Add, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.add_agent))
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(bottom = 8.dp)
        ) {
            if (profiles.isEmpty()) {
                item {
                    Placeholder(
                        stringResource(R.string.no_agent_profiles),
                        stringResource(R.string.no_agent_profiles_description),
                        Icons.Outlined.SmartToy
                    )
                }
            } else {
                items(profiles, key = { it.id }) { profile ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = Panel),
                        shape = RoundedCornerShape(20.dp),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                    ) {
                        Column(
                            Modifier.fillMaxWidth().padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Surface(
                                    color = Color(0xFF1C3224),
                                    shape = RoundedCornerShape(13.dp)
                                ) {
                                    Icon(
                                        Icons.Outlined.SmartToy,
                                        contentDescription = null,
                                        tint = Accent,
                                        modifier = Modifier.padding(10.dp).size(24.dp)
                                    )
                                }
                                Spacer(Modifier.width(12.dp))
                                Column(
                                    Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(5.dp)
                                ) {
                                    Text(
                                        text = profile.name,
                                        modifier = Modifier.fillMaxWidth(),
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    CompositionLocalProvider(
                                        LocalLayoutDirection provides LayoutDirection.Ltr
                                    ) {
                                        Text(
                                            text = agentProviderName(profile.provider) + " · " + profile.executable,
                                            modifier = Modifier.fillMaxWidth(),
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            style = MaterialTheme.typography.bodySmall,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.End
                            ) {
                                RuntimeStatusPill(
                                    text = stringResource(R.string.profile_saved_not_running),
                                    success = false
                                )
                            }
                            Text(
                                stringResource(R.string.profile_cli_not_verified),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                style = MaterialTheme.typography.labelSmall
                            )
                            Button(
                                onClick = { viewModel.launchAgent(profile) },
                                enabled = runtimeStatus.canLaunchAgents,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp)
                            ) {
                                Icon(Icons.Outlined.PlayArrow, contentDescription = null)
                                Spacer(Modifier.width(8.dp))
                                Text(stringResource(R.string.agent_launch_in_termux))
                            }
                            if (!runtimeStatus.canLaunchAgents) {
                                Text(
                                    stringResource(R.string.agent_runtime_required),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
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

            item {
                OutlinedButton(
                    onClick = onOpenRuns,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Outlined.History, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.agent_runs_count, runs.size))
                }
            }
            item {
                Text(
                    stringResource(R.string.agent_run_help),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall
                )
            }
            if (runtimeStatus.notice == TermuxRuntimeNotice.AGENT_SESSION_OPENED) {
                item {
                    Text(
                        stringResource(R.string.agent_session_opened_hint),
                        color = Accent,
                        style = MaterialTheme.typography.bodySmall
                    )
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
private fun AgentRunsScreen(runs: List<AgentRun>) {
    if (runs.isEmpty()) {
        Placeholder(
            stringResource(R.string.runs_empty_title),
            stringResource(R.string.runs_empty_body),
            Icons.Outlined.History
        )
        return
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            SectionHeader(
                title = stringResource(R.string.runs_title),
                subtitle = stringResource(R.string.agent_runs_count, runs.size)
            )
        }
        items(runs, key = { it.id }) { run ->
            Card(
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(15.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                run.agentName,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                Text(
                                    run.executable,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.bodySmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        RuntimeStatusPill(runStatusText(run.status), run.status == AgentRunStatus.SUCCEEDED)
                    }
                    Text(
                        stringResource(
                            R.string.run_started_at,
                            DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(run.startedAtEpochMillis))
                        ),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.labelSmall
                    )
                    run.exitCode?.let {
                        Text(
                            stringResource(R.string.run_exit_code, it),
                            color = if (it == 0) Accent else MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                    run.errorMessage?.takeIf(String::isNotBlank)?.let {
                        Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

@Composable
private fun runStatusText(status: AgentRunStatus): String {
    val id = when (status) {
        AgentRunStatus.STARTING -> R.string.run_launching
        AgentRunStatus.OPENED -> R.string.run_opened
        AgentRunStatus.RUNNING -> R.string.run_opened
        AgentRunStatus.SUCCEEDED -> R.string.run_succeeded
        AgentRunStatus.FAILED -> R.string.run_failed
    }
    return stringResource(id)
}

@Composable
private fun CreateAgentDialog(
    onDismiss: () -> Unit,
    onSave: (String, AgentProvider, String) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var provider by remember { mutableStateOf(AgentProvider.OPENCODE) }
    var executable by remember { mutableStateOf("") }
    val configuration = LocalConfiguration.current
    val dialogContentMaxHeight = (configuration.screenHeightDp * 0.52f)
        .coerceIn(160f, 420f)
        .dp

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.new_agent_profile)) },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = dialogContentMaxHeight)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text(stringResource(R.string.agent_name)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                AgentProvider.entries.forEach { item ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { provider = item }
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = agentProviderName(item),
                            modifier = Modifier.weight(1f),
                            style = MaterialTheme.typography.bodyLarge
                        )
                        RadioButton(
                            selected = provider == item,
                            onClick = { provider = item }
                        )
                    }
                }
                if (provider == AgentProvider.CUSTOM) {
                    OutlinedTextField(
                        value = executable,
                        onValueChange = { executable = it },
                        label = { Text(stringResource(R.string.executable_name)) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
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
private fun Placeholder(
    title: String,
    detail: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector = Icons.Outlined.Info
) {
    Card(
        colors = CardDefaults.cardColors(containerColor = Panel),
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            Modifier.fillMaxWidth().padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(9.dp)
        ) {
            Icon(icon, contentDescription = null, tint = Accent, modifier = Modifier.size(28.dp))
            Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
            Text(detail, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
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
        TermuxRuntimeNotice.TERMUX_INSTALL_OPEN_FAILED -> R.string.notice_termux_install_open_failed
        TermuxRuntimeNotice.APP_SETTINGS_OPEN_FAILED -> R.string.notice_settings_open_failed
        TermuxRuntimeNotice.DEBIAN_CHECK_WAITING -> R.string.notice_debian_waiting
        TermuxRuntimeNotice.PROOT_DISTRO_MISSING -> R.string.notice_proot_missing
        TermuxRuntimeNotice.DEBIAN_NOT_INSTALLED -> R.string.notice_debian_missing
        TermuxRuntimeNotice.DEBIAN_INSTALLED -> R.string.notice_debian_installed
        TermuxRuntimeNotice.DEBIAN_CHECK_FAILED -> R.string.notice_debian_check_failed
        TermuxRuntimeNotice.DEBIAN_STARTUP_WAITING -> R.string.notice_debian_startup_waiting
        TermuxRuntimeNotice.DEBIAN_STARTUP_SUCCESS -> R.string.notice_debian_startup_success
        TermuxRuntimeNotice.DEBIAN_STARTUP_FAILED -> R.string.notice_debian_startup_failed
        TermuxRuntimeNotice.DEBIAN_INSTALL_WAITING -> R.string.notice_debian_install_waiting
        TermuxRuntimeNotice.DEBIAN_INSTALL_SUCCESS -> R.string.notice_debian_install_success
        TermuxRuntimeNotice.DEBIAN_INSTALL_FAILED -> R.string.notice_debian_install_failed
        TermuxRuntimeNotice.AGENT_SESSION_WAITING -> R.string.run_launching
        TermuxRuntimeNotice.AGENT_SESSION_OPENED -> R.string.run_opened
        TermuxRuntimeNotice.AGENT_SESSION_FINISHED -> R.string.run_succeeded
        TermuxRuntimeNotice.AGENT_SESSION_FAILED -> R.string.run_failed
        TermuxRuntimeNotice.AGENT_SESSION_START_FAILED -> R.string.notice_connection_start_failed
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
        DebianEnvironmentState.STARTING -> R.string.debian_starting
        DebianEnvironmentState.INSTALLING -> R.string.debian_installing
        DebianEnvironmentState.STARTUP_VERIFIED -> R.string.debian_startup_verified
        DebianEnvironmentState.ERROR -> R.string.debian_check_failed
    }
    return stringResource(resourceId)
}

@Composable
private fun screenTitle(destination: AppDestination): String {
    val resourceId = when (destination) {
        AppDestination.DASHBOARD -> R.string.mobile_workspace
        AppDestination.AGENTS -> R.string.nav_agents
        AppDestination.WORKSPACES -> R.string.nav_workspaces
        AppDestination.QUEUE -> R.string.runs_title
        AppDestination.SETTINGS -> R.string.nav_settings
    }
    return stringResource(resourceId)
}

@Composable
private fun destinationLabel(destination: AppDestination): String {
    val resourceId = when (destination) {
        AppDestination.DASHBOARD -> R.string.nav_home
        AppDestination.AGENTS -> R.string.nav_agents
        AppDestination.WORKSPACES -> R.string.nav_workspaces
        AppDestination.QUEUE -> R.string.nav_runs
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
