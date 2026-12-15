package run.openbot.mobile.platform.runtime.termux

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TermuxCommandResultTest {
    @Test
    fun connectionTestRequiresSuccessfulExitAndExactMarker() {
        val result = successfulResult()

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

    private fun successfulResult() = TermuxCommandResult(
        stdout = TermuxCommandResult.CONNECTION_TEST_TOKEN,
        stderr = "",
        exitCode = 0,
        errorCode = TermuxCommandResult.RESULT_OK,
        errorMessage = ""
    )
}
