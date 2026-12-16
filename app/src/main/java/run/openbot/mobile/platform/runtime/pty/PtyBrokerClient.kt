package run.openbot.mobile.platform.runtime.pty

import com.google.vtfx.gate.HostConnection
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.util.Base64
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

data class PtySessionInfo(
    val id: String,
    val pid: Int,
    val executable: String,
    val arguments: List<String>,
    val workingDirectory: String,
    val createdAtMillis: Long,
    val status: String,
    val exitCode: Int?
)

sealed interface PtyBrokerEvent {
    data class Output(val sessionId: String, val bytes: ByteArray, val replay: Boolean) : PtyBrokerEvent
    data class SessionCreated(val session: PtySessionInfo) : PtyBrokerEvent
    data class SessionAttached(val session: PtySessionInfo) : PtyBrokerEvent
    data class SessionsListed(val sessions: List<PtySessionInfo>) : PtyBrokerEvent
    data class SessionExited(val sessionId: String, val exitCode: Int) : PtyBrokerEvent
    data class SessionDetached(val sessionId: String) : PtyBrokerEvent
    data class SessionStopping(val sessionId: String) : PtyBrokerEvent
    data class BrokerError(val sessionId: String?, val code: String) : PtyBrokerEvent
    data class Pong(val timeMillis: Long) : PtyBrokerEvent
}

/**
 * Authenticated, loopback-only transport for the Python PTY broker.
 *
 * Socket I/O is performed on dedicated threads. The HostConnection adapter only serializes and
 * queues input; it never waits for network I/O and never throws into vtfx.
 */
