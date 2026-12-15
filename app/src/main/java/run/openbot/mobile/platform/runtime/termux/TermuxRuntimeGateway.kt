package run.openbot.mobile.platform.runtime.termux

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.CliLaunchPolicy
import java.util.concurrent.atomic.AtomicInteger

enum class TermuxRuntimeNotice {
    TERMUX_NOT_INSTALLED,
    PERMISSION_REQUIRED,
    WAITING_FOR_TERMUX,
    CONNECTION_SUCCESS,
    CONNECTION_DENIED,
    CONNECTION_START_FAILED,
    CONNECTION_FAILED,
    CONNECTION_TIMEOUT,
    TERMUX_OPEN_FAILED,
    TERMUX_INSTALL_OPEN_FAILED,
    APP_SETTINGS_OPEN_FAILED,
    DEBIAN_CHECK_WAITING,
    DEBIAN_INSTALL_WAITING,
    DEBIAN_INSTALL_SUCCESS,
    DEBIAN_INSTALL_FAILED,
    PROOT_DISTRO_MISSING,
    DEBIAN_NOT_INSTALLED,
    DEBIAN_INSTALLED,
    DEBIAN_CHECK_FAILED,
    DEBIAN_STARTUP_WAITING,
    DEBIAN_STARTUP_SUCCESS,
    DEBIAN_STARTUP_FAILED,
    AGENT_SESSION_WAITING,
    AGENT_SESSION_OPENED,
    AGENT_SESSION_FINISHED,
    AGENT_SESSION_FAILED,
    AGENT_SESSION_START_FAILED
}

enum class DebianEnvironmentState {
    NOT_CHECKED,
    CHECKING,
    PROOT_DISTRO_MISSING,
    DEBIAN_NOT_INSTALLED,
    INSTALLED,
    INSTALLING,
    STARTING,
    STARTUP_VERIFIED,
    ERROR
}

data class TermuxRuntimeStatus(
    val isInstalled: Boolean = false,
    val hasRunCommandPermission: Boolean = false,
    val isTesting: Boolean = false,
    val isConnected: Boolean = false,
    val isCheckingDebian: Boolean = false,
    val isTestingDebian: Boolean = false,
    val isInstallingDebian: Boolean = false,
    val isLaunchingAgent: Boolean = false,
    val isTermuxSetupDeferred: Boolean = false,
    val isDebianSetupDeferred: Boolean = false,
    val lastConnectionAttemptAtMillis: Long = 0L,
    val lastConnectionVerifiedAtMillis: Long = 0L,
    val lastDebianCheckAtMillis: Long = 0L,
    val notice: TermuxRuntimeNotice? = null,
    val detail: String? = null,
    val output: String? = null,
    val debianState: DebianEnvironmentState = DebianEnvironmentState.NOT_CHECKED
) {
    val canTestConnection: Boolean
        get() = isInstalled && hasRunCommandPermission && !isTesting

    val canInspectDebian: Boolean
        get() = isConnected &&
            !isCheckingDebian &&
            !isTesting &&
            !isTestingDebian &&
            !isInstallingDebian

    val canInstallDebian: Boolean
        get() = isConnected &&
            (debianState == DebianEnvironmentState.PROOT_DISTRO_MISSING ||
                debianState == DebianEnvironmentState.DEBIAN_NOT_INSTALLED) &&
            !isTesting &&
            !isCheckingDebian &&
            !isTestingDebian &&
            !isInstallingDebian

    val canTestDebian: Boolean
        get() = isConnected &&
            (debianState == DebianEnvironmentState.INSTALLED ||
                debianState == DebianEnvironmentState.STARTUP_VERIFIED) &&
            !isTesting &&
            !isCheckingDebian &&
            !isTestingDebian &&
            !isInstallingDebian &&
            !isLaunchingAgent

    val isRuntimeReady: Boolean
        get() = isConnected && debianState == DebianEnvironmentState.STARTUP_VERIFIED

    val canLaunchAgents: Boolean
        get() = isRuntimeReady &&
            !isTesting &&
            !isCheckingDebian &&
            !isTestingDebian &&
            !isInstallingDebian &&
            !isLaunchingAgent
}

enum class TermuxOperation {
    CONNECTION_TEST,
    DEBIAN_INSPECTION,
    DEBIAN_STARTUP_TEST,
    DEBIAN_INSTALLATION,
    AGENT_TERMINAL_SESSION
}

