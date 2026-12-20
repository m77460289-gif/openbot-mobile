package expo.modules.termuxrunner

import android.app.Service
import android.content.Intent
import android.os.IBinder

/**
 * Receives the command result bundle sent back by Termux via the mutable
 * PendingIntent created in [TermuxRunnerModule]. Declared non-exported in the
 * module manifest: only our own PendingIntent (executed with this app's
 * identity) can start it, so other apps cannot spoof a pairing result.
 */
class TermuxResultService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val executionId = intent?.getIntExtra(EXTRA_EXECUTION_ID, -1) ?: -1
    TermuxRunnerState.complete(executionId, intent)
    stopSelf(startId)
    return START_NOT_STICKY
  }
}
