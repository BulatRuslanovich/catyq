package ru.catyq.app

import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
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
    var selectedDay by rememberSaveable { mutableStateOf("") }
    fun selectDay(date: String) {
        selectedDay = date
        if (date.isNotEmpty() && !date.startsWith(d.text("month"))) vm.selectMonth(date.take(7))
        if (page != 2) navigate(2)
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
        Column(Modifier.padding(padding)) {
            DashboardHeader(page, requireNotNull(current.dashboard), vm, ::open, art, chooseFile)
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (error.isNotBlank()) Text(error)
            NavHost(nav, "0") {
                for (i in titles.indices) composable(i.toString()) {
                    Screen(
                        i,
                        current,
                        vm,
                        art,
                        ::open,
                        ::navigate,
                        selectedDay.takeIf { it.startsWith(d.text("month")) }.orEmpty(),
                        ::selectDay,
                        chooseFile,
                    )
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
            shape =
                androidx.compose.foundation.shape.RoundedCornerShape(
                    topStart = if (LocalManga.current) 4.dp else 16.dp,
                    topEnd = if (LocalManga.current) 4.dp else 16.dp,
                ),
            dragHandle = null,
        ) {
            Column(
                Modifier.imePadding()
                    .verticalScroll(key(sheet) { rememberScrollState() })
                    .padding(horizontal = 20.dp)
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (LocalManga.current)
                        Spacer(
                            Modifier.padding(end = 12.dp)
                                .size(5.dp, 21.dp)
                                .background(palette.secondary)
                        )
                    Heading(
                        if (sheet == "Маскот") "Реакции маскота" else sheet,
                        Modifier.weight(1f),
                        size = 23,
                    )
                    IconButton(
                        onClick = close,
                        shape = controlShape(),
                        colors =
                            IconButtonDefaults.filledIconButtonColors(
                                containerColor = palette.surfaceVariant,
                                contentColor = palette.onSurface,
                            ),
                    ) {
                        Icon(
                            androidx.compose.ui.res.painterResource(R.drawable.close),
                            "Закрыть",
                            Modifier.size(20.dp),
                        )
                    }
                }
                HorizontalDivider()
                Spacer(Modifier.height(12.dp))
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
