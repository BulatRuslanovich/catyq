package ru.catyq.app

import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.unit.*
import androidx.navigation.compose.*
import kotlinx.coroutines.*
import org.json.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun BudgetNavigation(
    current: DashboardState,
    vm: Model,
    art: Boolean,
    busy: Boolean,
    error: String,
) {
    val d = current.raw
    val private = LocalPrivacy.current
    val palette = MaterialTheme.colorScheme
    val uri by vm.file.collectAsState()
    val previewBatch by vm.batch.collectAsState()
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val page = entry?.destination?.route?.toIntOrNull() ?: 0
    var sheet by remember { mutableStateOf("") }
    var record by remember { mutableStateOf(obj()) }
    fun open(s: String, r: JSONObject = obj()) {
        vm.editingVersion = vm.state.value?.dashboard?.version
        record = r
        sheet = s
        vm.error.value = ""
    }
    LaunchedEffect(sheet) {
        while (isActive && sheet.isEmpty()) {
            delay(60000)
            vm.resume()
        }
    }
    LaunchedEffect(uri, previewBatch) {
        if ((uri != null || previewBatch != null) && sheet != "Выписка") open("Выписка")
    }
    val pick =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) {
            vm.autoFile = false
            vm.file.value = it
        }
    fun navigate(index: Int) {
        nav.navigate(index.toString()) {
            popUpTo("0") { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }
    val chooseFile = {
        pick.launch(
            arrayOf(
                "application/pdf",
                "text/csv",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        )
    }
    Scaffold(bottomBar = { TabBar(page, ::navigate) }) { padding ->
        Column(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            DashboardHeader(page, requireNotNull(current.dashboard), vm, ::open, chooseFile)
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (error.isNotBlank()) Text(error)
            NavHost(nav, "0") {
                for (i in titles.indices) composable(i.toString()) {
                    Screen(i, current, vm, art, ::open, ::navigate, chooseFile)
                }
            }
        }
    }
    if (sheet.isNotBlank()) {
        val close = {
            vm.autoFile = false
            vm.editingVersion = null
            sheet = ""
            vm.file.value = null
            vm.batch.value = null
            vm.vault.remove("import")
            vm.error.value = ""
        }
        ModalBottomSheet(
            onDismissRequest = close,
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = palette.surface,
        ) {
            Column(
                Modifier.imePadding()
                    .verticalScroll(key(sheet) { rememberScrollState() })
                    .padding(horizontal = 20.dp)
            ) {
                Heading(sheet, size = 24)
                if (private && sheet != "Маскот")
                    Action("Показать суммы") { vm.setting("private", false) }
                else key(sheet, record) { Sheet(sheet, record, d, vm, art, ::open, close) }
                if (error.isNotBlank()) Text(error)
                if (busy) LinearProgressIndicator()
                Spacer(Modifier.height(32.dp))
            }
        }
    }
}
