package run.openbot.mobile.data.local

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentRun
import run.openbot.mobile.core.model.AgentRunStatus
import java.util.UUID

class AgentRunDatabase(context: Context) : SQLiteOpenHelper(
    context.applicationContext,
    DATABASE_NAME,
    null,
    DATABASE_VERSION
) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE $TABLE_RUNS (
                id TEXT NOT NULL PRIMARY KEY,
                profile_id TEXT NOT NULL,
                agent_name TEXT NOT NULL,
                executable TEXT NOT NULL,
                status TEXT NOT NULL,
                started_at INTEGER NOT NULL,
                finished_at INTEGER,
                exit_code INTEGER,
                error_message TEXT
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX index_agent_runs_started_at ON $TABLE_RUNS(started_at DESC)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    fun insertRun(profile: AgentProfile, now: Long = System.currentTimeMillis()): AgentRun {
        val run = AgentRun(
            id = UUID.randomUUID().toString(),
            profileId = profile.id,
            agentName = profile.name,
            executable = profile.executable,
            status = AgentRunStatus.STARTING,
            startedAtEpochMillis = now,
            finishedAtEpochMillis = null,
            exitCode = null,
            errorMessage = null
        )
        val values = ContentValues().apply {
            put("id", run.id)
            put("profile_id", run.profileId)
            put("agent_name", run.agentName)
            put("executable", run.executable)
            put("status", run.status.name)
            put("started_at", run.startedAtEpochMillis)
        }
        writableDatabase.insertOrThrow(TABLE_RUNS, null, values)
        return run
    }

    fun completeRun(
        runId: String,
        exitCode: Int,
        errorCode: Int,
        errorMessage: String?,
        now: Long = System.currentTimeMillis()
    ): Boolean {
        val successful = errorCode == -1 && exitCode == 0
        val values = ContentValues().apply {
            put("status", if (successful) AgentRunStatus.SUCCEEDED.name else AgentRunStatus.FAILED.name)
            put("finished_at", now)
            put("exit_code", exitCode)
            put("error_message", errorMessage?.take(MAX_ERROR_LENGTH))
        }
        return writableDatabase.update(TABLE_RUNS, values, "id = ?", arrayOf(runId)) > 0
    }

    fun markRunOpened(runId: String): Boolean {
        val values = ContentValues().apply {
            put("status", AgentRunStatus.OPENED.name)
        }
        return writableDatabase.update(
            TABLE_RUNS,
            values,
            "id = ? AND status = ?",
            arrayOf(runId, AgentRunStatus.STARTING.name)
        ) > 0
    }

    fun failRun(runId: String, message: String, now: Long = System.currentTimeMillis()): Boolean {
        val values = ContentValues().apply {
            put("status", AgentRunStatus.FAILED.name)
            put("finished_at", now)
            put("error_message", message.take(MAX_ERROR_LENGTH))
        }
        return writableDatabase.update(
            TABLE_RUNS,
            values,
            "id = ? AND status IN (?, ?)",
            arrayOf(runId, AgentRunStatus.STARTING.name, AgentRunStatus.OPENED.name)
        ) > 0
    }

    fun getRecentRuns(limit: Int = DEFAULT_LIMIT): List<AgentRun> {
        val safeLimit = limit.coerceIn(1, MAX_LIMIT)
        return readableDatabase.query(
            TABLE_RUNS,
            arrayOf(
                "id", "profile_id", "agent_name", "executable", "status",
                "started_at", "finished_at", "exit_code", "error_message"
            ),
            null,
            null,
            null,
            null,
            "started_at DESC",
            safeLimit.toString()
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val status = runCatching {
                        AgentRunStatus.valueOf(cursor.getString(cursor.getColumnIndexOrThrow("status")))
                    }.getOrNull() ?: AgentRunStatus.FAILED
                    add(
                        AgentRun(
                            id = cursor.getString(cursor.getColumnIndexOrThrow("id")),
                            profileId = cursor.getString(cursor.getColumnIndexOrThrow("profile_id")),
                            agentName = cursor.getString(cursor.getColumnIndexOrThrow("agent_name")),
                            executable = cursor.getString(cursor.getColumnIndexOrThrow("executable")),
                            status = status,
                            startedAtEpochMillis = cursor.getLong(cursor.getColumnIndexOrThrow("started_at")),
                            finishedAtEpochMillis = cursor.getLongOrNull("finished_at"),
                            exitCode = cursor.getIntOrNull("exit_code"),
                            errorMessage = cursor.getString(cursor.getColumnIndexOrThrow("error_message"))
                        )
                    )
                }
            }
        }
    }

    private fun android.database.Cursor.getLongOrNull(column: String): Long? {
        val index = getColumnIndexOrThrow(column)
        return if (isNull(index)) null else getLong(index)
    }

    private fun android.database.Cursor.getIntOrNull(column: String): Int? {
        val index = getColumnIndexOrThrow(column)
        return if (isNull(index)) null else getInt(index)
    }

    private companion object {
        const val DATABASE_NAME = "openbot_agent_runs.db"
        const val DATABASE_VERSION = 1
        const val TABLE_RUNS = "agent_runs"
        const val DEFAULT_LIMIT = 50
        const val MAX_LIMIT = 200
        const val MAX_ERROR_LENGTH = 2_000
    }
}
