package run.openbot.mobile.core.model

data class CliLaunchSpec(
    val executable: String,
    val arguments: List<String>,
    val workingDirectory: String
)

object CliLaunchPolicy {
    private val executablePattern = Regex("^[A-Za-z0-9._+-]{1,64}$")

    fun create(
        profile: AgentProfile,
        arguments: List<String> = emptyList(),
        workingDirectory: String = "/root"
    ): CliLaunchSpec {
        require(executablePattern.matches(profile.executable)) {
            "Executable name contains unsupported characters."
        }
        require(arguments.size <= MAX_ARGUMENT_COUNT) {
            "Too many command arguments."
        }
        require(arguments.all { it.length <= MAX_ARGUMENT_LENGTH && '\u0000' !in it }) {
            "An argument is too long or contains a null character."
        }
        require(
            workingDirectory.startsWith("/") &&
                workingDirectory.length <= MAX_PATH_LENGTH &&
                workingDirectory.split('/').none { it == ".." } &&
                workingDirectory.none(Char::isISOControl)
        ) {
            "Working directory must be a safe absolute Debian path."
        }

        return CliLaunchSpec(
            executable = profile.executable,
            arguments = arguments.toList(),
            workingDirectory = workingDirectory
        )
    }

    fun toProotDistroArguments(spec: CliLaunchSpec): Array<String> =
        buildList {
            add("login")
            add("debian")
            add("--")
            add("/bin/sh")
            add("-c")
            add("cd \"\$1\" && shift && exec \"\$@\"")
            add("openbot-launch")
            add(spec.workingDirectory)
            add(spec.executable)
            addAll(spec.arguments)
        }.toTypedArray()

    private const val MAX_ARGUMENT_COUNT = 64
    private const val MAX_ARGUMENT_LENGTH = 4_096
    private const val MAX_PATH_LENGTH = 512
}
