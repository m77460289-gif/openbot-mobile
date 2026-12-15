package run.openbot.mobile.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class CliLaunchPolicyTest {
    private val profile = AgentProfile(
        id = "profile-1",
        name = "OpenCode",
        provider = AgentProvider.OPENCODE,
        executable = "opencode",
        createdAtEpochMillis = 1L
    )

    @Test
    fun buildsProotArgumentsWithoutEmbeddingExecutableInShellText() {
        val spec = CliLaunchPolicy.create(
            profile,
            arguments = listOf("--model", "provider/model"),
            workingDirectory = "/root/project"
        )

        val args = CliLaunchPolicy.toProotDistroArguments(spec)

        assertEquals("login", args[0])
        assertEquals("debian", args[1])
        assertEquals("/bin/sh", args[3])
        assertEquals("cd \"\$1\" && shift && exec \"\$@\"", args[5])
        assertEquals("/root/project", args[7])
        assertEquals("opencode", args[8])
        assertEquals("--model", args[9])
        assertEquals("provider/model", args[10])
    }

    @Test
    fun rejectsUnsafeExecutableNames() {
        assertThrows(IllegalArgumentException::class.java) {
            CliLaunchPolicy.create(profile.copy(executable = "opencode;rm"))
        }
    }

    @Test
    fun rejectsTraversalInWorkingDirectory() {
        assertThrows(IllegalArgumentException::class.java) {
            CliLaunchPolicy.create(profile, workingDirectory = "/root/../data")
        }
    }

    @Test
    fun userArgumentsRemainIndependentArguments() {
        val spec = CliLaunchPolicy.create(profile, listOf("hello; rm -rf /", "--flag"))
        val args = CliLaunchPolicy.toProotDistroArguments(spec)

        assertEquals("hello; rm -rf /", args.last { it == "hello; rm -rf /" })
        assertEquals("--flag", args.last())
    }
}
