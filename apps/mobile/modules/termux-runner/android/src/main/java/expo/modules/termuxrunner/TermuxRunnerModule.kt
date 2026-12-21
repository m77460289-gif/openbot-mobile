package expo.modules.termuxrunner

import android.app.Activity
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.WindowManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

const val EXTRA_EXECUTION_ID = "executionId"

private const val TERMUX_PACKAGE = "com.termux"
private const val TERMUX_RUN_COMMAND_SERVICE = "com.termux.app.RunCommandService"
private const val ACTION_RUN_COMMAND = "com.termux.RUN_COMMAND"
private const val EXTRA_COMMAND_PATH = "com.termux.RUN_COMMAND_PATH"
private const val EXTRA_ARGUMENTS = "com.termux.RUN_COMMAND_ARGUMENTS"
private const val EXTRA_WORKDIR = "com.termux.RUN_COMMAND_WORKDIR"
private const val EXTRA_BACKGROUND = "com.termux.RUN_COMMAND_BACKGROUND"
private const val EXTRA_SESSION_ACTION = "com.termux.RUN_COMMAND_SESSION_ACTION"
private const val EXTRA_COMMAND_LABEL = "com.termux.RUN_COMMAND_COMMAND_LABEL"
private const val EXTRA_COMMAND_DESCRIPTION = "com.termux.RUN_COMMAND_COMMAND_DESCRIPTION"
private const val EXTRA_PENDING_INTENT = "com.termux.RUN_COMMAND_PENDING_INTENT"
private const val EXTRA_RESULT_BUNDLE = "result"
private const val RESULT_STDOUT = "stdout"
private const val RESULT_STDERR = "stderr"
private const val RESULT_EXIT_CODE = "exitCode"
private const val RESULT_ERR = "err"
private const val RESULT_ERRMSG = "errmsg"
private const val TERMUX_PERMISSION = "com.termux.permission.RUN_COMMAND"
private const val TERMUX_BIN = "/data/data/com.termux/files/usr/bin/bash"
private const val TERMUX_HOME = "/data/data/com.termux/files/home"
private const val DEFAULT_TIMEOUT_MS = 10 * 60 * 1000

class TermuxRunnerException(message: String) : CodedException(message = message)

data class PendingExecution(val promise: Promise, val timeout: Runnable)

/**
 * Shared between [TermuxRunnerModule] (creates requests, owns promises) and
 * [TermuxResultService] (receives the result intent from Termux).
 */
object TermuxRunnerState {
  val executionIds = AtomicInteger(1000)
  val mainHandler = Handler(Looper.getMainLooper())
  val pending = ConcurrentHashMap<Int, PendingExecution>()

  fun complete(executionId: Int, intent: Intent?) {
    val execution = pending.remove(executionId) ?: return
    mainHandler.removeCallbacks(execution.timeout)
    val bundle: Bundle? = intent?.getBundleExtra(EXTRA_RESULT_BUNDLE)
    if (bundle == null) {
      execution.promise.reject(
        "ERR_TERMUX_NO_RESULT",
        "Termux did not return a result bundle",
        null
      )
      return
    }
    val result = mapOf(
      "exitCode" to bundle.getInt(RESULT_EXIT_CODE, -1),
      "stdout" to (bundle.getString(RESULT_STDOUT) ?: ""),
      "stderr" to (bundle.getString(RESULT_STDERR) ?: ""),
      "err" to bundle.getInt(RESULT_ERR, Activity.RESULT_CANCELED),
      "errmsg" to (bundle.getString(RESULT_ERRMSG) ?: "")
    )
    execution.promise.resolve(result)
  }
}

class TermuxRunnerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw TermuxRunnerException("React context is not available")

  private fun isPackageInstalled(packageName: String): Boolean {
    return try {
      context.packageManager.getPackageInfo(packageName, 0)
      true
    } catch (_: PackageManager.NameNotFoundException) {
      false
    }
  }

  override fun definition() = ModuleDefinition {
    Name("TermuxRunner")

    Function("isTermuxInstalled") {
      isPackageInstalled(TERMUX_PACKAGE)
    }

    Function("hasTermuxPermission") {
      ContextCompat.checkSelfPermission(context, TERMUX_PERMISSION) == PackageManager.PERMISSION_GRANTED
    }

    Function("openTermux") {
      val launch = context.packageManager.getLaunchIntentForPackage(TERMUX_PACKAGE)
        ?: throw TermuxRunnerException("Termux is not installed")
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(launch)
    }

    Function("openAppSettings") {
      val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
        data = Uri.fromParts("package", context.packageName, null)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
    }

    Function("setSecureFlag") { enabled: Boolean ->
      val activity = appContext.currentActivity
      if (activity != null) {
        activity.runOnUiThread {
          if (enabled) {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
          } else {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
          }
        }
      }
    }

    AsyncFunction("runTermuxCommand") { script: String, timeoutMs: Int?, label: String?, description: String?, promise: Promise ->
      if (!isPackageInstalled(TERMUX_PACKAGE)) {
        promise.reject("ERR_TERMUX_NOT_INSTALLED", "Termux is not installed", null)
        return@AsyncFunction
      }
      if (ContextCompat.checkSelfPermission(context, TERMUX_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
        promise.reject("ERR_TERMUX_PERMISSION", "Permission com.termux.permission.RUN_COMMAND is not granted", null)
        return@AsyncFunction
      }
      try {
        val id = TermuxRunnerState.executionIds.incrementAndGet()
        val timeoutMsInt = timeoutMs?.takeIf { it > 0 } ?: DEFAULT_TIMEOUT_MS
        val commandLabel = label?.takeIf { it.isNotBlank() } ?: "Openbot Termux command"
        val commandDescription = description?.takeIf { it.isNotBlank() }
          ?: "Runs an Openbot setup command in Termux."

        val resultIntent = Intent(context, TermuxResultService::class.java).apply {
          putExtra(EXTRA_EXECUTION_ID, id)
        }
        val pendingFlags = PendingIntent.FLAG_ONE_SHOT or
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val resultPendingIntent = PendingIntent.getService(context, id, resultIntent, pendingFlags)

        val intent = Intent().apply {
          component = ComponentName(TERMUX_PACKAGE, TERMUX_RUN_COMMAND_SERVICE)
          action = ACTION_RUN_COMMAND
          putExtra(EXTRA_COMMAND_PATH, TERMUX_BIN)
          putExtra(EXTRA_ARGUMENTS, arrayOf("-c", script))
          putExtra(EXTRA_WORKDIR, TERMUX_HOME)
          putExtra(EXTRA_BACKGROUND, true)
          putExtra(EXTRA_SESSION_ACTION, "0")
          putExtra(EXTRA_COMMAND_LABEL, commandLabel)
          putExtra(EXTRA_COMMAND_DESCRIPTION, commandDescription)
          putExtra(EXTRA_PENDING_INTENT, resultPendingIntent)
        }

        val timeout = Runnable {
          val execution = TermuxRunnerState.pending.remove(id)
          if (execution != null) {
            execution.promise.reject(
              "ERR_TERMUX_TIMEOUT",
              "Termux command did not finish within ${timeoutMsInt / 1000} seconds",
              null
            )
          }
        }
        TermuxRunnerState.pending[id] = PendingExecution(promise, timeout)
        TermuxRunnerState.mainHandler.postDelayed(timeout, timeoutMsInt.toLong())

        context.startService(intent)
      } catch (e: SecurityException) {
        promise.reject("ERR_TERMUX_PERMISSION", e.message ?: "Permission denied", e)
      } catch (e: Exception) {
        promise.reject("ERR_TERMUX_START", e.message ?: "Failed to start Termux command", e)
      }
    }
  }
}
