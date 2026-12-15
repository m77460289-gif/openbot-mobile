package run.openbot.mobile.feature.shell
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentProvider
import run.openbot.mobile.data.repository.AgentProfilesRepository
class OpenbotViewModel(private val agentProfilesRepository: AgentProfilesRepository) : ViewModel() {
    private val mutableUiState = MutableStateFlow(OpenbotUiState())
    val uiState: StateFlow<OpenbotUiState> = mutableUiState.asStateFlow()
    init {
        viewModelScope.launch { agentProfilesRepository.profiles.collect { profiles -> mutableUiState.update { it.copy(agentProfiles = profiles) } } }
        viewModelScope.launch { runCatching { agentProfilesRepository.refresh() }.onFailure { error -> mutableUiState.update { it.copy(errorMessage = error.message ?: "Could not load agent profiles.") } } }
    }
    fun selectDestination(destination: AppDestination) { mutableUiState.update { it.copy(destination = destination, errorMessage = null) } }
    fun showCreateAgentDialog(show: Boolean) { mutableUiState.update { it.copy(isCreateAgentDialogVisible = show, errorMessage = null) } }
    fun clearError() { mutableUiState.update { it.copy(errorMessage = null) } }
    fun createAgent(name: String, provider: AgentProvider, customExecutable: String) {
        viewModelScope.launch { runCatching { agentProfilesRepository.createProfile(name, provider, customExecutable) }.onSuccess { mutableUiState.update { it.copy(isCreateAgentDialogVisible = false, errorMessage = null) } }.onFailure { error -> mutableUiState.update { it.copy(errorMessage = error.message ?: "Could not save this agent profile.") } } }
    }
    fun deleteAgent(profile: AgentProfile) {
        viewModelScope.launch { runCatching { agentProfilesRepository.deleteProfile(profile.id) }.onFailure { error -> mutableUiState.update { it.copy(errorMessage = error.message ?: "Could not remove this profile.") } } }
    }
    class Factory(private val repository: AgentProfilesRepository) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            require(modelClass.isAssignableFrom(OpenbotViewModel::class.java))
            return OpenbotViewModel(repository) as T
        }
    }
}
data class OpenbotUiState(val destination: AppDestination = AppDestination.DASHBOARD, val agentProfiles: List<AgentProfile> = emptyList(), val isCreateAgentDialogVisible: Boolean = false, val errorMessage: String? = null)
enum class AppDestination(val label: String) { DASHBOARD("Home"), AGENTS("Agents"), WORKSPACES("Workspaces"), QUEUE("Queue"), SETTINGS("Settings") }
