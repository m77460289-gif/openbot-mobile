package run.openbot.mobile.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class AgentProfilePolicyTest {
    @Test fun createsBuiltInProfile() {
        val profile = AgentProfilePolicy.create("My OpenCode", AgentProvider.OPENCODE, "ignored", 123L)
        assertEquals("My OpenCode", profile.name)
        assertEquals("opencode", profile.executable)
        assertEquals(123L, profile.createdAtEpochMillis)
    }
    @Test fun trimsName() {
        assertEquals("Local agent", AgentProfilePolicy.create("  Local agent  ", AgentProvider.CODEX, "", 1L).name)
    }
    @Test fun rejectsEmptyName() {
        assertThrows(IllegalArgumentException::class.java) { AgentProfilePolicy.create("   ", AgentProvider.CODEX, "", 1L) }
    }
    @Test fun rejectsShellSyntax() {
        assertThrows(IllegalArgumentException::class.java) { AgentProfilePolicy.create("Custom", AgentProvider.CUSTOM, "tool; rm -rf /", 1L) }
    }
    @Test fun acceptsCustomExecutable() {
        assertEquals("aider", AgentProfilePolicy.create("Custom", AgentProvider.CUSTOM, "aider", 1L).executable)
    }
}
