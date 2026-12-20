package ru.catyq.app

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.focus.focusRequester
import kotlinx.coroutines.*
import org.json.*

@Composable
internal fun SheetForm.Transaction() {
    val kind = record.text("kind").ifBlank { "expense" }
    val cat = record.text("category").ifBlank { "Продукты" }
    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(Unit) {
        delay(280)
        focus.requestFocus()
    }
    OutlinedTextField(
        value("amount", price),
        { values["amount"] = it },
        label = { Text("Сумма ₽") },
        keyboardOptions =
            androidx.compose.foundation.text.KeyboardOptions(
                keyboardType = androidx.compose.ui.text.input.KeyboardType.Decimal
            ),
        modifier = Modifier.fillMaxWidth().focusRequester(focus),
    )
    Choices(
        dashboard.list("categories").map { it.text("name") } + listOf("Быт", "Прочее"),
        value("category", cat),
    ) {
        values["category"] = it
    }
    val type = value("kind", kind)
    val incoming = record.optBoolean("incoming") || record.optLong("amount") > 0
    if (
        id.isNotEmpty() &&
            kind == "expense" &&
            dashboard.text("month") == dashboard.text("server_date").take(7) &&
            !dashboard.getJSONObject("plan").optBoolean("closed")
    ) {
        if (record.optBoolean("from_reserve"))
            Line("Отменить списание из резерва") { open("Расход из резерва", obj("undo" to id)) }
        else if (
            dashboard.optLong("reserve") > 0 &&
                record.text("item").isBlank() &&
                record.text("goal").isBlank() &&
                record.list("parts").isEmpty()
        )
            Line("Оплатить из резерва") { open("Расход из резерва", obj("existing" to id)) }
    }
    val linked =
        value("item", record.text("item")).isNotEmpty() &&
            type in listOf("expense", "income") &&
            value("first").isEmpty() &&
            record.list("parts").isEmpty()
    val finalPayment = value("final", record.optBoolean("final_payment").toString()).toBoolean()
    if (linked)
        Line("Закрыть по факту", if (finalPayment) "Да" else "Нет") {
            values["final"] = (!finalPayment).toString()
        }
    val included = value("included").toBoolean()
    if (
        id.isEmpty() &&
            accounts.any {
                it.text("id") == value("account", account) &&
                    it.text("checked") == value("date", iso)
            }
    )
        Line("Уже входит в остаток", if (included) "Да" else "Нет") {
            values["included"] = (!included).toString()
        }
    SaveAction(if (id.isBlank()) "transactions" else "transactions/$id") {
        val sum = parse(value("amount", price))
        require(sum > 0)
        data()
            .put("kind", type)
            .put("final_payment", linked && finalPayment)
            .apply { if (id.isEmpty()) put("after_check", !included) }
            .put("date", value("date", iso))
            .put(
                "amount",
                if (
                    type == "income" ||
                        type == "unknown" ||
                        type == "refund" ||
                        type == "transfer" && incoming
                )
                    sum
                else -sum,
            )
            .put("account", value("account", account))
            .put("name", value("name", record.text("name")).ifBlank { value("category", cat) })
            .put(
                "item",
                if (type == "expense" || type == "income") value("item", record.text("item"))
                else "",
            )
            .put("goal", goal)
            .put("funded", if (goal.isEmpty() || type != "expense") 0L else kopecks("funded"))
            .put("note", value("note", record.text("note")))
            .put("original", value("original", record.text("original")))
            .apply {
                if (type == "expense" && value("first").isNotEmpty()) {
                    val first = kopecks("first")
                    require(first in 1 until sum && value("second").isNotBlank())
                    put(
                        "parts",
                        JSONArray()
                            .put(
                                obj(
                                    "amount" to first,
                                    "category" to value("category", cat),
                                    "item" to value("item", record.text("item")),
                                )
                            )
                            .put(obj("amount" to sum - first, "category" to value("second"))),
                    )
                }
            }
            .put("peer", if (type == "transfer") value("peer", record.text("peer")) else "")
            .put("category", value("category", cat))
    }
    OptionPicker(
        "kind",
        mapOf(
            "expense" to "Расход",
            "income" to "Доход",
            "transfer" to "Перевод",
            "refund" to "Возврат",
        ),
        kind,
    )
    if (type == "transfer") Caption(if (incoming) "Куда пришли" else "Откуда перевели")
    OptionPicker("account", names, account)
    if (type == "transfer") {
        Caption(if (incoming) "Откуда перевели" else "Куда перевели")
        OptionPicker("peer", names, record.text("peer"))
        Caption("Свой перевод меняет остатки двух счетов. Резерв остаётся прежним.")
    }
    TextEntry("date", "Дата ГГГГ-ММ-ДД", iso)
    TextEntry("name", "Описание")
    TextEntry("category", "Категория", cat)
    if (type == "expense") {
        OptionPicker("goal", goals, record.text("goal"))
        if (goal.isNotEmpty()) AmountEntry("funded", "Из цели ₽")
        TextEntry("note", "Комментарий")
        if (goal.isEmpty()) {
            TextEntry("first", "Разделить чек, первая часть ₽", "", true)
            if (value("first").isNotEmpty()) TextEntry("second", "Категория остатка", "")
        }
    }
    if (type == "refund")
        OptionPicker(
            "original",
            dashboard
                .list("rows")
                .filter { it.text("kind") == "expense" }
                .associate {
                    it.text("id") to
                        it.text("name") +
                            " " +
                            money(it.optLong("amount")) +
                            " " +
                            it.text("id").take(4)
                },
            record.text("original"),
        )
    if (type == "expense" || type == "income")
        OptionPicker(
            "item",
            mapOf("" to "Без привязки") +
                dashboard
                    .list("items")
                    .filter { (it.text("kind") == "income") == (type == "income") }
                    .associate { it.text("id") to it.text("name") },
            record.text("item"),
        )
    if (id.isNotEmpty() && type == "unknown")
        Caption("Выберите Доход, чтобы связать поступление с планом")
    if (id.isNotEmpty())
        Action("Повторить") {
            open(
                "Операция",
                obj(
                    "amount" to record.optLong("amount"),
                    "peer" to record.text("peer"),
                    "kind" to kind,
                    "account" to account,
                    "category" to cat,
                    "date" to today,
                ),
            )
        }
    if (id.isNotEmpty()) {
        var confirmDelete by remember(id) { mutableStateOf(false) }
        TextButton(onClick = { confirmDelete = true }) { Text("Удалить операцию") }
        if (confirmDelete)
            AlertDialog(
                onDismissRequest = { confirmDelete = false },
                title = { Text("Удалить операцию?") },
                text = { Text(record.text("name") + " · " + amount(record.optLong("amount"))) },
                confirmButton = {
                    TextButton(
                        onClick = {
                            confirmDelete = false
                            vm.removeTransaction(id, close)
                        }
                    ) {
                        Text("Удалить")
                    }
                },
                dismissButton = {
                    TextButton(onClick = { confirmDelete = false }) { Text("Отмена") }
                },
            )
    }
}
