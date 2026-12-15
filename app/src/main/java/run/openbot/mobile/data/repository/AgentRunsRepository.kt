package run.openbot.mobile.data.repository

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentRun
import run.openbot.mobile.data.local.AgentRunDatabase

class AgentRunsRepository(private val database: AgentRunDatabase) {
    private val mutex = Mutex()

    suspend fun refresh(): List<AgentRun> = withContext(Dispatchers.IO) {
        mutex.withLock { database.getRecentRuns() }
    }

    suspend fun createRun(profile: AgentProfile): AgentRun = withContext(Dispatchers.IO) {
        mutex.withLock { database.insertRun(profile) }
    }

    suspend fun markRunOpened(runId: String): Boolean = withContext(Dispatchers.IO) {
        mutex.withLock { database.markRunOpened(runId) }
    }

    suspend fun failRun(runId: String, message: String) = withContext(Dispatchers.IO) {
        mutex.withLock { database.failRun(runId, message) }
    }
}
