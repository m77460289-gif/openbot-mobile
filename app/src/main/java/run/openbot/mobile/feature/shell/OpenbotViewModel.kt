package run.openbot.mobile.feature.shell

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentProvider
import run.openbot.mobile.data.repository.AgentProfilesRepository
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeGateway
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeResultBus
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeStatus
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeNotice

class OpenbotViewModel(
    private val agentProfilesRepository: AgentProfilesRepository,
    private val termuxRuntimeGateway: TermuxRuntimeGateway
) : ViewModel() {
    private val mutableUiState = MutableStateFlow(OpenbotUiState())
    val uiState: StateFlow<OpenbotUiState> = mutableUiState.asStateFlow()

    init {
        viewModelScope.launch {
            agentProfilesRepository.profiles.collect { profiles ->
                mutableUiState.update { it.copy(agentProfiles = profiles) }
            }
        }
        viewModelScope.launch {
            runCatching { agentProfilesRepository.refresh() }
                .onFailure {
                    mutableUiState.update {
                        it.copy(errorMessage = "Could not load agent profiles.")
                    }
                }
        }
        viewModelScope.launch {
            termuxRuntimeGateway.state.collect { runtimeStatus ->
                mutableUiState.update { it.copy(runtimeStatus = runtimeStatus) }
            }
        }
        viewModelScope.launch {
            TermuxRuntimeResultBus.results.collect(termuxRuntimeGateway::acceptCommandResult)
        }
    }

    fun selectDestination(destination: AppDestination) {
        mutableUiState.update { it.copy(destination = destination, errorMessage = null) }
        if (destination == AppDestination.SETTINGS) termuxRuntimeGateway.refresh()
    }

    fun clearError() {
        mutableUiState.update { it.copy(errorMessage = null) }
    }

    fun createAgent(name: String, provider: AgentProvider, customExecutable: String) {
        viewModelScope.launch {
            runCatching {
                agentProfilesRepository.createProfile(name, provider, customExecutable)
            }.onSuccess {
                mutableUiState.update {
                    it.copy(isCreateAgentDialogVisible = false, errorMessage = null)
                }
            }.onFailure {
                mutableUiState.update {
                    it.copy(errorMessage = "Could not save this agent profile.")
                }
            }
        }
    }

    fun deleteAgent(profile: AgentProfile) {
        viewModelScope.launch {
            runCatching { agentProfilesRepository.deleteProfile(profile.id) }
                .onFailure {
                    mutableUiState.update {
                        it.copy(errorMessage = "Could not remove this profile.")
                    }
                }
        }
    }

    fun refreshTermuxStatus() = termuxRuntimeGateway.refresh()

    fun openTermuxInstallPage() {
        if (!termuxRuntimeGateway.openTermuxInstallPage()) {
            mutableUiState.update {
                it.copy(
                    runtimeStatus = it.runtimeStatus.copy(
                        notice = TermuxRuntimeNotice.TERMUX_INSTALL_OPEN_FAILED,
                        detail = null
                    )
                )
            }
        }
    }

    fun openTermux() {
        if (!termuxRuntimeGateway.openTermux()) {
            mutableUiState.update {
                it.copy(
                    runtimeStatus = it.runtimeStatus.copy(
                        notice = TermuxRuntimeNotice.TERMUX_OPEN_FAILED,
                        detail = null
                    )
                )
            }
        }
    }

    fun openAppPermissionSettings() {
        if (!termuxRuntimeGateway.openAppPermissionSettings()) {
            mutableUiState.update {
                it.copy(
                    runtimeStatus = it.runtimeStatus.copy(
                        notice = TermuxRuntimeNotice.APP_SETTINGS_OPEN_FAILED,
                        detail = null
                    )
                )
            }
        }
    }

    fun testTermuxConnection() = termuxRuntimeGateway.runConnectionTest()

    fun inspectDebianEnvironment() = termuxRuntimeGateway.inspectDebianEnvironment()

    fun testDebianStartup() = termuxRuntimeGateway.testDebianStartup()

    fun installDebianEnvironment() = termuxRuntimeGateway.installDebianEnvironment()

    class Factory(
        private val repository: AgentProfilesRepository,
        private val termuxRuntimeGateway: TermuxRuntimeGateway
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            require(modelClass.isAssignableFrom(OpenbotViewModel::class.java))
            return OpenbotViewModel(repository, termuxRuntimeGateway) as T
        }
    }
}

data class OpenbotUiState(
    val destination: AppDestination = AppDestination.DASHBOARD,
    val agentProfiles: List<AgentProfile> = emptyList(),
    val isCreateAgentDialogVisible: Boolean = false,
    val errorMessage: String? = null,
    val runtimeStatus: TermuxRuntimeStatus = TermuxRuntimeStatus()
)

enum class AppDestination {
    DASHBOARD,
    AGENTS,
    WORKSPACES,
    QUEUE,
    SETTINGS
}
