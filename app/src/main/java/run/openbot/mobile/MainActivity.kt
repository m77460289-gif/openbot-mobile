package run.openbot.mobile

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.viewmodel.compose.viewModel
import run.openbot.mobile.data.local.AgentProfileDatabase
import run.openbot.mobile.data.local.AgentRunDatabase
import run.openbot.mobile.data.repository.AgentProfilesRepository
import run.openbot.mobile.data.repository.AgentRunsRepository
import run.openbot.mobile.feature.shell.OpenbotApp
import run.openbot.mobile.feature.shell.OpenbotViewModel
import run.openbot.mobile.platform.runtime.termux.TermuxRuntimeGateway
import run.openbot.mobile.ui.theme.OpenbotTheme

class MainActivity : AppCompatActivity() {
    private val viewModelFactory by lazy {
        val database = AgentProfileDatabase(applicationContext)
        OpenbotViewModel.Factory(
            AgentProfilesRepository(database),
            AgentRunsRepository(AgentRunDatabase(applicationContext)),
            TermuxRuntimeGateway(applicationContext)
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            OpenbotTheme {
                val appViewModel: OpenbotViewModel = viewModel(factory = viewModelFactory)
                OpenbotApp(viewModel = appViewModel)
            }
        }
    }
}
