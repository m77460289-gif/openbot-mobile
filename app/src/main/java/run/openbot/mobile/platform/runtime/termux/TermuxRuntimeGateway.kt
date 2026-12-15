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
    APP_SETTINGS_OPEN_FAILED,
    DEBIAN_CHECK_WAITING,
    PROOT_DISTRO_MISSING,
    DEBIAN_NOT_INSTALLED,
    DEBIAN_INSTALLED,
    DEBIAN_CHECK_FAILED,
    DEBIAN_STARTUP_WAITING,
    DEBIAN_STARTUP_SUCCESS,
    DEBIAN_STARTUP_FAILED
}

enum class DebianEnvironmentState {
    NOT_CHECKED,
    CHECKING,
    PROOT_DISTRO_MISSING,
    DEBIAN_NOT_INSTALLED,
    INSTALLED,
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
    val notice: TermuxRuntimeNotice? = null,
    val detail: String? = null,
    val output: String? = null,
    val debianState: DebianEnvironmentState = DebianEnvironmentState.NOT_CHECKED
) {
    val canTestConnection: Boolean
        get() = isInstalled && hasRunCommandPermission && !isTesting

    val canInspectDebian: Boolean
        get() = isConnected && !isCheckingDebian && !isTesting && !isTestingDebian

    val canTestDebian: Boolean
        get() = isConnected &&
            (debianState == DebianEnvironmentState.INSTALLED ||
                debianState == DebianEnvironmentState.STARTUP_VERIFIED) &&
            !isTesting &&
            !isCheckingDebian &&
            !isTestingDebian
}

enum class TermuxOperation {
    CONNECTION_TEST,
    DEBIAN_INSPECTION,
    DEBIAN_STARTUP_TEST
}

