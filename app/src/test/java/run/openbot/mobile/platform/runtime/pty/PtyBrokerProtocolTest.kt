package run.openbot.mobile.platform.runtime.pty

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.EOFException
import java.io.IOException
import java.nio.charset.StandardCharsets

class PtyBrokerProtocolTest {

    private val token = ByteArray(32) { it.toByte() }
    private val nonce = "OpenBot-Pty-Broker-Test-Nonce-0123456789"

    @Test
    fun clientMacMatchesPythonBrokerHmacVector() {
        assertEquals(
            "61e0b17203bb39affcc811cadb6b6a76f8e755b8235704f4022ec42dce294113",
            PtyBrokerProtocol.clientMac(token, nonce)
        )
    }

    @Test
    fun serverProofMatchesPythonBrokerHmacVector() {
        assertEquals(
            "f00096a11056e722ba285ec4f50530333e1aaaf1d498f998e2bafd53c86d9608",
            PtyBrokerProtocol.serverProof(token, nonce)
        )
        assertTrue(PtyBrokerProtocol.verifyServerProof(
            token,
            nonce,
            "f00096a11056e722ba285ec4f50530333e1aaaf1d498f998e2bafd53c86d9608"
        ))
    }

    @Test
    fun serverProofRejectsWrongTokenAndTamperedProof() {
        val proof = PtyBrokerProtocol.serverProof(token, nonce)
        val otherToken = token.copyOf().also { it[0] = (it[0].toInt() xor 1).toByte() }

        assertFalse(PtyBrokerProtocol.verifyServerProof(otherToken, nonce, proof))
        assertFalse(PtyBrokerProtocol.verifyServerProof(token, nonce, proof.dropLast(1) + "0"))
        assertFalse(PtyBrokerProtocol.verifyServerProof(token, "bad nonce", proof))
    }

    @Test
    fun lineReaderReturnsFramesSeparatelyAndThenEof() {
        val input = ByteArrayInputStream("first\nsecond\n".toByteArray(StandardCharsets.UTF_8))
        val reader = BoundedLineReader(input, maxLineBytes = 16)

        val first = reader.readFrame()
        val second = reader.readFrame()
        assertNotNull(first)
        assertNotNull(second)
        assertEquals("first", String(first!!, StandardCharsets.UTF_8))
        assertEquals("second", String(second!!, StandardCharsets.UTF_8))
        assertNull(reader.readFrame())
    }

    @Test
    fun lineReaderAcceptsFrameAtExactConfiguredLimit() {
        val reader = BoundedLineReader(ByteArrayInputStream("1234\n".toByteArray()), maxLineBytes = 4)

        val frame = reader.readFrame()
        assertNotNull(frame)
        assertEquals("1234", String(frame!!, StandardCharsets.UTF_8))
    }

    @Test
    fun lineReaderRejectsOversizedFrame() {
        val reader = BoundedLineReader(ByteArrayInputStream("12345\n".toByteArray()), maxLineBytes = 4)

        assertThrows(IOException::class.java) { reader.readFrame() }
    }

    @Test
    fun lineReaderRejectsTruncatedFrame() {
        val reader = BoundedLineReader(ByteArrayInputStream("partial".toByteArray()), maxLineBytes = 16)

        assertThrows(EOFException::class.java) { reader.readFrame() }
    }

    @Test
    fun sessionRequestValidationMatchesBrokerLimits() {
        assertTrue(
            PtyBrokerProtocol.isValidCreateRequest(
                sessionId = "session-01",
                executable = "opencode",
                arguments = listOf("--version"),
                workingDirectory = "/root/project",
                columns = 100,
                rows = 30
            )
        )
        assertFalse(
            PtyBrokerProtocol.isValidCreateRequest(
                sessionId = "../invalid",
                executable = "opencode",
                arguments = emptyList(),
                workingDirectory = "/root",
                columns = 80,
                rows = 24
            )
        )
        assertFalse(PtyBrokerProtocol.isValidWorkingDirectory("/root/../etc"))
    }
}
