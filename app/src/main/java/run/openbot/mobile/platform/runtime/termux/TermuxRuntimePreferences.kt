package run.openbot.mobile.platform.runtime.termux

import android.content.Context

data class RuntimeSetupSnapshot(
    val connectionAttemptedForUpdateTime: Long = 0L,
    val connectionAttemptedAtMillis: Long = 0L,
    val connectionVerifiedForUpdateTime: Long = 0L,
    val connectionVerifiedAtMillis: Long = 0L,
    val debianCheckedForUpdateTime: Long = 0L,
    val debianStateName: String? = null,
    val debianCheckedAtMillis: Long = 0L,
    val termuxSetupDeferred: Boolean = false,
    val debianSetupDeferred: Boolean = false
)

class TermuxRuntimePreferences(context: Context) {
    private val preferences = context.applicationContext.getSharedPreferences(
        PREFERENCES_NAME,
        Context.MODE_PRIVATE
    )

    fun snapshot(): RuntimeSetupSnapshot = RuntimeSetupSnapshot(
        connectionAttemptedForUpdateTime = preferences.getLong(KEY_CONNECTION_ATTEMPTED_UPDATE, 0L),
        connectionAttemptedAtMillis = preferences.getLong(KEY_CONNECTION_ATTEMPTED_AT, 0L),
        connectionVerifiedForUpdateTime = preferences.getLong(KEY_CONNECTION_VERIFIED_UPDATE, 0L),
        connectionVerifiedAtMillis = preferences.getLong(KEY_CONNECTION_VERIFIED_AT, 0L),
        debianCheckedForUpdateTime = preferences.getLong(KEY_DEBIAN_CHECKED_UPDATE, 0L),
        debianStateName = preferences.getString(KEY_DEBIAN_STATE, null),
        debianCheckedAtMillis = preferences.getLong(KEY_DEBIAN_CHECKED_AT, 0L),
        termuxSetupDeferred = preferences.getBoolean(KEY_TERMUX_DEFERRED, false),
        debianSetupDeferred = preferences.getBoolean(KEY_DEBIAN_DEFERRED, false)
    )

    fun markConnectionAttempted(termuxUpdateTime: Long, now: Long = System.currentTimeMillis()) {
        preferences.edit()
            .putLong(KEY_CONNECTION_ATTEMPTED_UPDATE, termuxUpdateTime)
            .putLong(KEY_CONNECTION_ATTEMPTED_AT, now)
            .apply()
    }

    fun markConnectionResult(
        termuxUpdateTime: Long,
        successful: Boolean,
        now: Long = System.currentTimeMillis()
    ) {
        val editor = preferences.edit()
            .putLong(KEY_CONNECTION_ATTEMPTED_UPDATE, termuxUpdateTime)
            .putLong(KEY_CONNECTION_ATTEMPTED_AT, now)

        if (successful) {
            editor.putLong(KEY_CONNECTION_VERIFIED_UPDATE, termuxUpdateTime)
                .putLong(KEY_CONNECTION_VERIFIED_AT, now)
                .putBoolean(KEY_TERMUX_DEFERRED, false)
        } else {
            editor.remove(KEY_CONNECTION_VERIFIED_UPDATE)
                .remove(KEY_CONNECTION_VERIFIED_AT)
        }
        editor.apply()
    }

    fun saveDebianState(
        termuxUpdateTime: Long,
        stateName: String,
        now: Long = System.currentTimeMillis()
    ) {
        val editor = preferences.edit()
            .putLong(KEY_DEBIAN_CHECKED_UPDATE, termuxUpdateTime)
            .putString(KEY_DEBIAN_STATE, stateName)
            .putLong(KEY_DEBIAN_CHECKED_AT, now)

        if (stateName == "INSTALLED" || stateName == "STARTUP_VERIFIED") {
            editor.putBoolean(KEY_DEBIAN_DEFERRED, false)
        }
        editor.apply()
    }

    fun deferTermuxSetup(deferred: Boolean) {
        preferences.edit().putBoolean(KEY_TERMUX_DEFERRED, deferred).apply()
    }

    fun deferDebianSetup(deferred: Boolean) {
        preferences.edit().putBoolean(KEY_DEBIAN_DEFERRED, deferred).apply()
    }

