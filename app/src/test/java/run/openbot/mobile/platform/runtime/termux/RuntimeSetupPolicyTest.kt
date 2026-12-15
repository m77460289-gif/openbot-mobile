package run.openbot.mobile.platform.runtime.termux

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RuntimeSetupPolicyTest {
    @Test
    fun connectionIsRestoredOnlyForTheSameVersionAndWithinHealthCheckWindow() {
        val snapshot = RuntimeSetupSnapshot(
            connectionVerifiedForUpdateTime = 200L,
            connectionVerifiedAtMillis = 10_000L
        )

        assertTrue(RuntimeSetupPolicy.isConnectionVerified(snapshot, 200L, 20_000L))
        assertFalse(RuntimeSetupPolicy.isConnectionVerified(snapshot, 201L, 20_000L))
        assertFalse(
            RuntimeSetupPolicy.isConnectionVerified(
                snapshot,
                200L,
                10_000L + RuntimeSetupPolicy.HEALTH_CHECK_INTERVAL_MILLIS + 1L
            )
        )
    }

    @Test
    fun connectionAutoVerificationDoesNotRepeatAfterARecentAttempt() {
        val snapshot = RuntimeSetupSnapshot(
            connectionAttemptedForUpdateTime = 200L,
            connectionAttemptedAtMillis = 10_000L
        )

        assertFalse(RuntimeSetupPolicy.shouldAutoVerifyConnection(snapshot, true, true, 200L, 20_000L))
        assertFalse(RuntimeSetupPolicy.shouldAutoVerifyConnection(snapshot, false, true, 201L, 20_000L))
        assertFalse(RuntimeSetupPolicy.shouldAutoVerifyConnection(snapshot, true, false, 201L, 20_000L))
        assertTrue(RuntimeSetupPolicy.shouldAutoVerifyConnection(snapshot, true, true, 201L, 20_000L))
        assertTrue(
            RuntimeSetupPolicy.shouldAutoVerifyConnection(
                snapshot,
                true,
                true,
                200L,
                10_000L + RuntimeSetupPolicy.HEALTH_CHECK_INTERVAL_MILLIS + 1L
            )
        )
    }

    @Test
    fun DebianInspectionRunsAfterConnectionAndRepeatsAfterHealthWindowOrTermuxUpdate() {
        val snapshot = RuntimeSetupSnapshot(
            connectionVerifiedForUpdateTime = 200L,
            debianCheckedForUpdateTime = 200L,
            debianCheckedAtMillis = 10_000L
        )

        assertFalse(RuntimeSetupPolicy.shouldAutoInspectDebian(snapshot, false, 200L, 20_000L))
        assertTrue(RuntimeSetupPolicy.shouldAutoInspectDebian(snapshot, true, 201L, 20_000L))
        assertFalse(RuntimeSetupPolicy.shouldAutoInspectDebian(snapshot, true, 200L, 20_000L))
        assertTrue(
            RuntimeSetupPolicy.shouldAutoInspectDebian(
                snapshot,
                true,
                200L,
                10_000L + RuntimeSetupPolicy.HEALTH_CHECK_INTERVAL_MILLIS + 1L
            )
        )
    }

    @Test
    fun installingStateIsRestoredAndRecheckedAfterShortInterval() {
        val snapshot = RuntimeSetupSnapshot(
            debianCheckedForUpdateTime = 200L,
            debianStateName = DebianEnvironmentState.INSTALLING.name,
            debianCheckedAtMillis = 10_000L
        )

        assertEquals(
            DebianEnvironmentState.INSTALLING,
            RuntimeSetupPolicy.restoredDebianState(snapshot, 200L)
        )
        assertFalse(RuntimeSetupPolicy.shouldAutoInspectDebian(snapshot, true, 200L, 20_000L))
        assertTrue(
            RuntimeSetupPolicy.shouldAutoInspectDebian(
                snapshot,
                true,
                200L,
                10_000L + RuntimeSetupPolicy.INSTALL_RECOVERY_CHECK_INTERVAL_MILLIS + 1L
            )
        )
    }

    @Test
    fun checkingAndStartingStatesAreNeverRestoredFromPreferences() {
        val checking = RuntimeSetupSnapshot(
            debianCheckedForUpdateTime = 200L,
            debianStateName = DebianEnvironmentState.CHECKING.name
        )
        val starting = RuntimeSetupSnapshot(
            debianCheckedForUpdateTime = 200L,
            debianStateName = DebianEnvironmentState.STARTING.name
        )

        assertNull(RuntimeSetupPolicy.restoredDebianState(checking, 200L))
        assertNull(RuntimeSetupPolicy.restoredDebianState(starting, 200L))
    }

    @Test
    fun stableDebianStateIsRestoredForTheSameTermuxInstallationVersion() {
        val snapshot = RuntimeSetupSnapshot(
            debianCheckedForUpdateTime = 200L,
            debianStateName = DebianEnvironmentState.STARTUP_VERIFIED.name
        )

        assertEquals(
            DebianEnvironmentState.STARTUP_VERIFIED,
            RuntimeSetupPolicy.restoredDebianState(snapshot, 200L)
        )
        assertNull(RuntimeSetupPolicy.restoredDebianState(snapshot, 201L))
    }
}