data class TermuxCommandResult(
    val requestId: Int,
    val stdout: String,
    val stderr: String,
    val exitCode: Int,
    val errorCode: Int,
    val errorMessage: String,
    val runId: String? = null
) {
    fun isConnectionTestSuccessful(): Boolean =
        errorCode == RESULT_OK && exitCode == 0 &&
            stdout.contains(CONNECTION_TEST_TOKEN)

    fun isDebianInspectionSuccessful(): Boolean =
        errorCode == RESULT_OK && exitCode == 0 &&
            (stdout.contains(PROOT_DISTRO_MISSING_TOKEN) ||
                stdout.contains(PROOT_DISTRO_AVAILABLE_TOKEN))

    fun isDebianStartupSuccessful(): Boolean =
        errorCode == RESULT_OK && exitCode == 0 &&
            stdout.contains(DEBIAN_STARTUP_TOKEN)

    fun isDebianInstallationSuccessful(): Boolean =
        errorCode == RESULT_OK && exitCode == 0 &&
            stdout.contains(DEBIAN_INSTALL_TOKEN)

    fun isDebianInstallationInProgress(): Boolean =
        stdout.contains(DEBIAN_INSTALL_IN_PROGRESS_TOKEN)

    fun isProotDistroInstalled(): Boolean =
        stdout.contains(PROOT_DISTRO_AVAILABLE_TOKEN)

    fun isDebianInstalled(): Boolean =
        stdout.contains(DEBIAN_INSTALLED_TOKEN)

    companion object {
        const val RESULT_OK = -1
        const val CONNECTION_TEST_TOKEN = "OPENBOT_TERMUX_BRIDGE_OK"
        const val PROOT_DISTRO_MISSING_TOKEN = "OPENBOT_PROOT_DISTRO_MISSING"
        const val PROOT_DISTRO_AVAILABLE_TOKEN = "OPENBOT_PROOT_DISTRO_AVAILABLE"
        const val DEBIAN_INSTALLED_TOKEN = "OPENBOT_DEBIAN_INSTALLED"
        const val DEBIAN_MISSING_TOKEN = "OPENBOT_DEBIAN_NOT_INSTALLED"
        const val DEBIAN_STARTUP_TOKEN = "OPENBOT_DEBIAN_START_OK"
        const val DEBIAN_INSTALL_TOKEN = "OPENBOT_DEBIAN_INSTALL_OK"
        const val DEBIAN_INSTALL_IN_PROGRESS_TOKEN = "OPENBOT_DEBIAN_INSTALL_IN_PROGRESS"
    }
}

object TermuxRuntimeResultBus {
    private val mutableResults = MutableSharedFlow<TermuxCommandResult>(
        replay = 1,
        extraBufferCapacity = 1
    )
    val results = mutableResults.asSharedFlow()

    fun publish(result: TermuxCommandResult) {
        mutableResults.tryEmit(result)
    }
}

class TermuxRuntimeGateway(context: Context) {
    private val appContext = context.applicationContext
    private val setupPreferences = TermuxRuntimePreferences(appContext)
    private var currentTermuxUpdateTime = 0L
    private val mutableState = MutableStateFlow(TermuxRuntimeStatus())
    private val mainHandler = Handler(Looper.getMainLooper())
    private var activeRequestId: Int? = null
    private var activeOperation: TermuxOperation? = null
    private var commandTimeout: Runnable? = null

