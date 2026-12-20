package ru.catyq.app

import androidx.compose.runtime.*
import org.json.JSONArray
import org.json.JSONObject

@Composable
internal fun BudgetBasics(
    s: String,
    r: JSONObject,
    d: JSONObject,
    vm: Model,
    open: Open,
    close: () -> Unit,
) {
    val book = d.getJSONObject("book")
    val accounts = book.list("accounts")
    val savings = accounts.filter { it.text("kind") == "saving" }
    val card =
        accounts
            .filter { it.text("kind") == "card" }
            .let { cards ->
                cards.find { it.text("id") == book.optJSONObject("preferences")?.text("favorite") }
                    ?: cards.firstOrNull()
            }
    val source = book.text("reserve_account")
    val reserve = d.optLong("reserve")
    val today = d.text("server_date")
    val q = d.optJSONObject("day_budget")
    val salary = d.text("salary")
    val items = d.list("items")
    val values = remember { mutableStateMapOf<String, String>() }
    fun value(k: String, initial: String = "") = values[k] ?: initial
    @Composable
    fun field(k: String, title: String, initial: String = "", decimal: Boolean = false) {
        Field(title, value(k, initial), decimal) { values[k] = it }
    }
    @Composable
    fun choose(k: String, options: Map<String, String>, initial: String = "") {
        Choices(options.values.toList(), options[value(k, initial)].orEmpty()) { name ->
            values[k] = options.keys.first { options[it] == name }
        }
    }
    fun bill() = open("Новый платёж", obj())
    fun prepay() = open("Досрочное погашение", obj())
    fun sync() = open("Сверка счетов", obj())
    if (s == "Как вести бюджет") {
        Section("1. Сколько денег сейчас?")
        Caption(
            "Сверьте с банком полные остатки карты и накопительного. Если зарплата уже в них, ещё раз её добавлять не нужно."
        )
        Line("Сверить счета", amount(d.optLong("total")), click = ::sync)
        Section("2. Сколько денег отложено?")
        Caption(
            "В резерве можно держать подушку, копить на покупку или досрочное погашение. Эту сумму исключим из дневного бюджета один раз."
        )
        Line("Мой резерв", amount(reserve)) { open("Мой резерв", obj()) }
        Section("3. Когда ждать зарплату?")
        Caption("Считаем на дни до выплаты. Саму зарплату пока не прибавляем.")
        Line("Ближайшая зарплата", if (salary.isEmpty()) "Указать" else dateLabel(salary)) {
            open("Ближайшая зарплата", obj())
        }
        Section("4. Что ещё предстоит оплатить?")
        Line("Мои платежи", amount(q?.optLong("pending") ?: 0L)) { open("Мои платежи", obj()) }
        Line("Как посчитано", q?.let { amount(it.getLong("remaining")) }.orEmpty()) {
            open("Расчёт", obj())
        }
        Section("Как учесть покупки по карте?")
        Caption(
            "Нажмите «Загрузить выписку» на главной. Выберите карту, у своих пополнений укажите «С накопительного». Покупки попадут в расходы сами."
        )
        if (card != null && savings.isNotEmpty()) {
            Caption(
                "Перевели 3 000 ₽ на карту и купили продукты на 800 ₽. На жизнь осталось на 800 ₽ меньше. Резерв тот же."
            )
            Line(
                "С накопительного на карту",
                "Вручную",
                "Если потом загрузите выписку, при совпадении выберите «Повтор».",
            ) {
                open(
                    "Операция",
                    obj(
                        "account" to card.text("id"),
                        "incoming" to true,
                        "peer" to source.ifBlank { savings.first().text("id") },
                        "kind" to "transfer",
                        "category" to "Перевод",
                        "name" to "С накопительного на карту",
                    ),
                )
            }
        }
        Line("Записать покупку", "Расход") { open("Операция", obj()) }
        return
    }
    if (s == "Мои платежи") {
        Caption(
            "Добавьте только неоплаченные счета. Платежи до зарплаты уже вычтены из дневного бюджета. После списания откройте платёж и выберите «Создать оплату» или свяжите с ним расход из выписки."
        )
        (items.filter { it.text("kind") != "income" && it.optLong("left") > 0 } +
                d.list("upcoming").filter { !it.text("date").startsWith(d.text("month")) })
            .forEach { i ->
                val date = i.text("date").ifBlank { today }
                Line(i.text("name"), amount(i.optLong("left")), dateLabel(date)) {
                    vm.visit(date.take(7), i.text("id"), open)
                }
            }
        Action("Добавить платёж", ::bill)
        Line("График автокредита") { open("Автокредит", book) }
        if (reserve > 0) Line("Досрочное погашение", "Из резерва", click = ::prepay)
        return
    }
    val pay = s == "Ближайшая зарплата"
    if (pay && salary.isNotEmpty()) {
        val next =
            items.firstOrNull {
                it.text("kind") == "income" &&
                    it.text("date") == salary &&
                    it.text("id").substringBefore("@") in listOf("salary", "advance") &&
                    it.optLong("left") > 0
            }
        Line("Открыть выплату", dateLabel(salary)) {
            vm.visit(salary.take(7), next?.text("id").orEmpty(), open)
        }
        Caption(
            "После зачисления нажмите «Подтвердить получение». Если деньги уже в выписке, свяжите с планом существующее поступление."
        )
        Line("Настроить ежемесячные выплаты") { open("Шаблон", book.getJSONObject("schedules")) }
        return
    }
    val saving = s == "Мой резерв"
    val credit = s == "Досрочное погашение"
    val withdrawal = credit || s == "Расход из резерва"
    val goals = d.list("goals")
    val newGoals = remember { mutableStateListOf<String>() }
    val reserveText = reserve.toBigDecimal().movePointLeft(2).toPlainString()
    fun goalText(g: JSONObject) =
        g.getLong("balance").toBigDecimal().movePointLeft(2).toPlainString()
    fun allocations(): JSONArray {
        val parts = JSONArray()
        for (g in goals) {
            val id = g.text("id")
            values["sum.$id"]?.let { parts.put(obj("id" to id, "balance" to parse(it))) }
        }
        for (key in newGoals) parts.put(
            obj("name" to value("name.$key"), "balance" to parse(value("new.$key")))
        )
        return parts
    }
    val undo = r.text("undo")
    val defaultAccount =
        if (saving) source
        else if (!credit && card != null) card.text("id")
        else source.ifBlank { (savings.firstOrNull() ?: accounts.first()).text("id") }
    val account = value("account", defaultAccount)
    val existing = value("existing", undo.ifEmpty { r.text("existing") })
    val included = value("included").toBoolean()
    val balance =
        d.list("balances")
            .find { it.text("id") == account && !it.isNull("balance") }
            ?.getLong("balance")
    val checked = accounts.find { it.text("id") == account }?.text("checked").orEmpty()
    val date = value("date", if (pay) "" else today)
    val canInclude = checked.isNotBlank() && checked >= date
    when {
        saving -> {
            Caption(
                "Укажите, сколько всего отложено. Это часть денег на счёте, которую мы исключим из повседневных трат."
            )
            if (savings.isEmpty())
                Line("Добавить накопительный счёт") {
                    open(
                        "Счёт",
                        obj(
                            "kind" to "saving",
                            "name" to "Накопительный счёт",
                            "current_balance" to true,
                        ),
                    )
                }
            else {
                Caption("Где лежит резерв")
                choose(
                    "account",
                    mapOf("" to "Без привязки") +
                        savings.associate { it.text("id") to it.text("name") },
                    source,
                )
            }
            if (balance != null) {
                Line("Полный остаток счёта", amount(balance))
                if (account == source) Line("Сейчас вне резерва", amount(balance - reserve))
            }
            field("amount", "Весь резерв ₽", reserveText, true)
            Section("На что отложены деньги?")
            Caption(
                "Можно оставить всю сумму без назначения или разделить её между целями. Они уже входят в резерв."
            )
            goals.forEach { g ->
                field("sum." + g.text("id"), g.text("name") + " ₽", goalText(g), true)
            }
            newGoals.toList().forEach { key ->
                key(key) {
                    field("name.$key", "Название цели")
                    field("new.$key", "На цель ₽", decimal = true)
                    Line("Убрать цель") {
                        newGoals.remove(key)
                        values.remove("name.$key")
                        values.remove("new.$key")
                    }
                }
            }
            val suggestions =
                listOf("Финансовая подушка", "На кредит").filter { name ->
                    goals.none { it.text("name") == name } &&
                        newGoals.none { value("name.$it") == name }
                }
            Choices(suggestions + "+ Своя цель", "") { name ->
                val key = java.util.UUID.randomUUID().toString()
                newGoals.add(key)
                values["name.$key"] = if (name in suggestions) name else ""
            }
            val left =
                runCatching {
                        parse(value("amount", reserveText)) -
                            goals.sumOf { parse(value("sum." + it.text("id"), goalText(it))) } -
                            newGoals.sumOf { parse(value("new.$it").ifBlank { "0" }) }
                    }
                    .getOrNull()
            if (left != null)
                Line(
                    if (left < 0) "Сверх резерва" else "Без назначения",
                    amount(kotlin.math.abs(left)),
                )
            if (reserve > 0 && values.isEmpty()) {
                Line("Расход из резерва") { open("Расход из резерва", obj()) }
                Line("Досрочное погашение", "Из резерва", click = ::prepay)
            }
            Line("Сверить остатки", click = ::sync)
        }
        withdrawal -> {
            Line("В резерве", amount(reserve))
            if (undo.isNotEmpty())
                Caption("Сумма вернётся в резерв, а списание останется обычным расходом.")
            else {
                Caption(
                    if (credit)
                        "Только уже списанный досрочный взнос. Обычный платёж останется в плане. После перерасчёта обновите долг и график в «Автокредите»."
                    else
                        "Для покупки или непредвиденных расходов. Сумма уменьшит резерв и не войдёт в повседневные траты."
                )
                if (d.optLong("allocated") > 0) {
                    Caption("Из какой части резерва")
                    choose(
                        "goal",
                        mapOf(
                            "" to
                                "Без назначения · " +
                                    amount(d.optLong("unassigned").coerceAtLeast(0))
                        ) +
                            goals
                                .filter { it.optLong("balance") > 0 }
                                .associate {
                                    it.text("id") to
                                        it.text("name") + " · " + amount(it.optLong("balance"))
                                },
                    )
                }
                val rows =
                    d.list("rows").filter {
                        it.text("kind") == "expense" &&
                            it.text("item").isBlank() &&
                            it.list("parts").isEmpty() &&
                            it.text("goal").isBlank() &&
                            it.optLong("funded") == 0L &&
                            !it.optBoolean("from_reserve") &&
                            it.text("date") <= today
                    }
                if (rows.isNotEmpty()) {
                    Caption("Есть ли списание в операциях?")
                    choose(
                        "existing",
                        mapOf("" to "Записать новое") +
                            rows
                                .mapIndexed { i, t ->
                                    t.text("id") to
                                        ("${i+1}. " +
                                            t.text("name") +
                                            " · " +
                                            amount(-t.optLong("amount")) +
                                            " · " +
                                            dateLabel(t.text("date")))
                                }
                                .toMap(),
                        r.text("existing"),
                    )
                }
                if (existing.isEmpty()) {
                    Caption("С какого счёта списал банк")
                    choose(
                        "account",
                        accounts.associate { it.text("id") to it.text("name") },
                        defaultAccount,
                    )
                    if (!credit) field("name", "На что потратили")
                    field(
                        "amount",
                        if (credit) "Досрочный взнос ₽" else "Сумма расхода ₽",
                        decimal = true,
                    )
                    field("date", "Дата списания ГГГГ-ММ-ДД", today)
                    if (canInclude)
                        Line("Уже входит в остаток", if (included) "Да" else "Нет") {
                            values["included"] = (!included).toString()
                        }
                } else Caption("Повторного списания не будет.")
            }
        }
        else -> {
            Caption(
                if (pay)
                    "Укажите только ближайшую будущую выплату на руки. Остатки до зачисления не изменятся."
                else
                    "Один платёж, например аренда или обычный взнос по кредиту. Учтём его в бюджете на период, в который он попадает."
            )
            if (!pay) field("name", "Что нужно оплатить")
            field("amount", if (pay) "Сколько придёт ₽" else "Сумма платежа ₽", decimal = true)
            field("date", "Дата ГГГГ-ММ-ДД", if (pay) "" else today)
            Line("Ежемесячные повторения", "Шаблон") {
                open("Шаблон", book.getJSONObject("schedules"))
            }
        }
    }
    val path =
        when {
            saving -> "reconcile"
            credit -> "loan-payment"
            withdrawal -> "reserve-expense"
            else -> "events"
        }
    fun payload() =
        when {
            saving ->
                obj(
                    "reserve" to parse(value("amount", reserveText)),
                    "reserve_goals" to allocations(),
                    "reserve_account" to account,
                )
            withdrawal && existing.isNotEmpty() ->
                obj("existing" to existing, "undo" to undo.isNotEmpty(), "goal" to value("goal"))
            withdrawal ->
                obj(
                    "goal" to value("goal"),
                    "name" to value("name"),
                    "amount" to parse(value("amount")),
                    "account" to account,
                    "date" to date,
                    "included" to (canInclude && included),
                )
            else ->
                obj(
                    "quick_plan" to if (pay) "salary" else "bill",
                    "name" to value("name"),
                    "date" to date,
                    "amount" to parse(value("amount")),
                )
        }
    BudgetReview(
        vm,
        if (path == "events") "scenarios/preview" else "$path/preview",
        values.toMap(),
        ::payload,
        compact = true,
    ) { result ->
        if (saving && balance != null) {
            Line("Вне резерва", amount(balance - result.optLong("reserve")))
            if (balance < result.optLong("reserve"))
                Caption("На этом счёте меньше денег, чем в резерве. Проверьте остаток.")
        }
        val confirm =
            when {
                saving -> "Сохранить резерв"
                undo.isNotEmpty() -> "Вернуть в резерв"
                credit -> "Подтвердить погашение"
                withdrawal -> "Подтвердить расход"
                else -> "Добавить в план"
            }
        Action(confirm) { vm.save(path, payload(), close) }
    }
}
