package run.openbot.mobile.platform.runtime.termux

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TermuxCommandResultTest {
    @Test
    fun connectionTestAcceptsTermuxTranscriptFooterAfterMarker() {
        val result = successfulResult().copy(
            stdout = "OPENBOT_TERMUX_BRIDGE_OK\n[Process completed - press Enter]"
        )

        assertTrue(result.isConnectionTestSuccessful())
    }

    @Test
    fun nonZeroExitCodeIsRejected() {
        val result = successfulResult().copy(exitCode = 1)

        assertFalse(result.isConnectionTestSuccessful())
    }

    @Test
    fun unexpectedOutputIsRejected() {
        val result = successfulResult().copy(stdout = "shell is running")

        assertFalse(result.isConnectionTestSuccessful())
    }

    @Test
    fun termuxServiceErrorIsRejected() {
        val result = successfulResult().copy(errorCode = 0, errorMessage = "permission denied")

        assertFalse(result.isConnectionTestSuccessful())
    }

    @Test
    fun debianInspectionRecognizesMissingProotDistro() {
        val result = successfulResult().copy(
            stdout = TermuxCommandResult.PROOT_DISTRO_MISSING_TOKEN
        )

        assertTrue(result.isDebianInspectionSuccessful())
        assertFalse(result.isProotDistroInstalled())
        assertFalse(result.isDebianInstalled())
    }

    @Test
    fun debianInspectionRecognizesInstalledDebian() {
        val result = successfulResult().copy(
            stdout = listOf(
                TermuxCommandResult.PROOT_DISTRO_AVAILABLE_TOKEN,
                TermuxCommandResult.DEBIAN_INSTALLED_TOKEN,
                "debian"
            ).joinToString("\n")
        )

        assertTrue(result.isDebianInspectionSuccessful())
        assertTrue(result.isProotDistroInstalled())
        assertTrue(result.isDebianInstalled())
    }

    @Test
    fun debianStartupRequiresSuccessfulExitAndStartupMarker() {
        val result = successfulResult().copy(
            stdout = "OPENBOT_DEBIAN_START_OK\nOS=Debian GNU/Linux\nARCH=aarch64"
        )

        assertTrue(result.isDebianStartupSuccessful())
    }

    @Test
    fun debianStartupRejectsMissingMarker() {
        val result = successfulResult().copy(
            stdout = "OS=Debian GNU/Linux\nARCH=aarch64"
        )

        assertFalse(result.isDebianStartupSuccessful())
    }

    @Test
    fun debianStartupRejectsNonZeroExitCode() {
        val result = successfulResult().copy(exitCode = 127)

        assertFalse(result.isDebianStartupSuccessful())
    }

    private fun successfulResult() = TermuxCommandResult(
        requestId = 123,
        stdout = TermuxCommandResult.CONNECTION_TEST_TOKEN,
        stderr = "",
        exitCode = 0,
        errorCode = TermuxCommandResult.RESULT_OK,
        errorMessage = ""
    )
}
