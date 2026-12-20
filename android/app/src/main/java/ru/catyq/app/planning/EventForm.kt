package ru.catyq.app

import androidx.compose.runtime.*
import kotlinx.coroutines.*
import org.json.*

@Composable
internal fun SheetForm.Event() {
    val kind = record.text("kind").ifBlank { "event" }
    val cat = record.text("category").ifBlank { "Топливо" }
    TextEntry("name", "Название")
    TextEntry("date", "Дата ГГГГ-ММ-ДД", iso)
    var calc by remember { mutableStateOf(!record.isNull("trip")) }
    var both by remember {
        mutableStateOf(record.optJSONObject("trip")?.optBoolean("both") ?: false)
    }
    TextEntry("merchant", "Описание для сверки")
    if (kind == "event") Line("Калькулятор", if (calc) "Вкл" else "Выкл") { calc = !calc }
    if (calc) {
        AmountEntry("km100", "Расстояние, км")
        AmountEntry("liters100", "Литров на 100 км")
        AmountEntry("price", "Цена литра ₽")
        AmountEntry("extra", "Прочие расходы ₽")
        Line("Туда и обратно", if (both) "Да" else "Нет") { both = !both }
    } else AmountEntry("amount", "Сумма ₽")
    if (kind == "event") {
        TextEntry("category", "Категория", cat)
        AmountEntry("cover", "Покрытие из лимита ₽")
        OptionPicker("goal", goals, record.text("goal"))
        if (goal.isNotEmpty()) AmountEntry("funded", "Из цели ₽")
    }
    val included = value("included", (record.text("status") == "included").toString()).toBoolean()
    if (kind != "event")
        Line(
            if (kind == "income") "Уже входит в остаток" else "Уже оплачено до начала учёта",
            if (included) "Да" else "Нет",
        ) {
            values["included"] = (!included).toString()
        }
    fun make(): JSONObject {
        val trip =
            if (calc)
                obj(
                    "km100" to kopecks("km100"),
                    "liters100" to kopecks("liters100"),
                    "price" to kopecks("price"),
                    "extra" to kopecks("extra"),
                    "both" to both,
                )
            else JSONObject.NULL
        return data()
            .put("trip", trip)
            .put(
                "status",
                if (included) "included"
                else if (record.text("status") == "included") "open" else record.text("status"),
            )
            .put("merchant", value("merchant", record.text("merchant")))
            .put("kind", kind)
            .put("category", value("category", cat))
            .put("name", value("name", record.text("name")))
            .put("date", nullable(value("date", iso)))
            .put("amount", kopecks("amount"))
            .put("cover", kopecks("cover"))
            .put("goal", goal)
            .put("funded", if (goal.isEmpty()) 0L else kopecks("funded"))
    }
    var preview by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(values.toMap(), calc, both) {
        preview = null
        delay(350)
        runCatching { vm.preview(make()) }.onSuccess { preview = it }
    }
    preview?.let { p ->
        Line("После изменения", amount(p.optLong("free")))
        DayPreview(p)
        if (calc)
            Line(
                "Поездка",
                amount(
                    p.list("items")
                        .firstOrNull { it.text("id") == id.ifEmpty { "preview" } }
                        ?.optLong("amount") ?: 0
                ),
            )
    }
    val path = if (id.isEmpty()) "events" else "events/$id"
    SaveAction(path) { make() }
    if (
        id.isNotEmpty() &&
            (record.optLong("left") > 0 || kind == "income" && record.optBoolean("overdue"))
    ) {
        TextEntry("move", "Новая дата в другом месяце", "")
        if (value("move").isNotBlank())
            Action("Перенести остаток") {
                vm.save("plan-items/$id/move", obj("date" to value("move")), close)
            }
        Action(if (kind == "income") "Подтвердить получение" else "Создать оплату") {
            open(
                "Операция",
                obj(
                    "item" to id,
                    "account" to account,
                    "amount" to record.optLong("amount") - record.optLong("fact"),
                    "date" to today,
                    "category" to cat.ifEmpty { record.text("name") },
                    "name" to record.text("name"),
                    "kind" to if (kind == "income") "income" else "expense",
                ),
            )
        }
        Action("Закрыть по факту") { vm.save(path, data().put("status", "closed"), close) }
    }
}
