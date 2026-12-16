package run.openbot.mobile.platform.runtime.pty

import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.IOException
import java.io.InputStream
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

internal object PtyBrokerProtocol {
    const val VERSION = 1
    const val MAX_FRAME_BYTES = 96 * 1024
    const val MAX_OUTPUT_FRAME_BYTES = 24 * 1024
    const val MAX_INPUT_FRAME_BYTES = 64 * 1024
    const val MAX_SESSIONS = 6
    const val MAX_ARGUMENTS = 64
    const val MAX_ARGUMENT_LENGTH = 4096
    const val MAX_WORKING_DIRECTORY_LENGTH = 512

    private const val HMAC_ALGORITHM = "HmacSHA256"
    private const val TOKEN_SIZE_BYTES = 32
    private val noncePattern = Regex("^[A-Za-z0-9_-]{32,64}$")
    private val sessionIdPattern = Regex("^[A-Za-z0-9-]{1,64}$")
    private val executablePattern = Regex("^[A-Za-z0-9._+-]{1,64}$")

    fun clientMac(token: ByteArray, nonce: String): String =
        hmacHex(token, nonce)

    fun serverProof(token: ByteArray, nonce: String): String =
        hmacHex(token, "server:" + nonce)

    fun verifyServerProof(token: ByteArray, nonce: String, suppliedProof: String): Boolean {
        if (token.size != TOKEN_SIZE_BYTES || !isValidNonce(nonce) || suppliedProof.length != 64) return false
        if (!suppliedProof.all { it in '0'..'9' || it in 'a'..'f' }) return false
        val expected = serverProof(token, nonce).toByteArray(StandardCharsets.US_ASCII)
        val supplied = suppliedProof.toByteArray(StandardCharsets.US_ASCII)
        return MessageDigest.isEqual(expected, supplied)
    }

    private fun hmacHex(token: ByteArray, message: String): String {
        require(token.size == TOKEN_SIZE_BYTES) { "PTY broker token must contain 32 bytes." }
        require(isValidNonce(message.removePrefix("server:"))) { "Invalid PTY broker nonce." }

        val mac = Mac.getInstance(HMAC_ALGORITHM)
        mac.init(SecretKeySpec(token, HMAC_ALGORITHM))
        val digest = mac.doFinal(message.toByteArray(StandardCharsets.US_ASCII))
        val result = StringBuilder(digest.size * 2)
        for (byte in digest) {
            val value = byte.toInt() and 0xff
            result.append(HEX[value ushr 4])
            result.append(HEX[value and 0x0f])
        }
        return result.toString()
    }

    fun isValidNonce(value: String): Boolean = noncePattern.matches(value)

    fun isValidSessionId(value: String): Boolean = sessionIdPattern.matches(value)

    fun isValidExecutable(value: String): Boolean = executablePattern.matches(value)

    fun isValidWorkingDirectory(value: String): Boolean {
        if (!value.startsWith("/") || value.length > MAX_WORKING_DIRECTORY_LENGTH) return false
        if (value.split('/').any { it == ".." }) return false
        return value.none { it.code < 32 || it.code == 127 }
    }

    fun isValidCreateRequest(
        sessionId: String,
        executable: String,
        arguments: List<String>,
        workingDirectory: String,
        columns: Int,
        rows: Int
    ): Boolean {
        return isValidSessionId(sessionId) &&
            isValidExecutable(executable) &&
            arguments.size <= MAX_ARGUMENTS &&
            arguments.all { it.length <= MAX_ARGUMENT_LENGTH && '\u0000' !in it } &&
            isValidWorkingDirectory(workingDirectory) &&
            columns in 1..300 &&
            rows in 1..200
    }

    fun encodeLine(json: String): ByteArray {
        val payload = json.toByteArray(StandardCharsets.UTF_8)
        require(payload.isNotEmpty()) { "PTY broker frame cannot be empty." }
        require(payload.size + 1 <= MAX_FRAME_BYTES) { "PTY broker frame exceeds the size limit." }
        return payload + byteArrayOf('\n'.code.toByte())
    }

    private const val HEX = "0123456789abcdef"
}

internal class BoundedLineReader(
    private val input: InputStream,
    private val maxLineBytes: Int = PtyBrokerProtocol.MAX_FRAME_BYTES - 1
) {
    init {
        require(maxLineBytes > 0) { "Frame limit must be positive." }
    }

    @Throws(IOException::class)
    fun readFrame(): ByteArray? {
        val output = ByteArrayOutputStream(minOf(maxLineBytes, 1024))
        while (true) {
            val value = input.read()
            if (value == -1) {
                if (output.size() == 0) return null
                throw EOFException("PTY broker closed in the middle of a frame.")
            }
            if (value == '\n'.code) return output.toByteArray()
            if (output.size() >= maxLineBytes) {
                throw IOException("PTY broker frame exceeds the size limit.")
            }
            output.write(value)
        }
    }
}
