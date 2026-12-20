package ru.catyq.app

import androidx.compose.runtime.*
import java.time.*
import org.json.*

@Composable
internal fun Setup(d: JSONObject, vm: Model) {
    var quick by remember { mutableStateOf(true) }
    Heading(if (quick) "Сколько денег сейчас?" else "Первый месяц")
    var quickSavings by remember { mutableStateOf("") }
    var t by remember { mutableStateOf("") }
    var s by remember { mutableStateOf("") }
    var capital by remember { mutableStateOf("") }
    var cash by remember { mutableStateOf("") }
    var reserve by remember { mutableStateOf("") }
    var partial by remember { mutableStateOf(false) }
    val plan = d.getJSONObject("plan")
    val form = remember { mutableStateMapOf<String, String>() }
    val start = if (quick) d.text("today") else form["start"] ?: d.text("today")
    val zone = if (quick) "Europe/Moscow" else form["zone"] ?: "Europe/Moscow"
    if (quick) {
        Caption(
            "Введите полные остатки на сегодня, ${dateLabel(d.text("today"))} по Москве. Если зарплата уже в них, ещё раз её добавлять не нужно."
        )
        Field("Основная карта ₽", t, true) { t = it }
        Field("Накопительный счёт ₽", quickSavings, true) { quickSavings = it }
        Field("Оставить в резерве ₽", reserve, true) { reserve = it }
        Caption(
            "На накопительном 80 000 ₽, из них отложено 50 000 ₽? Введите 80 000 на счёте и 50 000 в резерве. Позже можно разделить резерв на подушку, покупки и другие цели."
        )
    } else {
        Caption("Введите фактические остатки. Оставьте неизвестные суммы пустыми.")
        Line("Только основная карта", if (partial) "Да" else "Нет") { partial = !partial }
        Field("Основная карта ₽", t, true) { t = it }
        if (!partial) Field("Вторая карта ₽", s, true) { s = it }
        Field("Накопительный счёт ₽", capital, true) { capital = it }
        Field("Наличные ₽", cash, true) { cash = it }
        Field("Оставить в резерве ₽", reserve, true) { reserve = it }
        Caption("Эту сумму Catyq исключит из бюджета на повседневные расходы.")
        Field("Дата сверки ГГГГ-ММ-ДД", start) { form["start"] = it }
        Field("Часовой пояс", zone) { form["zone"] = it }
        var edit by remember { mutableStateOf(true) }
        Line("Шаблон месяца", if (edit) "Свернуть" else "Изменить") { edit = !edit }
        @Composable
        fun input(k: String, title: String, cents: Long) {
            if (edit)
                Field(
                    title + " ₽",
                    form[k] ?: cents.toBigDecimal().movePointLeft(2).toPlainString(),
                    true,
                ) {
                    form[k] = it
                }
            else
                Line(title, amount(form[k]?.let { runCatching { parse(it) }.getOrNull() } ?: cents))
        }
        plan.list("items").forEach { i ->
            val k = i.text("id")
            input(k, i.text("name"), i.optLong("amount"))
            if (edit)
                Field("Дата ГГГГ-ММ-ДД", form["date" + k] ?: i.text("date")) {
                    form["date" + k] = it
                }
            if (edit)
                Line(
                    if (i.text("kind") == "income") "Уже входит в остаток"
                    else "Уже оплачено до начала учёта",
                    if (form["done" + k] == "yes") "Да" else "Нет",
                ) {
                    form["done" + k] = if (form["done" + k] == "yes") "no" else "yes"
                }
        }
        Caption("Остатки лимитов до конца месяца")
        val limits = plan.getJSONObject("limits")
        limits.keys().forEach { k -> input(k, k, limits.getLong(k)) }
        if (edit && !start.endsWith("-01")) {
            Caption("Лимиты на полный месяц. Пустое поле повторяет сумму первого месяца.")
            limits.keys().forEach { k ->
                Field(k + " на месяц ₽", form["full." + k].orEmpty(), true) {
                    form["full." + k] = it
                }
            }
        }
        input("target", "Накопления", plan.optLong("target"))
    }
    fun setup(): JSONObject {
        LocalDate.parse(start)
        val limits = plan.getJSONObject("limits")
        val schedule = JSONObject(plan.toString())
        if (quick) {
            val balance = parse(t)
            val card =
                obj(
                    "id" to "t",
                    "name" to "Основная карта",
                    "kind" to "card",
                    "date" to start,
                    "opening" to balance,
                    "checked" to start,
                    "bank_balance" to balance,
                )
            val accounts = JSONArray().put(card)
            val locked = parse(reserve.ifBlank { "0" })
            if (quickSavings.isNotBlank()) {
                val saving = parse(quickSavings)
                accounts.put(
                    obj(
                        "id" to "save",
                        "name" to "Накопительный счёт",
                        "kind" to "saving",
                        "date" to start,
                        "opening" to saving,
                        "checked" to start,
                        "bank_balance" to saving,
                    )
                )
            }
            return obj(
                "start" to start,
                "zone" to zone,
                "accounts" to accounts,
                "reserve" to locked,
                "reserve_account" to if (locked > 0 && quickSavings.isNotBlank()) "save" else "",
                "partial" to false,
                "schedules" to schedule,
                "first_plan" to JSONObject(schedule.toString()).put("limits_since", start),
            )
        }
        schedule.list("items").forEach { i ->
            val k = i.text("id")
            form[k]?.let { i.put("amount", parse(it.ifBlank { "0" })) }
            form["date" + k]?.let {
                i.put("date", if (it.isBlank()) JSONObject.NULL else LocalDate.parse(it).toString())
            }
        }
        form["target"]?.let { schedule.put("target", parse(it.ifBlank { "0" })) }
        limits.keys().forEach { k ->
            form[k]?.let { schedule.getJSONObject("limits").put(k, parse(it.ifBlank { "0" })) }
        }
        fun account(id: String, name: String, v: String) =
            obj(
                "id" to id,
                "name" to name,
                "date" to start,
                "checked" to start.takeIf { v.isNotBlank() },
                "bank_balance" to v.takeIf { it.isNotBlank() }?.let(::parse),
                "opening" to v.takeIf { it.isNotBlank() }?.let(::parse),
                "kind" to
                    when (id) {
                        "save" -> "saving"
                        "cash" -> "cash"
                        else -> "card"
                    },
            )
        val a =
            JSONArray()
                .put(account("t", "Основная карта", t))
                .put(account("save", "Накопительный счёт", capital))
        if (!partial) a.put(account("s", "Вторая карта", s))
        a.put(account("cash", "Наличные", cash))
        val initial = JSONObject(schedule.toString()).put("limits_since", start)
        limits.keys().forEach { k ->
            form["full." + k]
                ?.takeIf { it.isNotBlank() }
                ?.let { schedule.getJSONObject("limits").put(k, parse(it)) }
        }
        initial.list("items").forEach { i ->
            if (form["done" + i.text("id")] == "yes") i.put("status", "included")
        }
        return obj(
            "start" to start,
            "zone" to zone,
            "accounts" to a,
            "reserve" to parse(reserve.ifBlank { "0" }),
            "partial" to partial,
            "first_plan" to initial,
            "schedules" to schedule,
        )
    }
    BudgetReview(
        vm,
        "setup/preview",
        listOf(quick, start, form.toMap(), partial, t, s, cash, capital, reserve, quickSavings),
        ::setup,
        quick = quick,
    ) { review ->
        val accounts = setup().list("accounts")
        if (!quick)
            review.list("balances").forEachIndexed { index, b ->
                Line(
                    accounts[index].text("name"),
                    if (b.isNull("balance")) "Неизвестно" else amount(b.getLong("balance")),
                )
            }
        Action("Создать бюджет") { vm.save("setup", setup()) }
    }
    Line(
        if (quick) "Подробная настройка" else "Быстрый старт",
        sub =
            if (quick) "Другие счета, зарплата, платежи и часовой пояс" else "Начать с одной карты",
    ) {
        quick = !quick
        vm.error.value = ""
    }
}
