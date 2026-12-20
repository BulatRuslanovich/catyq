package ru.catyq.app

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.CancellationException

internal const val BALANCE_HISTORY = "История остатков и резерва"

@Composable
internal fun BalanceHistory(vm: Model) {
    var items by remember { mutableStateOf(emptyList<ApiContract.BalanceEvent>()) }
    var cursor by remember { mutableStateOf<Long?>(null) }
    var loading by remember { mutableStateOf(true) }
    var failed by remember { mutableStateOf(false) }
    if (loading) {
        LaunchedEffect(Unit) {
            try {
                val page = vm.balanceHistory(cursor)
                items = items + page.items
                cursor = page.next
                failed = false
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                failed = true
            }
            loading = false
        }
    }

    Caption("Все месяцы · Суммы до и после изменения в бюджете")
    val time = remember {
        DateTimeFormatter.ofPattern("d MMMM yyyy, HH:mm", ru).withZone(ZoneId.systemDefault())
    }
    for (event in items) {
        Column(Modifier.fillMaxWidth().padding(vertical = 14.dp)) {
            Caption(time.format(Instant.parse(event.created)) + " · № " + event.version)
            Text(event.reason, fontWeight = FontWeight.Bold)
            for (change in event.amounts) {
                Spacer(Modifier.height(8.dp))
                Caption(change.label)
                val before = change.from?.let { amount(it) } ?: "Неизвестно"
                val after = change.to?.let { amount(it) } ?: "Неизвестно"
                Text("$before → $after")
            }
        }
        HorizontalDivider()
    }
    when {
        loading -> LinearProgressIndicator(Modifier.fillMaxWidth())
        failed -> {
            Caption("Не удалось загрузить историю.")
            Action("Повторить") { loading = true }
        }
        cursor != null -> Action("Показать более ранние изменения") { loading = true }
        items.isEmpty() -> Text("Остатки и резерв ещё не менялись.")
    }
}