    val state: StateFlow<TermuxRuntimeStatus> = mutableState.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        val packageInfo = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                appContext.packageManager.getPackageInfo(
                    TERMUX_PACKAGE_NAME,
                    PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                @Suppress("DEPRECATION")
                appContext.packageManager.getPackageInfo(TERMUX_PACKAGE_NAME, 0)
            }
        }.getOrNull()

        val installed = packageInfo != null
        val updateTime = packageInfo?.lastUpdateTime ?: 0L
        currentTermuxUpdateTime = updateTime

        val hasPermission = appContext.checkSelfPermission(RUN_COMMAND_PERMISSION) ==
            PackageManager.PERMISSION_GRANTED
        val snapshot = setupPreferences.snapshot()
        val restoredDebianState = RuntimeSetupPolicy.restoredDebianState(snapshot, updateTime)

        mutableState.update { current ->
            val transientDebianState = when {
                current.isCheckingDebian -> DebianEnvironmentState.CHECKING
                current.isInstallingDebian -> DebianEnvironmentState.INSTALLING
                current.isTestingDebian -> DebianEnvironmentState.STARTING
                else -> null
            }
            current.copy(
                isInstalled = installed,
                hasRunCommandPermission = hasPermission,
                isConnected = installed &&
                    hasPermission &&
                    !current.isTesting &&
                    RuntimeSetupPolicy.isConnectionVerified(snapshot, updateTime),
                isTesting = current.isTesting && installed && hasPermission,
                isCheckingDebian = current.isCheckingDebian && installed && hasPermission,
                isTestingDebian = current.isTestingDebian && installed && hasPermission,
                isInstallingDebian = current.isInstallingDebian && installed && hasPermission,
                isLaunchingAgent = current.isLaunchingAgent && installed && hasPermission,
                isTermuxSetupDeferred = snapshot.termuxSetupDeferred,
                isDebianSetupDeferred = snapshot.debianSetupDeferred,
                lastConnectionAttemptAtMillis = snapshot.connectionAttemptedAtMillis,
                lastConnectionVerifiedAtMillis = snapshot.connectionVerifiedAtMillis,
                lastDebianCheckAtMillis = snapshot.debianCheckedAtMillis,
                debianState = if (!installed) {
                    DebianEnvironmentState.NOT_CHECKED
                } else {
                    transientDebianState ?: restoredDebianState ?: DebianEnvironmentState.NOT_CHECKED
                }
            )
        }
    }

    fun onAppResumed() {
        refresh()
        val current = mutableState.value
        if (!current.isInstalled || !current.hasRunCommandPermission || activeRequestId != null) {
            return
        }

        val snapshot = setupPreferences.snapshot()
        if (RuntimeSetupPolicy.shouldAutoVerifyConnection(
                snapshot,
                termuxInstalled = current.isInstalled,
                hasRunCommandPermission = current.hasRunCommandPermission,
                termuxUpdateTime = currentTermuxUpdateTime
            )
        ) {
            runConnectionTest()
            return
        }

        if (current.isConnected && RuntimeSetupPolicy.shouldAutoInspectDebian(
                snapshot,
                connectionVerified = true,
                termuxUpdateTime = currentTermuxUpdateTime
            )
        ) {
            inspectDebianEnvironment()
        }
    }

    fun deferTermuxSetup() {
        setupPreferences.deferTermuxSetup(true)
        mutableState.update { it.copy(isTermuxSetupDeferred = true) }
    }

    fun resumeTermuxSetup() {
        setupPreferences.deferTermuxSetup(false)
        mutableState.update { it.copy(isTermuxSetupDeferred = false) }
    }

    fun deferDebianSetup() {
        setupPreferences.deferDebianSetup(true)
        mutableState.update { it.copy(isDebianSetupDeferred = true) }
    }

    fun resumeDebianSetup() {
        setupPreferences.deferDebianSetup(false)
        mutableState.update { it.copy(isDebianSetupDeferred = false) }
    }
    fun openTermuxInstallPage(): Boolean {
        resumeTermuxSetup()
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(TERMUX_INSTALL_URL))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return runCatching {
            appContext.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun openTermux(): Boolean {
        resumeTermuxSetup()
        val launchIntent = appContext.packageManager.getLaunchIntentForPackage(TERMUX_PACKAGE_NAME)
            ?: return false

        return runCatching {
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            appContext.startActivity(launchIntent)
            true
        }.getOrDefault(false)
    }

    fun openAppPermissionSettings(): Boolean {
        resumeTermuxSetup()
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", appContext.packageName, null)
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return runCatching {
            appContext.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun runConnectionTest() {
        refresh()
        val current = mutableState.value

        if (!current.isInstalled) {
            mutableState.update {
                it.copy(notice = TermuxRuntimeNotice.TERMUX_NOT_INSTALLED, detail = null)
            }
            return
        }

        if (!current.hasRunCommandPermission) {
            mutableState.update {
                it.copy(notice = TermuxRuntimeNotice.PERMISSION_REQUIRED, detail = null)
            }
            return
        }

        if (activeRequestId != null) return

        setupPreferences.markConnectionAttempted(currentTermuxUpdateTime)
        mutableState.update {
            it.copy(
                isTesting = true,
                isConnected = false,
                lastConnectionAttemptAtMillis = System.currentTimeMillis(),
                notice = TermuxRuntimeNotice.WAITING_FOR_TERMUX,
                detail = null,
                output = null
            )
        }

        dispatchCommand(TermuxOperation.CONNECTION_TEST)
    }

    fun inspectDebianEnvironment() {
        refresh()
        val current = mutableState.value

        if (!current.isConnected) {
            mutableState.update {
                it.copy(notice = TermuxRuntimeNotice.CONNECTION_FAILED, detail = null)
            }
            return
        }

        if (activeRequestId != null) return

        mutableState.update {
            it.copy(
                isCheckingDebian = true,
                isTestingDebian = false,
                debianState = DebianEnvironmentState.CHECKING,
                notice = TermuxRuntimeNotice.DEBIAN_CHECK_WAITING,
                detail = null,
                output = null
            )
        }

        dispatchCommand(TermuxOperation.DEBIAN_INSPECTION)
    }

    fun installDebianEnvironment() {
        refresh()
        val current = mutableState.value

        if (!current.isConnected) {
            mutableState.update {
                it.copy(notice = TermuxRuntimeNotice.CONNECTION_FAILED, detail = null)
            }
            return
        }

        if (!current.canInstallDebian || activeRequestId != null) return

        setupPreferences.saveDebianState(currentTermuxUpdateTime, DebianEnvironmentState.INSTALLING.name)
        mutableState.update {
            it.copy(
                isInstallingDebian = true,
                debianState = DebianEnvironmentState.INSTALLING,
                notice = TermuxRuntimeNotice.DEBIAN_INSTALL_WAITING,
                detail = null,
                output = null
            )
        }

        dispatchCommand(TermuxOperation.DEBIAN_INSTALLATION)
    }

    fun testDebianStartup() {
        refresh()
        val current = mutableState.value

        if (!current.isConnected) {
            mutableState.update {
                it.copy(notice = TermuxRuntimeNotice.CONNECTION_FAILED, detail = null)
            }
            return
        }

        if (current.debianState != DebianEnvironmentState.INSTALLED &&
            current.debianState != DebianEnvironmentState.STARTUP_VERIFIED
        ) {
            mutableState.update {
                it.copy(notice = TermuxRuntimeNotice.DEBIAN_CHECK_FAILED, detail = null)
            }
            return
        }

        if (activeRequestId != null) return

        mutableState.update {
            it.copy(
                isTestingDebian = true,
                debianState = DebianEnvironmentState.STARTING,
                notice = TermuxRuntimeNotice.DEBIAN_STARTUP_WAITING,
                detail = null,
                output = null
            )
        }

        dispatchCommand(TermuxOperation.DEBIAN_STARTUP_TEST)
    }

    fun launchAgentSession(profile: AgentProfile, runId: String): Boolean {
        refresh()
        val current = mutableState.value
        if (!current.canLaunchAgents || activeRequestId != null) return false
        if (!runId.matches(Regex("^[A-Za-z0-9-]{1,64}$"))) return false

        val launchSpec = runCatching { CliLaunchPolicy.create(profile) }.getOrNull() ?: return false
        val requestId = nextRequestCode.incrementAndGet()
        mutableState.update {
            it.copy(isLaunchingAgent = true, notice = TermuxRuntimeNotice.AGENT_SESSION_WAITING, detail = null)
        }

        try {
            val resultIntent = Intent(appContext, TermuxCommandResultReceiver::class.java).apply {
                action = RESULT_RECEIVER_ACTION
                putExtra(EXTRA_RESULT_REQUEST_ID, requestId)
                putExtra(EXTRA_RESULT_RUN_ID, runId)
            }
            val pendingFlags = PendingIntent.FLAG_ONE_SHOT or
                (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
            val resultPendingIntent = PendingIntent.getBroadcast(appContext, requestId, resultIntent, pendingFlags)

            val commandIntent = Intent(ACTION_RUN_COMMAND).apply {
                setClassName(TERMUX_PACKAGE_NAME, TERMUX_RUN_COMMAND_SERVICE)
                putExtra(EXTRA_COMMAND_PATH, "\$PREFIX/bin/proot-distro")
                putExtra(EXTRA_ARGUMENTS, CliLaunchPolicy.toProotDistroArguments(launchSpec))
                putExtra(EXTRA_WORKDIR, "~/")
                putExtra(EXTRA_RUNNER, RUNNER_TERMINAL_SESSION)
                putExtra(EXTRA_BACKGROUND, false)
                putExtra(EXTRA_SESSION_ACTION, SESSION_ACTION_NEW_AND_OPEN)
                putExtra(EXTRA_COMMAND_LABEL, "OpenBot CLI session")
                putExtra(EXTRA_COMMAND_DESCRIPTION, "Opens the selected Debian CLI in Termux and waits for interactive user input.")
                putExtra(EXTRA_PENDING_INTENT, resultPendingIntent)
            }

            // Interactive Termux sessions may remain open for hours. Do not hold
            // the global runtime command lock until their completion callback.
            appContext.startService(commandIntent)
            mutableState.update {
                it.copy(isLaunchingAgent = false, notice = TermuxRuntimeNotice.AGENT_SESSION_OPENED, detail = null)
            }
            return true
        } catch (error: Exception) {
            finishWithStartError(TermuxRuntimeNotice.AGENT_SESSION_START_FAILED, error.message)
            return false
        }
    }


    private fun dispatchCommand(operation: TermuxOperation) {
        val requestId = nextRequestCode.incrementAndGet()
        activeRequestId = requestId
        activeOperation = operation
        scheduleCommandTimeout(operation)

        try {
            val resultIntent = Intent(appContext, TermuxCommandResultReceiver::class.java).apply {
                action = RESULT_RECEIVER_ACTION
                putExtra(EXTRA_RESULT_REQUEST_ID, requestId)
            }

            val pendingFlags = PendingIntent.FLAG_ONE_SHOT or
                (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)

            val resultPendingIntent = PendingIntent.getBroadcast(
                appContext,
                requestId,
                resultIntent,
                pendingFlags
            )

            val commandText = when (operation) {
                TermuxOperation.CONNECTION_TEST ->
                    "printf '%s\\n' OPENBOT_TERMUX_BRIDGE_OK"

                TermuxOperation.DEBIAN_INSPECTION ->
                    "install_process_running=false; " +
                        "for cmdline in /proc/[0-9]*/cmdline; do " +
                        "if tr '\\000' ' ' < \"\$cmdline\" 2>/dev/null | "+
                        "grep -Eq '(^|/)(pkg|proot-distro) (update -y|install -y proot-distro|install debian)'; then " +
                        "install_process_running=true; break; fi; done; " +
                        "if [ \"\$install_process_running\" = true ]; then "+
                        "printf '%s\\n' OPENBOT_DEBIAN_INSTALL_IN_PROGRESS; fi; " +
                        "if ! command -v proot-distro >/dev/null 2>&1; then " +
                        "printf '%s\\n' OPENBOT_PROOT_DISTRO_MISSING; " +
                        "else " +
                        "printf '%s\\n' OPENBOT_PROOT_DISTRO_AVAILABLE; " +
                        "if proot-distro list -q | grep -Fxq debian; then " +
                        "printf '%s\\n' OPENBOT_DEBIAN_INSTALLED; " +
                        "else printf '%s\\n' OPENBOT_DEBIAN_NOT_INSTALLED; fi; " +
                        "proot-distro list -q; fi"

                TermuxOperation.DEBIAN_STARTUP_TEST ->
                    "proot-distro login debian -- /bin/sh -c " +
                        "'printf \"%s\\n\" OPENBOT_DEBIAN_START_OK; " +
                        ". /etc/os-release 2>/dev/null || true; " +
                        "printf \"OS=%s\\n\" \"\${PRETTY_NAME:-Debian}\"; " +
                        "printf \"ARCH=%s\\n\" \"$(uname -m)\"'"

                TermuxOperation.AGENT_TERMINAL_SESSION ->
                    error("Interactive sessions must use launchAgentSession().")

                TermuxOperation.DEBIAN_INSTALLATION ->
                    "pkg update -y && " +
                        "pkg install -y proot-distro && " +
                        "proot-distro install debian && " +
                        "proot-distro login debian -- /bin/sh -c " +
                        "'printf \"%s\\n\" OPENBOT_DEBIAN_INSTALL_OK; " +
                        ". /etc/os-release 2>/dev/null || true; " +
                        "printf \"OS=%s\\n\" \"\${PRETTY_NAME:-Debian}\"; " +
                        "printf \"ARCH=%s\\n\" \"$(uname -m)\"'"
            }
            val commandIntent = Intent(ACTION_RUN_COMMAND).apply {
                setClassName(TERMUX_PACKAGE_NAME, TERMUX_RUN_COMMAND_SERVICE)
                putExtra(EXTRA_COMMAND_PATH, "\$PREFIX/bin/sh")
                putExtra(EXTRA_ARGUMENTS, arrayOf("-c", commandText))
                putExtra(EXTRA_WORKDIR, "~/")
                putExtra(EXTRA_RUNNER, RUNNER_APP_SHELL)
                putExtra(EXTRA_BACKGROUND, true)
                putExtra(
                    EXTRA_COMMAND_LABEL,
                    when (operation) {
                        TermuxOperation.CONNECTION_TEST -> "OpenBot connection test"
                        TermuxOperation.DEBIAN_INSPECTION -> "OpenBot Debian status check"
                        TermuxOperation.DEBIAN_STARTUP_TEST -> "OpenBot Debian startup test"
                        TermuxOperation.DEBIAN_INSTALLATION -> "OpenBot Debian environment installation"
                        TermuxOperation.AGENT_TERMINAL_SESSION -> "OpenBot interactive CLI session"
                    }
                )
                putExtra(
                    EXTRA_COMMAND_DESCRIPTION,
                    when (operation) {
                        TermuxOperation.CONNECTION_TEST ->
                            "Runs a fixed, read-only command to verify the Termux bridge."
                        TermuxOperation.DEBIAN_INSPECTION ->
                            "Checks whether proot-distro and the Debian container are installed. Does not install or modify packages."
                        TermuxOperation.DEBIAN_STARTUP_TEST ->
                            "Starts the existing Debian container and reads OS and architecture information. Does not install or modify packages."
                        TermuxOperation.DEBIAN_INSTALLATION ->
                            "After user confirmation, updates Termux package indexes, installs proot-distro, downloads Debian and verifies its shell. Uses network data and may take several minutes."
                        TermuxOperation.AGENT_TERMINAL_SESSION ->
                            "Interactive commands are launched through launchAgentSession() in a separate Termux terminal session."
                    }
                )
                putExtra(EXTRA_PENDING_INTENT, resultPendingIntent)
            }

            appContext.startService(commandIntent)
        } catch (_: SecurityException) {
            finishWithStartError(TermuxRuntimeNotice.CONNECTION_DENIED)
        } catch (error: Exception) {
            finishWithStartError(TermuxRuntimeNotice.CONNECTION_START_FAILED, error.message)
        }
    }

    fun acceptCommandResult(result: TermuxCommandResult) {
        if (result.runId != null) {
            val successful = result.errorCode == TermuxCommandResult.RESULT_OK && result.exitCode == 0
            mutableState.update {
                it.copy(
                    isLaunchingAgent = false,
                    notice = if (successful) TermuxRuntimeNotice.AGENT_SESSION_FINISHED else TermuxRuntimeNotice.AGENT_SESSION_FAILED,
                    detail = result.errorMessage.takeIf(String::isNotBlank)
                        ?: result.exitCode.takeIf { code -> code != 0 }?.let { code -> "Exit code: $code" }
                )
            }
            return
        }

        if (result.requestId != activeRequestId) return

        val operation = activeOperation ?: return
        clearActiveCommand()

        when (operation) {
            TermuxOperation.CONNECTION_TEST -> {
                val successful = result.isConnectionTestSuccessful()
                setupPreferences.markConnectionResult(currentTermuxUpdateTime, successful)
                val message = when {
                    successful -> TermuxRuntimeNotice.CONNECTION_SUCCESS
                    result.errorCode != TermuxCommandResult.RESULT_OK ->
                        TermuxRuntimeNotice.CONNECTION_DENIED
                    else -> TermuxRuntimeNotice.CONNECTION_FAILED
                }

                mutableState.update {
                    it.copy(
                        isTesting = false,
                        isConnected = successful,
                        lastConnectionVerifiedAtMillis = if (successful) {
                            setupPreferences.snapshot().connectionVerifiedAtMillis
                        } else {
                            0L
                        },
                        notice = message,
                        detail = result.errorMessage.takeIf { text -> text.isNotBlank() },
                        output = if (successful) null else formatOutput(result)
                    )
                }
                if (successful) mainHandler.post { onAppResumed() }
            }

            TermuxOperation.DEBIAN_INSPECTION -> {
                if (!result.isDebianInspectionSuccessful()) {
                    setupPreferences.saveDebianState(currentTermuxUpdateTime, DebianEnvironmentState.ERROR.name)
                    mutableState.update {
                        it.copy(
                            isCheckingDebian = false,
                            debianState = DebianEnvironmentState.ERROR,
                            lastDebianCheckAtMillis = setupPreferences.snapshot().debianCheckedAtMillis,
                            notice = TermuxRuntimeNotice.DEBIAN_CHECK_FAILED,
                            detail = result.errorMessage.takeIf { text -> text.isNotBlank() },
                            output = formatOutput(result)
                        )
                    }
                    return
                }

                val nextState = when {
                    result.isDebianInstallationInProgress() -> DebianEnvironmentState.INSTALLING
                    !result.isProotDistroInstalled() -> DebianEnvironmentState.PROOT_DISTRO_MISSING
                    result.isDebianInstalled() -> DebianEnvironmentState.INSTALLED
                    else -> DebianEnvironmentState.DEBIAN_NOT_INSTALLED
                }
                setupPreferences.saveDebianState(currentTermuxUpdateTime, nextState.name)
                if (nextState == DebianEnvironmentState.INSTALLED) resumeDebianSetup()
                val notice = when (nextState) {
                    DebianEnvironmentState.INSTALLING ->
                        TermuxRuntimeNotice.DEBIAN_INSTALL_WAITING
                    DebianEnvironmentState.PROOT_DISTRO_MISSING ->
                        TermuxRuntimeNotice.PROOT_DISTRO_MISSING
                    DebianEnvironmentState.INSTALLED ->
                        TermuxRuntimeNotice.DEBIAN_INSTALLED
                    else -> TermuxRuntimeNotice.DEBIAN_NOT_INSTALLED
                }

                mutableState.update {
                    it.copy(
                        isCheckingDebian = false,
                        debianState = nextState,
                        lastDebianCheckAtMillis = setupPreferences.snapshot().debianCheckedAtMillis,
                        isDebianSetupDeferred = setupPreferences.snapshot().debianSetupDeferred,
                        notice = notice,
                        detail = result.errorMessage.takeIf { text -> text.isNotBlank() },
                        output = cleanInspectionOutput(result.stdout)
                    )
                }
                if (nextState == DebianEnvironmentState.INSTALLED) {
                    mainHandler.post { testDebianStartup() }
                }
            }

            TermuxOperation.DEBIAN_STARTUP_TEST -> {
                val successful = result.isDebianStartupSuccessful()
                val verifiedState = if (successful) {
                    DebianEnvironmentState.STARTUP_VERIFIED
                } else {
                    DebianEnvironmentState.ERROR
                }
                setupPreferences.saveDebianState(currentTermuxUpdateTime, verifiedState.name)
                mutableState.update {
                    it.copy(
                        isTestingDebian = false,
                        debianState = verifiedState,
                        lastDebianCheckAtMillis = setupPreferences.snapshot().debianCheckedAtMillis,
                        notice = if (successful) {
                            TermuxRuntimeNotice.DEBIAN_STARTUP_SUCCESS
                        } else {
                            TermuxRuntimeNotice.DEBIAN_STARTUP_FAILED
                        },
                        detail = result.errorMessage.takeIf { text -> text.isNotBlank() },
                        output = if (successful) cleanStartupOutput(result.stdout) else formatOutput(result)
                    )
                }
            }

            TermuxOperation.DEBIAN_INSTALLATION -> {
                val successful = result.isDebianInstallationSuccessful()
                val installState = if (successful) {
                    DebianEnvironmentState.STARTUP_VERIFIED
                } else {
                    DebianEnvironmentState.ERROR
                }
                setupPreferences.saveDebianState(currentTermuxUpdateTime, installState.name)
                mutableState.update {
                    it.copy(
                        isInstallingDebian = false,
                        debianState = installState,
                        lastDebianCheckAtMillis = setupPreferences.snapshot().debianCheckedAtMillis,
                        isDebianSetupDeferred = setupPreferences.snapshot().debianSetupDeferred,
                        notice = if (successful) {
                            TermuxRuntimeNotice.DEBIAN_INSTALL_SUCCESS
                        } else {
                            TermuxRuntimeNotice.DEBIAN_INSTALL_FAILED
                        },
                        detail = result.errorMessage.takeIf { text -> text.isNotBlank() },
                        output = if (successful) cleanInstallOutput(result.stdout) else formatOutput(result)
                    )
                }
            }

            TermuxOperation.AGENT_TERMINAL_SESSION -> {
                val successful = result.errorCode == TermuxCommandResult.RESULT_OK &&
                    result.exitCode == 0
                mutableState.update {
                    it.copy(
                        isLaunchingAgent = false,
                        notice = if (successful) {
                            TermuxRuntimeNotice.AGENT_SESSION_FINISHED
                        } else {
                            TermuxRuntimeNotice.AGENT_SESSION_FAILED
                        },
                        detail = result.errorMessage.takeIf(String::isNotBlank)
                            ?: result.exitCode.takeIf { code -> code != 0 }?.let { code -> "Exit code: $code" }
                    )
                }
            }
        }
    }

    private fun formatOutput(result: TermuxCommandResult): String? {
        return buildString {
            if (result.stdout.isNotBlank()) append(result.stdout)
            if (result.stderr.isNotBlank()) append("\n").append(result.stderr)
            if (result.errorMessage.isNotBlank()) append("\n").append(result.errorMessage)
        }.take(MAX_OUTPUT_LENGTH).ifBlank { null }
    }

    private fun cleanInspectionOutput(stdout: String): String? =
        cleanOutput(stdout, INSPECTION_MARKERS)

    private fun cleanStartupOutput(stdout: String): String? =
        cleanOutput(stdout, STARTUP_MARKERS)

    private fun cleanInstallOutput(stdout: String): String? =
        cleanOutput(stdout, INSTALL_MARKERS)

    private fun cleanOutput(stdout: String, markers: List<String>): String? {
        return stdout.lineSequence()
            .map(String::trim)
            .filter { line ->
                line.isNotBlank() &&
                    line !in markers &&
                    !line.startsWith("[Process completed")
            }
            .joinToString("\n")
            .take(MAX_OUTPUT_LENGTH)
            .ifBlank { null }
    }

    private fun finishWithStartError(notice: TermuxRuntimeNotice, detail: String? = null) {
        val installationWasRunning = mutableState.value.isInstallingDebian
        clearActiveCommand()
        mutableState.update { current ->
            current.copy(
                isTesting = false,
                isCheckingDebian = false,
                isTestingDebian = false,
                isInstallingDebian = false,
                isLaunchingAgent = false,
                debianState = if (installationWasRunning) {
                    DebianEnvironmentState.ERROR
                } else {
                    current.debianState
                },
                notice = if (installationWasRunning) {
                    TermuxRuntimeNotice.DEBIAN_INSTALL_FAILED
                } else {
                    notice
                },
                detail = detail
            )
        }
    }

    private fun scheduleCommandTimeout(operation: TermuxOperation) {
        clearTimeout()
        if (operation == TermuxOperation.AGENT_TERMINAL_SESSION) return
        val timeoutMessage = when (operation) {
            TermuxOperation.AGENT_TERMINAL_SESSION -> TermuxRuntimeNotice.AGENT_SESSION_FAILED
            TermuxOperation.CONNECTION_TEST -> TermuxRuntimeNotice.CONNECTION_TIMEOUT
            TermuxOperation.DEBIAN_INSPECTION -> TermuxRuntimeNotice.DEBIAN_CHECK_FAILED
            TermuxOperation.DEBIAN_STARTUP_TEST -> TermuxRuntimeNotice.DEBIAN_STARTUP_FAILED
            TermuxOperation.DEBIAN_INSTALLATION -> TermuxRuntimeNotice.DEBIAN_INSTALL_FAILED
        }
        val timeoutMillis = if (operation == TermuxOperation.DEBIAN_INSTALLATION) {
            DEBIAN_INSTALL_TIMEOUT_MILLIS
        } else {
            COMMAND_TIMEOUT_MILLIS
        }
        commandTimeout = Runnable {
            if (activeOperation == operation) {
                activeRequestId = null
                activeOperation = null
                mutableState.update {
                    it.copy(
                        isTesting = false,
                        isCheckingDebian = false,
                        isTestingDebian = false,
                        isInstallingDebian = false,
                        isConnected = if (operation == TermuxOperation.CONNECTION_TEST) false else it.isConnected,
                        debianState = when (operation) {
                            TermuxOperation.DEBIAN_INSPECTION,
                            TermuxOperation.DEBIAN_INSTALLATION -> DebianEnvironmentState.ERROR
                            TermuxOperation.DEBIAN_STARTUP_TEST -> DebianEnvironmentState.INSTALLED
                            TermuxOperation.AGENT_TERMINAL_SESSION -> it.debianState
                            TermuxOperation.CONNECTION_TEST -> it.debianState
                        },
                        notice = timeoutMessage,
                        detail = null
                    )
                }
            }
            commandTimeout = null
        }.also { mainHandler.postDelayed(it, timeoutMillis) }
    }

    private fun clearActiveCommand() {
        clearTimeout()
        activeRequestId = null
        activeOperation = null
    }

    private fun clearTimeout() {
        commandTimeout?.let(mainHandler::removeCallbacks)
        commandTimeout = null
    }

    companion object {
        const val TERMUX_PACKAGE_NAME = "com.termux"
        const val RUN_COMMAND_PERMISSION = "com.termux.permission.RUN_COMMAND"
        const val TERMUX_INSTALL_URL = "https://github.com/termux/termux-app/releases/latest"
        const val ACTION_RUN_COMMAND = "com.termux.RUN_COMMAND"
        const val TERMUX_RUN_COMMAND_SERVICE = "com.termux.app.RunCommandService"
        const val RESULT_RECEIVER_ACTION = "run.openbot.mobile.TERMUX_COMMAND_RESULT"
        const val EXTRA_RESULT_REQUEST_ID = "run.openbot.mobile.EXTRA_TERMUX_REQUEST_ID"
        const val EXTRA_RESULT_RUN_ID = "run.openbot.mobile.EXTRA_TERMUX_RUN_ID"

        private const val EXTRA_COMMAND_PATH = "com.termux.RUN_COMMAND_PATH"
        private const val EXTRA_ARGUMENTS = "com.termux.RUN_COMMAND_ARGUMENTS"
        private const val EXTRA_WORKDIR = "com.termux.RUN_COMMAND_WORKDIR"
        private const val EXTRA_RUNNER = "com.termux.RUN_COMMAND_RUNNER"
        private const val EXTRA_BACKGROUND = "com.termux.RUN_COMMAND_BACKGROUND"
        private const val EXTRA_COMMAND_LABEL = "com.termux.RUN_COMMAND_COMMAND_LABEL"
        private const val EXTRA_COMMAND_DESCRIPTION = "com.termux.RUN_COMMAND_COMMAND_DESCRIPTION"
        private const val EXTRA_PENDING_INTENT = "com.termux.RUN_COMMAND_PENDING_INTENT"
        private const val EXTRA_SESSION_ACTION = "com.termux.RUN_COMMAND_SESSION_ACTION"
        private const val RUNNER_APP_SHELL = "app-shell"
        private const val RUNNER_TERMINAL_SESSION = "terminal-session"
        private const val SESSION_ACTION_NEW_AND_OPEN = "0"
        private const val MAX_OUTPUT_LENGTH = 8_000
        private const val COMMAND_TIMEOUT_MILLIS = 30_000L
        private const val DEBIAN_INSTALL_TIMEOUT_MILLIS = 30 * 60 * 1_000L
        private val INSPECTION_MARKERS = listOf(
            TermuxCommandResult.PROOT_DISTRO_MISSING_TOKEN,
            TermuxCommandResult.PROOT_DISTRO_AVAILABLE_TOKEN,
            TermuxCommandResult.DEBIAN_INSTALLED_TOKEN,
            TermuxCommandResult.DEBIAN_MISSING_TOKEN,
            TermuxCommandResult.DEBIAN_INSTALL_IN_PROGRESS_TOKEN
        )
        private val STARTUP_MARKERS = listOf(TermuxCommandResult.DEBIAN_STARTUP_TOKEN)
        private val INSTALL_MARKERS = listOf(
            TermuxCommandResult.DEBIAN_INSTALL_TOKEN,
            TermuxCommandResult.DEBIAN_INSTALL_IN_PROGRESS_TOKEN
        )
        private val nextRequestCode = AtomicInteger((System.currentTimeMillis() and 0x7fffffff).toInt())
    }
}
