package ru.catyq.app

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.json.*

internal fun balanceStatus(
    difference: Long?,
    cash: Boolean,
    preview: Boolean,
    recorded: Boolean = false,
): String =
    when {
        difference == null && recorded -> "Остаток записан"
        difference == null -> if (preview) "Это первый остаток" else "Ещё не сверяли"
        difference == 0L -> "Остатки совпадают"
        else ->
            (if (cash) "Наличных" else "В банке") +
                " на " +
                money(kotlin.math.abs(difference)) +
                if (difference < 0) " меньше" else " больше"
    }

@Composable
internal fun SheetForm.BalanceStatus(row: JSONObject, preview: Boolean = false) {
    val key = row.text("id")
    val difference = if (row.isNull("difference")) null else row.getLong("difference")
    val checked = row.text("checked")
    val cash = accounts.any { it.text("id") == key && it.text("kind") == "cash" }
    val palette = MaterialTheme.colorScheme
    val color =
        when {
            difference == null -> palette.onSurfaceVariant
            difference < 0 -> palette.onErrorContainer
            difference > 0 -> palette.primary
            palette.surface.luminance() < .5f -> Color(0xff82dbc2)
            else -> Color(0xff047464)
        }
    Column(Modifier.fillMaxWidth().padding(vertical = 9.dp)) {
        if (!preview) {
            Text(names[key] ?: "Счёт", fontWeight = FontWeight.SemiBold)
            Caption(
                if (row.isNull("balance")) "Остаток не указан"
                else "По записям · " + amount(row.getLong("balance"))
            )
        }
        Text(
            balanceStatus(difference, cash, preview, checked.isNotBlank()),
            color = color,
            fontWeight = FontWeight.Bold,
        )
        if (checked.isNotBlank()) {
            val label = if (difference == null) "Первый остаток" else "Сверка"
            Caption("$label · ${dateLabel(checked)} ${checked.take(4)}")
        }
    }
    HorizontalDivider()
}

@Composable
internal fun SheetForm.Reconcile() {
    var saved by remember { mutableStateOf(false) }
    if (saved) {
        Caption("Остатки сохранены")
        LaunchedEffect(dashboard.optLong("version")) {
            if (dashboard.optLong("version") != vm.editingVersion)
                open("Сверка месяца", dashboard.getJSONObject("plan"))
        }
        return
    }
    val date =
        value("checkDate", record.text("checkDate").ifBlank { dashboard.text("server_date") })
    TextEntry("checkDate", "Дата сверки", date)
    Caption("Пустые поля оставят счета без изменений")
    Caption(
        "Введите полные остатки из банка и сумму наличных на эту дату. Резерв уже входит в остатки. Если сравнивать пока не с чем, Catyq запомнит первый остаток для следующей сверки."
    )
    accounts.forEach { TextEntry("sum." + it.text("id"), it.text("name") + " ₽", "", true) }
    val reserve = book.optLong("reserve").toBigDecimal().movePointLeft(2).toPlainString()
    TextEntry("reserve", "Оставить в резерве ₽", reserve, true)
    Line("По целям", amount(dashboard.optLong("allocated")))
    fun changes(): JSONObject {
        val list = JSONArray()
        accounts.forEach {
            val key = it.text("id")
            val prefix = "included.$date.$key."
            if (value("sum.$key").isNotBlank())
                list.put(
                    obj(
                        "id" to key,
                        "amount" to kopecks("sum.$key"),
                        "included" to
                            JSONObject(
                                values
                                    .filterKeys { it.startsWith(prefix) }
                                    .mapKeys { it.key.removePrefix(prefix) }
                                    .mapValues { it.value.toBoolean() }
                            ),
                    )
                )
        }
        val nextReserve = parse(value("reserve", reserve).ifBlank { reserve })
        require(list.length() > 0 || nextReserve != book.optLong("reserve")) {
            "Введите остаток хотя бы одного счёта или измените резерв"
        }
        return obj("date" to date, "accounts" to list, "reserve" to nextReserve)
    }
    BudgetReview(vm, "reconcile/preview", values.toMap(), ::changes) { result ->
        result.list("reviews").forEach { review ->
            val key = review.text("id")
            Section(names[key].orEmpty())
            review.list("rows").forEach { t ->
                val included = t.optBoolean("included")
                Line(
                    t.text("name"),
                    amount(t.optLong("amount")),
                    if (included) "Входит в остаток" else "После сверки",
                ) {
                    values["included.$date.$key." + t.text("id")] = (!included).toString()
                }
            }
            if (!review.isNull("calculated"))
                Line("По записям на момент сверки", amount(review.getLong("calculated")))
            BalanceStatus(review, preview = true)
        }
        Section("После сверки")
        result.list("balances").forEach { a ->
            Line(
                names[a.text("id")].orEmpty(),
                if (a.isNull("balance")) "Остаток не указан" else amount(a.getLong("balance")),
            )
        }
        Action("Подтвердить сверку") {
            vm.save("reconcile", changes()) {
                if (record.optBoolean("fromMonthReview")) saved = true else close()
            }
        }
    }
}
