package run.openbot.mobile.data.repository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentProfilePolicy
import run.openbot.mobile.core.model.AgentProvider
import run.openbot.mobile.data.local.AgentProfileDatabase
class AgentProfilesRepository(private val database: AgentProfileDatabase) {
    private val mutableProfiles = MutableStateFlow<List<AgentProfile>>(emptyList())
    private val databaseMutex = Mutex()
    val profiles: StateFlow<List<AgentProfile>> = mutableProfiles.asStateFlow()
    suspend fun refresh() = withContext(Dispatchers.IO) { databaseMutex.withLock { mutableProfiles.value = database.getAllProfiles() } }
    suspend fun createProfile(name: String, provider: AgentProvider, customExecutable: String): AgentProfile = withContext(Dispatchers.IO) {
        databaseMutex.withLock {
            val profile = AgentProfilePolicy.create(name, provider, customExecutable)
            database.insertProfile(profile)
            mutableProfiles.value = database.getAllProfiles()
            profile
        }
    }
    suspend fun deleteProfile(profileId: String) = withContext(Dispatchers.IO) {
        databaseMutex.withLock { database.deleteProfile(profileId); mutableProfiles.value = database.getAllProfiles() }
    }
}
