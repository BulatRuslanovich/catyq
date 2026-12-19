package ru.catyq.app

import androidx.compose.runtime.*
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
        Section("2. Сколько отложено на кредит?")
        Caption("Резерв — часть этих денег для досрочного взноса. Обычный платёж укажите отдельно.")
        Line("Резерв на кредит", amount(reserve)) { open("Резерв на кредит", obj()) }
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
    val saving = s == "Резерв на кредит"
    val credit = s == "Досрочное погашение"
    val undo = r.text("undo")
    val defaultAccount =
        if (saving) source
        else source.ifBlank { (savings.firstOrNull() ?: accounts.first()).text("id") }
    val account = value("account", defaultAccount)
    val existing = value("existing", undo)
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
                "Введите всю сумму, уже отложенную на досрочное погашение. Например, из 80 000 ₽ отложили 50 000 ₽. Добавили 5 000 ₽ — теперь укажите 55 000 ₽."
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
                if (account == source) Line("Сейчас вне резерва", amount(balance-reserve))
            }
            field(
                "amount",
                "Весь резерв на кредит ₽",
                reserve.toBigDecimal().movePointLeft(2).toPlainString(),
                true,
            )
            if (d.optLong("allocated") > 0)
                Line("Из резерва по целям", amount(d.optLong("allocated")))
            if (reserve > 0) Line("Досрочное погашение", "Из резерва", click = ::prepay)
            Line("Сверить остатки", click = ::sync)
        }
        credit -> {
            Line("В резерве", amount(reserve))
            if (undo.isNotEmpty())
                Caption("Сумма вернётся в резерв, а списание останется обычным расходом.")
            else {
                Caption(
                    "Только уже списанный досрочный взнос. Обычный платёж останется в плане. После перерасчёта обновите долг и график в «Автокредите»."
                )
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
                    )
                }
                if (existing.isEmpty()) {
                    Caption("С какого счёта списал банк")
                    choose(
                        "account",
                        accounts.associate { it.text("id") to it.text("name") },
                        defaultAccount,
                    )
                    field("amount", "Досрочный взнос ₽", decimal = true)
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
    val path = if (saving) "reconcile" else if (credit) "loan-payment" else "events"
    fun payload() =
        when {
            saving ->
                obj(
                    "reserve" to
                        parse(
                            value("amount", reserve.toBigDecimal().movePointLeft(2).toPlainString())
                        ),
                    "reserve_account" to account,
                )
            credit && existing.isNotEmpty() ->
                obj("existing" to existing, "undo" to undo.isNotEmpty())
            credit ->
                obj(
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
                else -> "Добавить в план"
            }
        Action(confirm) { vm.save(path, payload(), close) }
    }
}
