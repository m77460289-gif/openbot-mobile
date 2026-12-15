package run.openbot.mobile.platform.runtime.termux

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class TermuxCommandResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val requestId = intent?.getIntExtra(
            TermuxRuntimeGateway.EXTRA_RESULT_REQUEST_ID,
            INVALID_REQUEST_ID
        ) ?: return
        if (requestId == INVALID_REQUEST_ID) return

        val resultBundle = intent.getBundleExtra(EXTRA_RESULT_BUNDLE) ?: return
        TermuxRuntimeResultBus.publish(
            TermuxCommandResult(
                requestId = requestId,
                stdout = resultBundle.getString(EXTRA_STDOUT).orEmpty(),
                stderr = resultBundle.getString(EXTRA_STDERR).orEmpty(),
                exitCode = resultBundle.getInt(EXTRA_EXIT_CODE, Int.MIN_VALUE),
                errorCode = resultBundle.getInt(EXTRA_ERROR_CODE, 0),
                errorMessage = resultBundle.getString(EXTRA_ERROR_MESSAGE).orEmpty()
            )
        )
    }

    private companion object {
        const val INVALID_REQUEST_ID = -1
        const val EXTRA_RESULT_BUNDLE = "result"
        const val EXTRA_STDOUT = "stdout"
        const val EXTRA_STDERR = "stderr"
        const val EXTRA_EXIT_CODE = "exitCode"
        const val EXTRA_ERROR_CODE = "err"
        const val EXTRA_ERROR_MESSAGE = "errmsg"
    }
}
