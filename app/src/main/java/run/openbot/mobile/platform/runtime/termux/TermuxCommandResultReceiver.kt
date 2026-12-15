package run.openbot.mobile.platform.runtime.termux

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import run.openbot.mobile.data.local.AgentRunDatabase

class TermuxCommandResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val requestId = intent?.getIntExtra(
            TermuxRuntimeGateway.EXTRA_RESULT_REQUEST_ID,
            INVALID_REQUEST_ID
        ) ?: return
        if (requestId == INVALID_REQUEST_ID) return

        val resultBundle = intent.getBundleExtra(EXTRA_RESULT_BUNDLE) ?: return
        val runId = intent.getStringExtra(TermuxRuntimeGateway.EXTRA_RESULT_RUN_ID)
        val result = TermuxCommandResult(
            requestId = requestId,
            stdout = resultBundle.getString(EXTRA_STDOUT).orEmpty(),
            stderr = resultBundle.getString(EXTRA_STDERR).orEmpty(),
            exitCode = resultBundle.getInt(EXTRA_EXIT_CODE, Int.MIN_VALUE),
            errorCode = resultBundle.getInt(EXTRA_ERROR_CODE, 0),
            errorMessage = resultBundle.getString(EXTRA_ERROR_MESSAGE).orEmpty(),
            runId = runId
        )

        if (runId == null) {
            TermuxRuntimeResultBus.publish(result)
            return
        }

        val pendingResult = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val persistenceResult = runCatching {
                    val database = AgentRunDatabase(context)
                    try {
                        val completed = database.completeRun(
                            runId = runId,
                            exitCode = result.exitCode,
                            errorCode = result.errorCode,
                            errorMessage = result.errorMessage
                        )
                        if (!completed) {
                            database.failRun(runId, "The terminal session result could not be matched to its run record.")
                        }
                    } finally {
                        database.close()
                    }
                }
                persistenceResult.exceptionOrNull()?.let { error ->
                    Log.e(TAG, "Could not save CLI session result.", error)
                }
                TermuxRuntimeResultBus.publish(result)
            } finally {
                pendingResult.finish()
            }
        }
    }

    private companion object {
        const val TAG = "OpenBotRuntime"
        const val INVALID_REQUEST_ID = -1
        const val EXTRA_RESULT_BUNDLE = "result"
        const val EXTRA_STDOUT = "stdout"
        const val EXTRA_STDERR = "stderr"
        const val EXTRA_EXIT_CODE = "exitCode"
        const val EXTRA_ERROR_CODE = "err"
        const val EXTRA_ERROR_MESSAGE = "errmsg"
    }
}