data class TermuxCommandResult(
    val requestId: Int,
    val stdout: String,
    val stderr: String,
    val exitCode: Int,
    val errorCode: Int,
    val errorMessage: String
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
        val installed = runCatching {
            appContext.packageManager.getApplicationInfo(TERMUX_PACKAGE_NAME, 0)
            true
        }.getOrDefault(false)

        val hasPermission = appContext.checkSelfPermission(RUN_COMMAND_PERMISSION) ==
            PackageManager.PERMISSION_GRANTED

        mutableState.update { current ->
            current.copy(
                isInstalled = installed,
                hasRunCommandPermission = hasPermission,
                isConnected = current.isConnected && installed && hasPermission,
                isTesting = current.isTesting && installed && hasPermission,
                isCheckingDebian = current.isCheckingDebian && installed && hasPermission,
                isTestingDebian = current.isTestingDebian && installed && hasPermission
            )
        }
    }

    fun openTermux(): Boolean {
        val launchIntent = appContext.packageManager.getLaunchIntentForPackage(TERMUX_PACKAGE_NAME)
            ?: return false

        return runCatching {
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            appContext.startActivity(launchIntent)
            true
        }.getOrDefault(false)
    }

    fun openAppPermissionSettings(): Boolean {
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

        mutableState.update {
            it.copy(
                isTesting = true,
                isConnected = false,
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
        if (result.requestId != activeRequestId) return

        val operation = activeOperation ?: return
        clearActiveCommand()

        when (operation) {
            TermuxOperation.CONNECTION_TEST -> {
                val successful = result.isConnectionTestSuccessful()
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
                        notice = message,
                        detail = result.errorMessage.takeIf { text -> text.isNotBlank() },
                        output = if (successful) null else formatOutput(result)
                    )
                }
            }

            TermuxOperation.DEBIAN_INSPECTION -> {
                if (!result.isDebianInspectionSuccessful()) {
                    mutableState.update {
                        it.copy(
                            isCheckingDebian = false,
                            debianState = DebianEnvironmentState.ERROR,
                            notice = TermuxRuntimeNotice.DEBIAN_CHECK_FAILED,
                            detail = result.errorMessage.takeIf { text -> text.isNotBlank() },
                            output = formatOutput(result)
                        )
                    }
                    return
                }

                val state = when {
                    !result.isProotDistroInstalled() -> DebianEnvironmentState.PROOT_DISTRO_MISSING
                    result.isDebianInstalled() -> DebianEnvironmentState.INSTALLED
                    else -> DebianEnvironmentState.DEBIAN_NOT_INSTALLED
                }
                val notice = when (state) {
                    DebianEnvironmentState.PROOT_DISTRO_MISSING ->
                        TermuxRuntimeNotice.PROOT_DISTRO_MISSING
                    DebianEnvironmentState.INSTALLED ->
                        TermuxRuntimeNotice.DEBIAN_INSTALLED
                    else -> TermuxRuntimeNotice.DEBIAN_NOT_INSTALLED
                }

                mutableState.update {
                    it.copy(
                        isCheckingDebian = false,
                        debianState = state,
                        notice = notice,
                        detail = result.errorMessage.takeIf { text -> text.isNotBlank() },
                        output = cleanInspectionOutput(result.stdout)
                    )
                }
            }

            TermuxOperation.DEBIAN_STARTUP_TEST -> {
                val successful = result.isDebianStartupSuccessful()
                mutableState.update {
                    it.copy(
                        isTestingDebian = false,
                        debianState = if (successful) {
                            DebianEnvironmentState.STARTUP_VERIFIED
                        } else {
                            DebianEnvironmentState.INSTALLED
                        },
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
        clearActiveCommand()
        mutableState.update {
            it.copy(
                isTesting = false,
                isCheckingDebian = false,
                isTestingDebian = false,
                notice = notice,
                detail = detail
            )
        }
    }

    private fun scheduleCommandTimeout(operation: TermuxOperation) {
        clearTimeout()
        val timeoutMessage = when (operation) {
            TermuxOperation.CONNECTION_TEST -> TermuxRuntimeNotice.CONNECTION_TIMEOUT
            TermuxOperation.DEBIAN_INSPECTION -> TermuxRuntimeNotice.DEBIAN_CHECK_FAILED
            TermuxOperation.DEBIAN_STARTUP_TEST -> TermuxRuntimeNotice.DEBIAN_STARTUP_FAILED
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
                        isConnected = if (operation == TermuxOperation.CONNECTION_TEST) false else it.isConnected,
                        debianState = when (operation) {
                            TermuxOperation.DEBIAN_INSPECTION -> DebianEnvironmentState.ERROR
                            TermuxOperation.DEBIAN_STARTUP_TEST -> DebianEnvironmentState.INSTALLED
                            TermuxOperation.CONNECTION_TEST -> it.debianState
                        },
                        notice = timeoutMessage,
                        detail = null
                    )
                }
            }
            commandTimeout = null
        }.also { mainHandler.postDelayed(it, COMMAND_TIMEOUT_MILLIS) }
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
        const val ACTION_RUN_COMMAND = "com.termux.RUN_COMMAND"
        const val TERMUX_RUN_COMMAND_SERVICE = "com.termux.app.RunCommandService"
        const val RESULT_RECEIVER_ACTION = "run.openbot.mobile.TERMUX_COMMAND_RESULT"
        const val EXTRA_RESULT_REQUEST_ID = "run.openbot.mobile.EXTRA_TERMUX_REQUEST_ID"

        private const val EXTRA_COMMAND_PATH = "com.termux.RUN_COMMAND_PATH"
        private const val EXTRA_ARGUMENTS = "com.termux.RUN_COMMAND_ARGUMENTS"
        private const val EXTRA_WORKDIR = "com.termux.RUN_COMMAND_WORKDIR"
        private const val EXTRA_RUNNER = "com.termux.RUN_COMMAND_RUNNER"
        private const val EXTRA_BACKGROUND = "com.termux.RUN_COMMAND_BACKGROUND"
        private const val EXTRA_COMMAND_LABEL = "com.termux.RUN_COMMAND_COMMAND_LABEL"
        private const val EXTRA_COMMAND_DESCRIPTION = "com.termux.RUN_COMMAND_COMMAND_DESCRIPTION"
        private const val EXTRA_PENDING_INTENT = "com.termux.RUN_COMMAND_PENDING_INTENT"
        private const val RUNNER_APP_SHELL = "app-shell"
        private const val MAX_OUTPUT_LENGTH = 4_000
        private const val COMMAND_TIMEOUT_MILLIS = 30_000L
        private val INSPECTION_MARKERS = listOf(
            TermuxCommandResult.PROOT_DISTRO_MISSING_TOKEN,
            TermuxCommandResult.PROOT_DISTRO_AVAILABLE_TOKEN,
            TermuxCommandResult.DEBIAN_INSTALLED_TOKEN,
            TermuxCommandResult.DEBIAN_MISSING_TOKEN
        )
        private val STARTUP_MARKERS = listOf(TermuxCommandResult.DEBIAN_STARTUP_TOKEN)
        private val nextRequestCode = AtomicInteger((System.currentTimeMillis() and 0x7fffffff).toInt())
    }
}