class PtyBrokerClient(
    private val listener: Listener
) : AutoCloseable {

    interface Listener {
        fun onConnected()
        fun onEvent(event: PtyBrokerEvent)
        fun onDisconnected(cause: Throwable?)
    }

    private enum class State { NEW, CONNECTING, CONNECTED, CLOSED }

    private val state = AtomicReference(State.NEW)
    private val socketReference = AtomicReference<Socket?>(null)
    private val writerThreadReference = AtomicReference<Thread?>(null)
    private val outboundFrames = ArrayBlockingQueue<ByteArray>(OUTBOUND_QUEUE_CAPACITY)
    private val callbacks = java.util.concurrent.Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "openbot-pty-callbacks").apply { isDaemon = true }
    }
    private val disconnectDelivered = AtomicBoolean(false)
    private val writeLock = Any()

    fun connect(port: Int, token: ByteArray): Boolean {
        if (port !in 1024..65535 || token.size != TOKEN_SIZE_BYTES) return false
        if (!state.compareAndSet(State.NEW, State.CONNECTING)) return false

        val tokenCopy = token.copyOf()
        Thread({ runConnection(port, tokenCopy) }, "openbot-pty-reader").apply {
            isDaemon = true
            start()
        }
        return true
    }

    fun createSession(
        sessionId: String,
        executable: String,
        arguments: List<String> = emptyList(),
        workingDirectory: String = "/root",
        columns: Int = DEFAULT_COLUMNS,
        rows: Int = DEFAULT_ROWS
    ): Boolean {
        if (!PtyBrokerProtocol.isValidCreateRequest(
                sessionId,
                executable,
                arguments,
                workingDirectory,
                columns,
                rows
            )
        ) return false

        val jsonArguments = JSONArray()
        arguments.forEach { jsonArguments.put(it) }
        return sendMessage(
            JSONObject()
                .put("type", "create")
                .put("id", sessionId)
                .put("executable", executable)
                .put("args", jsonArguments)
                .put("cwd", workingDirectory)
                .put("columns", columns)
                .put("rows", rows)
        )
    }

    fun listSessions(): Boolean = sendMessage(JSONObject().put("type", "list"))

    fun attachSession(sessionId: String): Boolean {
        if (!PtyBrokerProtocol.isValidSessionId(sessionId)) return false
        return sendMessage(JSONObject().put("type", "attach").put("id", sessionId))
    }

    fun detachSession(sessionId: String): Boolean {
        if (!PtyBrokerProtocol.isValidSessionId(sessionId)) return false
        return sendMessage(JSONObject().put("type", "detach").put("id", sessionId))
    }

    fun closeSession(sessionId: String): Boolean {
        if (!PtyBrokerProtocol.isValidSessionId(sessionId)) return false
        return sendMessage(JSONObject().put("type", "close").put("id", sessionId))
    }

    fun resizeSession(
        sessionId: String,
        columns: Int,
        rows: Int,
        widthPixels: Int = 0,
        heightPixels: Int = 0
    ): Boolean {
        if (!PtyBrokerProtocol.isValidSessionId(sessionId) ||
            columns !in 1..300 ||
            rows !in 1..200 ||
            widthPixels !in 0..65535 ||
            heightPixels !in 0..65535
        ) return false

        return sendMessage(
            JSONObject()
                .put("type", "resize")
                .put("id", sessionId)
                .put("columns", columns)
                .put("rows", rows)
                .put("widthPixels", widthPixels)
                .put("heightPixels", heightPixels)
        )
    }

    /**
     * Creates a non-blocking vtfx connection for one broker session.
     * The session ID is validated before the adapter is returned.
     */
    fun hostConnection(sessionId: String): HostConnection {
        require(PtyBrokerProtocol.isValidSessionId(sessionId)) { "Invalid PTY session ID." }
        return HostConnection { bytes -> sendInput(sessionId, bytes) }
    }

    private fun sendInput(sessionId: String, bytes: ByteArray) {
        if (!PtyBrokerProtocol.isValidSessionId(sessionId) || bytes.isEmpty()) return
        var offset = 0
        while (offset < bytes.size) {
            val length = minOf(PtyBrokerProtocol.MAX_INPUT_FRAME_BYTES, bytes.size - offset)
            val chunk = bytes.copyOfRange(offset, offset + length)
            val encoded = Base64.getEncoder().encodeToString(chunk)
            val message = JSONObject()
                .put("type", "input")
                .put("id", sessionId)
                .put("data", encoded)
            if (!sendMessage(message)) return
            offset += length
        }
    }

    private fun sendMessage(message: JSONObject): Boolean {
        if (state.get() != State.CONNECTED) return false
        val frame = try {
            PtyBrokerProtocol.encodeLine(message.toString())
        } catch (_: RuntimeException) {
            return false
        }
        if (outboundFrames.offer(frame)) return true
        finishConnection(IOException("PTY broker output queue is full."))
        return false
    }

    private fun runConnection(port: Int, token: ByteArray) {
        var failure: Throwable? = null
        try {
            val socket = Socket()
            socketReference.set(socket)
            if (state.get() == State.CLOSED) {
                socket.close()
                return
            }

            socket.tcpNoDelay = true
            socket.keepAlive = true
            socket.connect(InetSocketAddress("127.0.0.1", port), CONNECT_TIMEOUT_MILLIS)
            socket.soTimeout = HANDSHAKE_TIMEOUT_MILLIS

            val input = BoundedLineReader(BufferedInputStream(socket.getInputStream()))
            val output = BufferedOutputStream(socket.getOutputStream())

            val challengeFrame = input.readFrame()
                ?: throw IOException("PTY broker closed before authentication.")
            val challenge = parseJson(challengeFrame)
            if (challenge.optString("type") != "challenge") {
                throw IOException("PTY broker did not send an authentication challenge.")
            }
            val nonce = challenge.optString("nonce")
            if (!PtyBrokerProtocol.isValidNonce(nonce)) {
                throw IOException("PTY broker sent an invalid authentication challenge.")
            }

            val auth = JSONObject()
                .put("type", "auth")
                .put("mac", PtyBrokerProtocol.clientMac(token, nonce))
            output.write(PtyBrokerProtocol.encodeLine(auth.toString()))
            output.flush()

            val responseFrame = input.readFrame()
                ?: throw IOException("PTY broker closed during authentication.")
            val response = parseJson(responseFrame)
            val protocolVersion = response.optInt("protocol", -1)
            val proof = response.optString("proof")
            if (response.optString("type") != "authenticated" ||
                protocolVersion != PtyBrokerProtocol.VERSION ||
                !PtyBrokerProtocol.verifyServerProof(token, nonce, proof)
            ) {
                throw IOException("PTY broker authentication failed or protocol version is unsupported.")
            }

            socket.soTimeout = 0
            if (!state.compareAndSet(State.CONNECTING, State.CONNECTED)) {
                socket.close()
                return
            }

            val writer = Thread({ writeLoop(output) }, "openbot-pty-writer").apply {
                isDaemon = true
                writerThreadReference.set(this)
                start()
            }
            dispatchCallback { listener.onConnected() }

            while (state.get() == State.CONNECTED) {
                val frame = input.readFrame()
                    ?: throw IOException("PTY broker connection closed by the host.")
                if (frame.isNotEmpty()) dispatchMessage(frame)
            }
        } catch (error: Exception) {
            if (state.get() != State.CLOSED) failure = error
        } finally {
            finishConnection(failure)
            token.fill(0)
        }
    }

    private fun writeLoop(output: BufferedOutputStream) {
        try {
            while (state.get() == State.CONNECTED) {
                val frame = outboundFrames.take()
                synchronized(writeLock) {
                    output.write(frame)
                    output.flush()
                }
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        } catch (error: IOException) {
            finishConnection(error)
        } catch (error: RuntimeException) {
            finishConnection(error)
        }
    }

    private fun dispatchMessage(frame: ByteArray) {
        val message = parseJson(frame)
        val type = message.optString("type")
        when (type) {
            "output" -> {
                val sessionId = requiredSessionId(message, "id")
                val encoded = message.optString("data")
                val maxEncodedLength = ((PtyBrokerProtocol.MAX_OUTPUT_FRAME_BYTES + 2) / 3) * 4
                if (encoded.length > maxEncodedLength) {
                    throw IOException("PTY broker output payload exceeds the size limit.")
                }
                val bytes = try {
                    Base64.getDecoder().decode(encoded)
                } catch (_: IllegalArgumentException) {
                    throw IOException("PTY broker sent invalid base64 output.")
                }
                if (bytes.size > PtyBrokerProtocol.MAX_OUTPUT_FRAME_BYTES) {
                    throw IOException("PTY broker output payload exceeds the size limit.")
                }
                dispatchEvent(
                    PtyBrokerEvent.Output(
                        sessionId = sessionId,
                        bytes = bytes,
                        replay = message.optBoolean("replay", false)
                    )
                )
            }

            "created" -> dispatchEvent(PtyBrokerEvent.SessionCreated(parseSession(message.optJSONObject("session"))))
            "attached" -> dispatchEvent(PtyBrokerEvent.SessionAttached(parseSession(message.optJSONObject("session"))))
            "sessions" -> {
                val array = message.optJSONArray("sessions")
                    ?: throw IOException("PTY broker sent an invalid sessions response.")
                if (array.length() > PtyBrokerProtocol.MAX_SESSIONS) {
                    throw IOException("PTY broker returned too many sessions.")
                }
                val sessions = ArrayList<PtySessionInfo>(array.length())
                for (index in 0 until array.length()) {
                    sessions += parseSession(array.optJSONObject(index))
                }
                dispatchEvent(PtyBrokerEvent.SessionsListed(sessions))
            }

            "exit" -> {
                val sessionId = requiredSessionId(message, "id")
                val exitCode = message.optInt("exitCode", Int.MIN_VALUE)
                if (exitCode !in 0..255) throw IOException("PTY broker returned an invalid exit code.")
                dispatchEvent(PtyBrokerEvent.SessionExited(sessionId, exitCode))
            }

            "detached" -> dispatchEvent(PtyBrokerEvent.SessionDetached(requiredSessionId(message, "id")))
            "stopping" -> dispatchEvent(PtyBrokerEvent.SessionStopping(requiredSessionId(message, "id")))
            "error" -> {
                val rawId = message.optString("id").takeIf { it.isNotBlank() && it != "null" }
                val sessionId = rawId?.takeIf(PtyBrokerProtocol::isValidSessionId)
                dispatchEvent(PtyBrokerEvent.BrokerError(sessionId, message.optString("code", "unknown")))
            }

            "pong" -> dispatchEvent(PtyBrokerEvent.Pong(message.optLong("time", 0L)))
            else -> throw IOException("PTY broker sent an unsupported message type.")
        }
    }

    private fun parseSession(value: JSONObject?): PtySessionInfo {
        val session = value ?: throw IOException("PTY broker sent an invalid session.")
        val id = session.optString("id")
        if (!PtyBrokerProtocol.isValidSessionId(id)) throw IOException("PTY broker returned an invalid session ID.")

        val pid = session.optInt("pid", -1)
        val executable = session.optString("executable")
        val argumentsJson = session.optJSONArray("args")
            ?: throw IOException("PTY broker returned invalid session arguments.")
        if (pid <= 0 ||
            !PtyBrokerProtocol.isValidExecutable(executable) ||
            argumentsJson.length() > PtyBrokerProtocol.MAX_ARGUMENTS
        ) {
            throw IOException("PTY broker returned invalid session metadata.")
        }

        val arguments = ArrayList<String>(argumentsJson.length())
        for (index in 0 until argumentsJson.length()) {
            val argument = argumentsJson.opt(index)
            if (argument !is String ||
                argument.length > PtyBrokerProtocol.MAX_ARGUMENT_LENGTH ||
                '\u0000' in argument
            ) {
                throw IOException("PTY broker returned invalid session arguments.")
            }
            arguments += argument
        }

        val workingDirectory = session.optString("cwd")
        if (!PtyBrokerProtocol.isValidWorkingDirectory(workingDirectory)) {
            throw IOException("PTY broker returned an invalid working directory.")
        }
        val createdAt = session.optLong("createdAt", -1L)
        val status = session.optString("status")
        if (createdAt < 0L || status !in setOf("running", "exited")) {
            throw IOException("PTY broker returned invalid session state.")
        }
        val exitCode = if (session.isNull("exitCode")) null else session.optInt("exitCode", Int.MIN_VALUE)
        if (exitCode != null && exitCode !in 0..255) {
            throw IOException("PTY broker returned an invalid session exit code.")
        }

        return PtySessionInfo(
            id = id,
            pid = pid,
            executable = executable,
            arguments = arguments,
            workingDirectory = workingDirectory,
            createdAtMillis = createdAt,
            status = status,
            exitCode = exitCode
        )
    }

    private fun requiredSessionId(message: JSONObject, field: String): String {
        val value = message.optString(field)
        if (!PtyBrokerProtocol.isValidSessionId(value)) {
            throw IOException("PTY broker returned an invalid session ID.")
        }
        return value
    }

    private fun parseJson(frame: ByteArray): JSONObject {
        val decoder = StandardCharsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
        val text = try {
            decoder.decode(ByteBuffer.wrap(frame)).toString()
        } catch (_: Exception) {
            throw IOException("PTY broker sent invalid UTF-8.")
        }
        return try {
            JSONObject(text)
        } catch (_: JSONException) {
            throw IOException("PTY broker sent invalid JSON.")
        }
    }

    private fun dispatchEvent(event: PtyBrokerEvent) {
        dispatchCallback { listener.onEvent(event) }
    }

    private fun dispatchCallback(callback: () -> Unit) {
        try {
            callbacks.execute {
                runCatching(callback)
            }
        } catch (_: RejectedExecutionException) {
            // The connection has already been closed.
        }
    }

    private fun finishConnection(cause: Throwable?) {
        if (!disconnectDelivered.compareAndSet(false, true)) return
        state.set(State.CLOSED)
        runCatching { socketReference.getAndSet(null)?.close() }
        writerThreadReference.getAndSet(null)?.interrupt()
        dispatchCallback { listener.onDisconnected(cause) }
        callbacks.shutdown()
        outboundFrames.clear()
    }

    override fun close() {
        finishConnection(null)
    }

    private companion object {
        const val TOKEN_SIZE_BYTES = 32
        const val DEFAULT_COLUMNS = 80
        const val DEFAULT_ROWS = 24
        const val CONNECT_TIMEOUT_MILLIS = 3_000
        const val HANDSHAKE_TIMEOUT_MILLIS = 5_000
        const val OUTBOUND_QUEUE_CAPACITY = 8
    }
}
