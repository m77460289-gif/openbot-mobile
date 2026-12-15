package run.openbot.mobile.core.model
import java.util.UUID
data class AgentProfile(val id: String, val name: String, val provider: AgentProvider, val executable: String, val createdAtEpochMillis: Long)
enum class AgentProvider(val displayName: String, val defaultExecutable: String?) {
    OPENCODE("OpenCode", "opencode"), CODEX("Codex CLI", "codex"),
    CLAUDE_CODE("Claude Code", "claude"), GEMINI_CLI("Gemini CLI", "gemini"), CUSTOM("Custom", null)
}
object AgentProfilePolicy {
    private val executablePattern = Regex("^[A-Za-z0-9._+-]{1,64}$")
    fun create(name: String, provider: AgentProvider, customExecutable: String, nowEpochMillis: Long = System.currentTimeMillis()): AgentProfile {
        val normalizedName = name.trim()
        require(normalizedName.length in 1..48) { "Agent name must contain between 1 and 48 characters." }
        require(normalizedName.none(Char::isISOControl)) { "Agent name cannot contain control characters." }
        val executable = provider.defaultExecutable ?: customExecutable.trim()
        require(executablePattern.matches(executable)) { "Executable must be 1–64 letters, digits, dots, underscores, plus signs or hyphens." }
        return AgentProfile(UUID.randomUUID().toString(), normalizedName, provider, executable, nowEpochMillis)
    }
}
