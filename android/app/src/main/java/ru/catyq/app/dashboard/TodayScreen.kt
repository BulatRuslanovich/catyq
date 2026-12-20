package ru.catyq.app

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.unit.*

@Composable
internal fun TodayScreen(
    state: DashboardState,
    vm: Model,
    open: Open,
    navigate: (Int) -> Unit,
    pick: () -> Unit,
) {
    val d = requireNotNull(state.dashboard)
    val book = d.book
    val current = d.serverDate.orEmpty().take(7)
    if (d.month == current && !state.plan.optBoolean("closed")) {
        Line("Как вести бюджет", "Шаги и расчёт") { open("Как вести бюджет", obj()) }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
            TextButton({ open("Мой резерв", obj()) }) { Text("Резерв") }
            TextButton({ open("Ближайшая зарплата", obj()) }) { Text("Зарплата") }
            TextButton({ open("Мои платежи", obj()) }) { Text("Платежи") }
        }
    }
    DaySummary(d, vm, open, navigate)
    MonthlySummary(state, open)
    TextButton(pick, Modifier.fillMaxWidth()) {
        Text(if (book.partial) "Выписка · неполное покрытие счетов" else "Загрузить выписку")
    }
    Spacer(Modifier.height(16.dp))
}
