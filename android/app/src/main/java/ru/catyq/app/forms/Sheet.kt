package ru.catyq.app

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.unit.*
import java.time.*
import org.json.*

internal const val UNDO = "Отменить последнее действие"

@Composable
private fun UndoDetails(info: ApiContract.Undo, confirm: () -> Unit) {
    val time = Instant.parse(info.created).atZone(ZoneId.systemDefault())
    Caption(time.format(java.time.format.DateTimeFormatter.ofPattern("d MMMM yyyy, HH:mm", ru)))
    Section(info.description)
    info.month?.let {
        Caption(
            YearMonth.parse(it)
                .format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy", ru))
        )
    }
    val op = info.operation
    if (op != null) {
        Line(
            op.name.ifBlank { "Операция" },
            amount(op.amount),
            dateLabel(op.date) + " " + op.date.take(4),
        )
    } else if (info.transactions > 0) {
        Caption("Затронуто операций — ${info.transactions}")
    }
    if (info.amounts.isNotEmpty()) Section("Суммы на момент изменения")
    for (change in info.amounts) {
        Caption(change.label)
        val before = change.from?.let { amount(it) } ?: "Неизвестно"
        val after = change.to?.let { amount(it) } ?: "Неизвестно"
        Text("$before → $after", modifier = Modifier.padding(bottom = 10.dp))
    }
    Caption("Изменения затронут все устройства. Отменить можно только один шаг.")
    Action("Подтвердить отмену", confirm)
}

@Composable
internal fun Sheet(
    s: String,
    r: JSONObject,
    d: JSONObject,
    vm: Model,
    art: Boolean,
    open: Open,
    close: () -> Unit,
) {
    val values = remember { mutableStateMapOf<String, String>() }
    val form = SheetForm(s, r, d, vm, art, open, close, values)
    when (s) {
        BALANCE_HISTORY -> key(d.optLong("version")) { BalanceHistory(vm) }
        UNDO -> {
            val state by vm.state.collectAsState()
            val current = state?.dashboard
            val info = current?.undo
            if (
                info == null ||
                    current.version != r.optLong("version") ||
                    current.version != vm.editingVersion
            )
                Caption("Бюджет изменился. Откройте отмену заново.")
            else UndoDetails(info) { vm.save("undo", obj(), close) }
        }
        "Как вести бюджет",
        "Мой резерв",
        "Ближайшая зарплата",
        "Мои платежи",
        "Новый платёж",
        "Досрочное погашение",
        "Расход из резерва" -> BudgetBasics(s, r, d, vm, open, close)
        "Уведомления" -> form.Notifications()
        "Сверка счетов" -> form.Reconcile()
        "Сверка месяца" -> form.MonthReview()
        "Правила" -> form.Rules()
        "История импорта" -> form.ImportHistory()
        "Шаблон",
        "Бюджет" -> form.Budget()
        "Расчёт",
        "Отчёты" -> form.Reports()
        "Маскот" -> form.Gallery()
        "Операция" -> form.Transaction()
        "Категоризация" -> form.Categorize()
        "Событие" -> form.Event()
        "Счёт" -> form.Account()
        "Цель" -> form.Goal()
        "Прогноз капитала" -> CapitalForecast(d)
        "Автокредит" -> form.Loan()
        "Выписка" -> form.ImportStatement()
        "Переводы" -> {
            val transfers = d.list("rows").filter { it.text("kind") == "transfer" }
            if (transfers.isEmpty()) Caption("За этот месяц переводов нет")
            transfers.forEach { t ->
                Line(
                    t.text("name").ifBlank { "Перевод" },
                    amount(t.getLong("amount")),
                    dateLabel(t.text("date")),
                ) {
                    open("Операция", t)
                }
            }
        }
        "Категория" ->
            d.list("rows")
                .filter { it.text("category") == r.text("name") }
                .forEach { t ->
                    Line(t.text("name"), amount(t.optLong("amount"))) { open("Операция", t) }
                }
        "По дням" ->
            d.list("flow").forEach { t ->
                Line(
                    dateLabel(t.text("date")),
                    if (t.isNull("balance")) "Неизвестно"
                    else amount(t.optLong("projected_balance", t.optLong("balance"))),
                    "Списания " +
                        amount(t.optLong("out")) +
                        " · Поступления " +
                        amount(t.optLong("income")) +
                        (if (t.has("spending")) " · Лимит " + amount(t.getLong("spending")) else ""),
                )
            }
    }
}