    private companion object {
        const val PREFERENCES_NAME = "openbot_runtime_setup"
        const val KEY_CONNECTION_ATTEMPTED_UPDATE = "connection_attempted_update"
        const val KEY_CONNECTION_ATTEMPTED_AT = "connection_attempted_at"
        const val KEY_CONNECTION_VERIFIED_UPDATE = "connection_verified_update"
        const val KEY_CONNECTION_VERIFIED_AT = "connection_verified_at"
        const val KEY_DEBIAN_CHECKED_UPDATE = "debian_checked_update"
        const val KEY_DEBIAN_STATE = "debian_state"
        const val KEY_DEBIAN_CHECKED_AT = "debian_checked_at"
        const val KEY_TERMUX_DEFERRED = "termux_setup_deferred"
        const val KEY_DEBIAN_DEFERRED = "debian_setup_deferred"
    }
}

internal object RuntimeSetupPolicy {
    const val HEALTH_CHECK_INTERVAL_MILLIS = 24L * 60L * 60L * 1_000L
    const val INSTALL_RECOVERY_CHECK_INTERVAL_MILLIS = 60L * 1_000L

    fun isConnectionVerified(
        snapshot: RuntimeSetupSnapshot,
        termuxUpdateTime: Long,
        nowMillis: Long = System.currentTimeMillis()
    ): Boolean {
        if (termuxUpdateTime <= 0L ||
            snapshot.connectionVerifiedForUpdateTime != termuxUpdateTime ||
            snapshot.connectionVerifiedAtMillis <= 0L
        ) return false

        val age = nowMillis - snapshot.connectionVerifiedAtMillis
        return age in 0..HEALTH_CHECK_INTERVAL_MILLIS
    }

    fun shouldAutoVerifyConnection(
        snapshot: RuntimeSetupSnapshot,
        termuxInstalled: Boolean,
        hasRunCommandPermission: Boolean,
        termuxUpdateTime: Long,
        nowMillis: Long = System.currentTimeMillis()
    ): Boolean {
        if (!termuxInstalled || !hasRunCommandPermission || termuxUpdateTime <= 0L) return false
        if (isConnectionVerified(snapshot, termuxUpdateTime, nowMillis)) return false

        val lastAttemptMatchesVersion =
            snapshot.connectionAttemptedForUpdateTime == termuxUpdateTime
        val attemptAge = nowMillis - snapshot.connectionAttemptedAtMillis
        val attemptWasMadeRecently =
            snapshot.connectionAttemptedAtMillis > 0L &&
                attemptAge in 0..HEALTH_CHECK_INTERVAL_MILLIS

        return !lastAttemptMatchesVersion || !attemptWasMadeRecently
    }

    fun shouldAutoInspectDebian(
        snapshot: RuntimeSetupSnapshot,
        connectionVerified: Boolean,
        termuxUpdateTime: Long,
        nowMillis: Long = System.currentTimeMillis()
    ): Boolean {
        if (!connectionVerified || termuxUpdateTime <= 0L) return false
        val checkedForCurrentVersion =
            snapshot.debianCheckedForUpdateTime == termuxUpdateTime
        val checkAge = nowMillis - snapshot.debianCheckedAtMillis
        val recoveryCheck = snapshot.debianStateName == DebianEnvironmentState.INSTALLING.name
        val maxAge = if (recoveryCheck) {
            INSTALL_RECOVERY_CHECK_INTERVAL_MILLIS
        } else {
            HEALTH_CHECK_INTERVAL_MILLIS
        }
        val checkIsFresh = snapshot.debianCheckedAtMillis > 0L && checkAge in 0..maxAge
        return !checkedForCurrentVersion || !checkIsFresh
    }

    fun restoredDebianState(
        snapshot: RuntimeSetupSnapshot,
        termuxUpdateTime: Long
    ): DebianEnvironmentState? {
        if (termuxUpdateTime <= 0L ||
            snapshot.debianCheckedForUpdateTime != termuxUpdateTime
        ) return null

        return runCatching {
            DebianEnvironmentState.valueOf(requireNotNull(snapshot.debianStateName))
        }.getOrNull()?.takeIf {
            it != DebianEnvironmentState.CHECKING &&
                it != DebianEnvironmentState.STARTING
        }
    }
}
