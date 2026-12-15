package run.openbot.mobile.core.model

enum class AgentRunStatus {
    STARTING,
    OPENED,
    RUNNING,
    SUCCEEDED,
    FAILED
}

data class AgentRun(
    val id: String,
    val profileId: String,
    val agentName: String,
    val executable: String,
    val status: AgentRunStatus,
    val startedAtEpochMillis: Long,
    val finishedAtEpochMillis: Long?,
    val exitCode: Int?,
    val errorMessage: String?
)
