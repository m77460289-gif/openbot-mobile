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
import run.openbot.mobile.core.model.AgentRun
import run.openbot.mobile.data.repository.AgentProfilesRepository
import run.openbot.mobile.data.repository.AgentRunsRepository
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeGateway
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeResultBus
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeStatus
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeNotice

class OpenbotViewModel(
    private val agentProfilesRepository: AgentProfilesRepository,
    private val agentRunsRepository: AgentRunsRepository,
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
            runCatching { refreshAgentRuns() }
                .onFailure {
                    mutableUiState.update {
                        it.copy(errorMessage = "Could not load execution history.")
                    }
                }
        }
        viewModelScope.launch {
            TermuxRuntimeResultBus.results.collect { result ->
                termuxRuntimeGateway.acceptCommandResult(result)
                if (result.runId != null) refreshAgentRuns()
            }
        }
    }

    fun selectDestination(destination: AppDestination) {
        mutableUiState.update { it.copy(destination = destination, errorMessage = null) }
        if (destination == AppDestination.SETTINGS) termuxRuntimeGateway.refresh()
        if (destination == AppDestination.QUEUE) viewModelScope.launch { refreshAgentRuns() }
    }

    fun onAppResumed() {
        termuxRuntimeGateway.onAppResumed()
        viewModelScope.launch { refreshAgentRuns() }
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
            }.onFailure { error ->
                mutableUiState.update { state ->
                    state.copy(errorMessage = error.message ?: "Could not save this agent profile.")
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

    fun launchAgent(profile: AgentProfile) {
        viewModelScope.launch {
            val run = runCatching { agentRunsRepository.createRun(profile) }
                .getOrElse {
                    mutableUiState.update { state ->
                        state.copy(errorMessage = "Could not create an execution record.")
                    }
                    return@launch
                }

            mutableUiState.update { state ->
                state.copy(agentRuns = listOf(run) + state.agentRuns)
            }

            if (termuxRuntimeGateway.launchAgentSession(profile, run.id)) {
                val handoffResult = runCatching {
                    agentRunsRepository.markRunOpened(run.id)
                }
                if (handoffResult.isFailure) {
                    mutableUiState.update { state ->
                        state.copy(errorMessage = "The Termux handoff could not be saved to execution history.")
                    }
                }
                refreshAgentRuns()
            } else {
                val persistenceResult = runCatching {
                    agentRunsRepository.failRun(
                        run.id,
                        "Termux is not connected or Debian startup has not been verified."
                    )
                }
                if (persistenceResult.isFailure) {
                    mutableUiState.update { state ->
                        state.copy(errorMessage = "The failed launch could not be saved to execution history.")
                    }
                }
                refreshAgentRuns()
                mutableUiState.update {
                    it.copy(errorMessage = "The CLI session could not be started. Check the local runtime status.")
                }
            }
        }
    }

    private suspend fun refreshAgentRuns() {
        val runs = agentRunsRepository.refresh()
        mutableUiState.update { it.copy(agentRuns = runs) }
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

    fun deferTermuxSetup() = termuxRuntimeGateway.deferTermuxSetup()
    fun resumeTermuxSetup() = termuxRuntimeGateway.resumeTermuxSetup()
    fun deferDebianSetup() = termuxRuntimeGateway.deferDebianSetup()
    fun resumeDebianSetup() = termuxRuntimeGateway.resumeDebianSetup()

    fun testTermuxConnection() = termuxRuntimeGateway.runConnectionTest()
    fun inspectDebianEnvironment() = termuxRuntimeGateway.inspectDebianEnvironment()
    fun testDebianStartup() = termuxRuntimeGateway.testDebianStartup()
    fun installDebianEnvironment() = termuxRuntimeGateway.installDebianEnvironment()

    class Factory(
        private val repository: AgentProfilesRepository,
        private val runsRepository: AgentRunsRepository,
        private val termuxRuntimeGateway: TermuxRuntimeGateway
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            require(modelClass.isAssignableFrom(OpenbotViewModel::class.java))
            return OpenbotViewModel(repository, runsRepository, termuxRuntimeGateway) as T
        }
    }
}

data class OpenbotUiState(
    val destination: AppDestination = AppDestination.DASHBOARD,
    val agentProfiles: List<AgentProfile> = emptyList(),
    val agentRuns: List<AgentRun> = emptyList(),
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
