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

data class TermuxRuntimeStatus(
    val isInstalled: Boolean = false,
    val hasRunCommandPermission: Boolean = false,
    val isTesting: Boolean = false,
    val isConnected: Boolean = false,
    val resultMessage: String? = null,
    val output: String? = null
) {
    val canTestConnection: Boolean
        get() = isInstalled && hasRunCommandPermission && !isTesting

    val summary: String
        get() = when {
            !isInstalled -> "Termux not installed"
            !hasRunCommandPermission -> "Permission required"
            isTesting -> "Testing connection"
            isConnected -> "Termux connected"
            else -> "Not connected"
        }
}

data class TermuxCommandResult(
    val stdout: String,
    val stderr: String,
    val exitCode: Int,
    val errorCode: Int,
    val errorMessage: String
) {
    fun isConnectionTestSuccessful(): Boolean {
        return errorCode == RESULT_OK &&
            exitCode == 0 &&
            stdout.trim() == CONNECTION_TEST_TOKEN
    }

    companion object {
        const val RESULT_OK = -1
        const val CONNECTION_TEST_TOKEN = "OPENBOT_TERMUX_BRIDGE_OK"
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
    private var connectionTimeout: Runnable? = null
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
                isTesting = current.isTesting && installed && hasPermission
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
                it.copy(resultMessage = "Install Termux before testing the local runtime.")
            }
            return
        }

        if (!current.hasRunCommandPermission) {
            mutableState.update {
                it.copy(resultMessage = "Grant OpenBot the 'Run commands in Termux environment' permission in Android app settings.")
            }
            return
        }

        if (current.isTesting) return

        mutableState.update {
            it.copy(isTesting = true, isConnected = false, resultMessage = "Waiting for Termux...", output = null)
        }
        scheduleConnectionTimeout()

        val requestCode = nextRequestCode.incrementAndGet()
        val resultIntent = Intent(appContext, TermuxCommandResultReceiver::class.java).apply {
            action = RESULT_RECEIVER_ACTION
        }
        val pendingFlags = PendingIntent.FLAG_ONE_SHOT or
            (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
        val resultPendingIntent = PendingIntent.getBroadcast(
            appContext,
            requestCode,
            resultIntent,
            pendingFlags
        )

        val commandIntent = Intent(ACTION_RUN_COMMAND).apply {
            setClassName(TERMUX_PACKAGE_NAME, TERMUX_RUN_COMMAND_SERVICE)
            putExtra(EXTRA_COMMAND_PATH, "\$PREFIX/bin/sh")
            putExtra(EXTRA_ARGUMENTS, arrayOf("-c", "printf %s OPENBOT_TERMUX_BRIDGE_OK"))
            putExtra(EXTRA_WORKDIR, "~/")
            putExtra(EXTRA_RUNNER, RUNNER_APP_SHELL)
            putExtra(EXTRA_COMMAND_LABEL, "OpenBot connection test")
            putExtra(EXTRA_COMMAND_DESCRIPTION, "Runs a fixed, read-only shell check to verify the Termux bridge.")
            putExtra(EXTRA_PENDING_INTENT, resultPendingIntent)
        }

        try {
            appContext.startService(commandIntent)
        } catch (_: SecurityException) {
            clearConnectionTimeout()
            mutableState.update {
                it.copy(
                    isTesting = false,
                    resultMessage = "Termux denied the request. Check the RUN_COMMAND permission and allow-external-apps setting."
                )
            }
        } catch (error: Exception) {
            clearConnectionTimeout()
            mutableState.update {
                it.copy(isTesting = false, resultMessage = error.message ?: "Could not start the Termux command service.")
            }
        }
    }

    fun acceptCommandResult(result: TermuxCommandResult) {
        if (!mutableState.value.isTesting) return
        clearConnectionTimeout()

        val successful = result.isConnectionTestSuccessful()
        val output = buildString {
            if (result.stdout.isNotBlank()) append(result.stdout)
            if (result.stderr.isNotBlank()) append("\n").append(result.stderr)
            if (result.errorMessage.isNotBlank()) append("\n").append(result.errorMessage)
        }.take(MAX_OUTPUT_LENGTH).ifBlank { null }

        val message = when {
            successful -> "Connection test passed. OpenBot can execute commands through Termux."
            result.errorCode != TermuxCommandResult.RESULT_OK && result.errorMessage.isNotBlank() -> result.errorMessage
            result.exitCode != 0 -> "Termux command failed with exit code " + result.exitCode + "."
            else -> "Termux returned an unexpected response. Verify allow-external-apps and retry."
        }

        mutableState.update {
            it.copy(
                isTesting = false,
                isConnected = successful,
                resultMessage = message,
                output = output
            )
        }
    }

    private fun scheduleConnectionTimeout() {
        clearConnectionTimeout()
        connectionTimeout = Runnable {
            mutableState.update { current ->
                if (current.isTesting) {
                    current.copy(
                        isTesting = false,
                        isConnected = false,
                        resultMessage = "Termux did not return a result within 20 seconds. Check Termux version, permissions and battery restrictions."
                    )
                } else {
                    current
                }
            }
            connectionTimeout = null
        }.also { mainHandler.postDelayed(it, CONNECTION_TIMEOUT_MILLIS) }
    }

    private fun clearConnectionTimeout() {
        connectionTimeout?.let(mainHandler::removeCallbacks)
        connectionTimeout = null
    }

    companion object {
        const val TERMUX_PACKAGE_NAME = "com.termux"
        const val RUN_COMMAND_PERMISSION = "com.termux.permission.RUN_COMMAND"
        const val ACTION_RUN_COMMAND = "com.termux.RUN_COMMAND"
        const val TERMUX_RUN_COMMAND_SERVICE = "com.termux.app.RunCommandService"
        const val RESULT_RECEIVER_ACTION = "run.openbot.mobile.TERMUX_COMMAND_RESULT"

        private const val EXTRA_COMMAND_PATH = "com.termux.RUN_COMMAND_PATH"
        private const val EXTRA_ARGUMENTS = "com.termux.RUN_COMMAND_ARGUMENTS"
        private const val EXTRA_WORKDIR = "com.termux.RUN_COMMAND_WORKDIR"
        private const val EXTRA_RUNNER = "com.termux.RUN_COMMAND_RUNNER"
        private const val EXTRA_COMMAND_LABEL = "com.termux.RUN_COMMAND_COMMAND_LABEL"
        private const val EXTRA_COMMAND_DESCRIPTION = "com.termux.RUN_COMMAND_COMMAND_DESCRIPTION"
        private const val EXTRA_PENDING_INTENT = "com.termux.RUN_COMMAND_PENDING_INTENT"
        private const val RUNNER_APP_SHELL = "app-shell"
        private const val MAX_OUTPUT_LENGTH = 4_000
        private const val CONNECTION_TIMEOUT_MILLIS = 20_000L
        private val nextRequestCode = AtomicInteger((System.currentTimeMillis() and 0x7fffffff).toInt())
    }
}
