package ru.catyq.app

import android.app.KeyguardManager
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.*
import androidx.compose.ui.unit.*
import androidx.datastore.preferences.core.booleanPreferencesKey
import java.time.*
import kotlinx.coroutines.*
import org.json.*

typealias Open = (String, JSONObject) -> Unit

private const val UNDO = "Отменить последнее действие"

@Composable
private fun UndoDetails(info: ApiContract.Undo, confirm: () -> Unit) {
    val time = Instant.parse(info.created).atZone(ZoneId.systemDefault())
    Caption(time.format(java.time.format.DateTimeFormatter.ofPattern("d MMMM yyyy, HH:mm", ru)))
    Section(info.description)
    info.month?.let { Caption(YearMonth.parse(it).format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy", ru))) }
    val op = info.operation
    if (op != null) {
        Line(op.name.ifBlank { "Операция" }, amount(op.amount), dateLabel(op.date) + " " + op.date.take(4))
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
internal fun Screen(
    page: Int,
    state: DashboardState,
    vm: Model,
    art: Boolean,
    open: Open,
    navigate: (Int) -> Unit,
    pick: () -> Unit,
) {
    val settings by vm.settings.collectAsState()
    fun flag(k: String) = settings[booleanPreferencesKey(k)] == true
    val d = requireNotNull(state.dashboard)
    val book = d.book
    val items = d.items.orEmpty()
    val rows = d.rows.orEmpty()
    val accounts = book.accounts
    val hidden = LocalPrivacy.current
    val manga = LocalManga.current
    val current = d.serverDate.orEmpty().take(7)
    val period = YearMonth.parse(d.month)
    fun missing(i: ApiContract.Item) =
        i.kind == "income" && i.overdue && i.status !in listOf("closed", "cancelled", "draft")
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        if (page != 0) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                TextButton({ vm.selectMonth(period.minusMonths(1).toString()) }) { Text("‹ Назад") }
                TextButton({ vm.selectMonth("") }) { Text(period.toString()) }
                TextButton({ vm.selectMonth(period.plusMonths(1).toString()) }) { Text("Далее ›") }
            }
        }
        if (page == 2) {
            val today =
                if (current == period.toString()) LocalDate.parse(d.today) else period.atDay(2)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceAround) {
                for (k in -1L..5L) {
                    val day = today.plusDays(k)
                    val selected = k == 0L
                    Column(
                        Modifier.weight(1f)
                            .background(
                                if (selected) MaterialTheme.colorScheme.primary
                                else Color.Transparent
                            )
                            .clickable { open("Событие", obj("date" to day.toString())) }
                            .padding(vertical = 8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        CompositionLocalProvider(
                            LocalContentColor provides
                                if (selected) MaterialTheme.colorScheme.onPrimary
                                else LocalContentColor.current
                        ) {
                            Caption(
                                day.dayOfWeek.getDisplayName(java.time.format.TextStyle.SHORT, ru)
                            )
                            Text(day.dayOfMonth.toString())
                        }
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
        }
        val reaction by vm.celebration.collectAsState()
        LaunchedEffect(page, d.version, hidden, d.hour) {
            if (
                page == 0 &&
                    !hidden &&
                    !flag("hide") &&
                    d.hour in 6..21 &&
                    !d.stale &&
                    period.toString() == current
            )
                vm.claim()
        }
        if (page < 4) {
            @Composable
            fun scene() =
                Hero(
                    d,
                    page,
                    !flag("hide"),
                    art,
                    reaction,
                    !flag("static") && !d.stale,
                    { open("Расчёт", obj()) },
                    { open("Маскот", obj()) },
                )
            if (page == 0) {
                if (d.stale) Line("Данные устарели", "Обновить", click = pick)
                DashboardCard(hero = true) {
                    scene()
                    if (!hidden && !flag("hide") && !d.stale && d.month == current &&
                        !state.plan.optBoolean("closed")
                    ) {
                        MascotStatus(d, reaction)
                    }
                    d.dayBudget?.let {
                        BudgetOverview(d, it, d.month == current && !state.plan.optBoolean("closed"), open)
                        DayMeter(it, open)
                    }
                }
            } else scene()
        }
        when (page) {
            0 -> {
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
                    Text(
                        if (book.partial) "Выписка · неполное покрытие счетов"
                        else "Загрузить выписку"
                    )
                }
                Spacer(Modifier.height(16.dp))
            }
            1 -> {
                var search by rememberSaveable { mutableStateOf("") }
                var scope by rememberSaveable { mutableStateOf("Все") }
                var bank by rememberSaveable { mutableStateOf("Все счета") }
                if (!hidden) Field("Поиск", search) { search = it }
                Choices(listOf("Все", "Бюджет", "Проверить"), scope) { scope = it }
                Choices(listOf("Все счета") + accounts.map { it.name }, bank) { bank = it }
                TextButton(pick) { Text("Загрузить выписку") }
                var limit by rememberSaveable { mutableIntStateOf(100) }
                val matches =
                    remember(search, d, scope, bank) {
                        rows.filter { t ->
                            val a = accounts.firstOrNull { it.id == t.account }
                            val check = t.kind == "unknown" || t.category == "Без категории"
                            val type =
                                mapOf(
                                    "transfer" to "Перевод",
                                    "expense" to "Расход",
                                    "income" to "Доход",
                                    "refund" to "Возврат",
                                )[t.kind]
                            (bank == "Все счета" || a?.name == bank) &&
                                (scope == "Все" ||
                                    scope == "Бюджет" && t.kind != "transfer" ||
                                    scope == "Проверить" && check) &&
                                (t.category +
                                        " " +
                                        t.date +
                                        " " +
                                        t.note +
                                        " " +
                                        t.name +
                                        " " +
                                        type +
                                        " " +
                                        t.parts +
                                        " " +
                                        " " +
                                        money(t.amount) +
                                        " " +
                                        a?.name)
                                    .contains(search, true)
                        }
                    }
                if (matches.size > limit)
                    Line("Показано $limit из " + matches.size, "Ещё 100") { limit += 100 }
                matches.take(limit).forEach { r ->
                    val review = r.kind == "unknown" || r.category == "Без категории"
                    Line(
                        (if (review) "! " else "") + r.name,
                        amount(r.amount),
                        dateLabel(r.date.orEmpty()) + " · " + r.category,
                    ) {
                        open("Операция", state.edit("rows", r.id.orEmpty()))
                    }
                }
                if (rows.isEmpty()) Caption("Пока нет операций")
            }
            2 -> {
                Line("В день до конца месяца", amount(requireNotNull(d.daily))) {
                    open("Расчёт", obj())
                }
                Action("Поездка в Челны") {
                    open("Событие", obj("name" to "Поездка в Челны", "category" to "Топливо"))
                }
                Action("Добавить событие") { open("Событие", obj()) }
                for (done in listOf(false, true)) {
                    Section(if (done) "Завершено" else "Предстоит")
                    items
                        .filter { (it.left == 0L && !missing(it)) == done }
                        .forEach { r ->
                            Line(
                                r.name,
                                amount(
                                    if (missing(r)) r.amount - r.fact
                                    else if (r.status == "included") r.amount
                                    else if (done) r.fact else r.left
                                ),
                                dateLabel(r.date.orEmpty()),
                            ) {
                                open("Событие", state.edit("items", r.id.orEmpty()))
                            }
                        }
                }
                Line("Изменить бюджет") { open("Бюджет", state.plan) }
                Line("Прогноз по дням") { open("По дням", obj()) }
            }
            3 -> {
                val series = requireNotNull(d.projection)
                if (!hidden) {
                    val c = LocalContentColor.current
                    Canvas(Modifier.fillMaxWidth().height(120.dp)) {
                        val max = series.get(12).coerceAtLeast(1)
                        fun point(k: Int) =
                            androidx.compose.ui.geometry.Offset(
                                8 + (size.width - 16) * k / 12,
                                size.height - 10 - (size.height - 24) * series.get(k) / max,
                            )
                        for (i in 0..12) {
                            drawCircle(c, 7f, point(i))
                            if (i > 0) drawLine(c, point(i - 1), point(i), 4f)
                        }
                    }
                }
                Line("Через полгода", amount(series.get(6)))
                Line("Через год", amount(series.get(12)))
                Line("Автокредит", book.loan_end.ifEmpty { "Указать график" }) {
                    open("Автокредит", state.book)
                }
                Section("Мои цели")
                d.goals.forEach { r ->
                    Line(r.name, amount(r.balance), if (r.amount > 0) "из " + amount(r.amount) else "Часть резерва") {
                        open("Цель", state.edit("goals", r.id.orEmpty()))
                    }
                }
                Line("По целям", amount(d.allocated))
                if (d.unassigned < 0L)
                    Line("Сверить разницу", amount(d.unassigned)) { open("Сверка счетов", obj()) }
                Action("Добавить цель") { open("Цель", obj()) }
                Line("Цель месяца", amount(d.target))
                Line("В резерве", amount(d.reserve)) {
                    if (d.month == current && !state.plan.optBoolean("closed")) open("Мой резерв", obj())
                    else open("Сверка счетов", obj())
                }
            }
            4 -> {
                if (manga && !flag("hide"))
                    Pic(R.drawable.m3, null, Modifier.fillMaxWidth().height(70.dp))
                Section("Стиль приложения")
                Choices(listOf("Классика", "Манга"), if (manga) "Манга" else "Классика") {
                    vm.setting("classic", it == "Классика")
                    vm.setting("swap", false)
                }
                Line("Тёмная тема", if (flag("dark")) "Вкл" else "Выкл") {
                    vm.setting("dark", !flag("dark"))
                }
                Line("Маскот") { open("Маскот", obj()) }
                Line("Без движения", if (flag("static")) "Да" else "Нет") {
                    vm.setting("static", !flag("static"))
                }
                Line("Скрыть рисунки", if (flag("hide")) "Да" else "Нет") {
                    vm.setting("hide", !flag("hide"))
                }
                Line("Блокировка и офлайн-сводка", if (flag("lock")) "Вкл" else "Выкл") {
                    if (
                        !flag("lock") &&
                            !vm.app.getSystemService(KeyguardManager::class.java).isDeviceSecure
                    )
                        vm.error.value = "Сначала настройте блокировку устройства"
                    else {
                        vm.setting("lock", !flag("lock"))
                        if (flag("lock")) vm.vault.remove("snapshot")
                    }
                }
                var requested by rememberSaveable { mutableStateOf("") }
                var denied by rememberSaveable { mutableStateOf(false) }
                val permission =
                    androidx.activity.compose.rememberLauncherForActivityResult(
                        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
                    ) { granted ->
                        denied = !granted
                        if (requested.isNotEmpty()) vm.setting(requested, granted)
                        requested = ""
                    }
                Section("Напоминания")
                val allowed = vm.app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
                    android.content.pm.PackageManager.PERMISSION_GRANTED
                for ((key, label) in
                    listOf("bill" to "Предстоящие платежи", "stale" to "Обновление выписки")) {
                    Line(label, if (flag(key) && allowed) "Вкл" else "Выкл") {
                        if (allowed) vm.setting(key, !flag(key))
                        else {
                            requested = key
                            permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
                        }
                    }
                }
                Caption("О платежах напомним накануне и в день оплаты около 10 утра по времени бюджета. План обновляется при синхронизации.")
                if (denied && !allowed) Caption("Разрешите уведомления в настройках Android.")
                Section("Счета")
                Line("Сверить счета и резерв", amount(d.reserve)) { open("Сверка счетов", obj()) }
                accounts.forEachIndexed { i, r ->
                    val balance = d.balances.orEmpty().getOrNull(i)?.balance
                    Line(r.name, if (balance == null) "Неизвестно" else amount(balance)) {
                        open("Счёт", state.edit("accounts", r.id.orEmpty()))
                    }
                }
                Line("Добавить счёт") { open("Счёт", obj()) }
                Line("Отчёты") { open("Отчёты", obj()) }
                Line("Шаблон месяца") { open("Шаблон", state.schedules) }
                Line("Правила") { open("Правила", obj()) }
                Line("Сверка месяца") { open("Сверка месяца", state.plan) }
                if (d.undo == null) Line(UNDO, "Нет изменений")
                else Line(UNDO) { open(UNDO, obj("version" to d.version)) }
                Line(BALANCE_HISTORY) { open(BALANCE_HISTORY, obj()) }
                Line("История импорта") { open("История импорта", obj()) }
                val csv =
                    androidx.activity.compose.rememberLauncherForActivityResult(
                        androidx.activity.result.contract.ActivityResultContracts.CreateDocument(
                            "text/csv"
                        )
                    ) { uri ->
                        if (uri != null) vm.export(uri, "csv")
                    }
                val json =
                    androidx.activity.compose.rememberLauncherForActivityResult(
                        androidx.activity.result.contract.ActivityResultContracts.CreateDocument(
                            "application/json"
                        )
                    ) { uri ->
                        if (uri != null) vm.export(uri, "json")
                    }
                if (!hidden) {
                    Line("Выгрузить CSV") { csv.launch("catyq.csv") }
                    Line("Выгрузить JSON") { json.launch("catyq.json") }
                }
                TextButton(pick) { Text("Загрузить выписку") }
                Action("Обновить") { vm.resume() }
                Action("Выйти") { vm.logout() }
            }
        }
        Spacer(Modifier.height(32.dp))
    }
}

@Composable
fun Sheet(
    s: String,
    r: JSONObject,
    d: JSONObject,
    vm: Model,
    art: Boolean,
    open: Open,
    close: () -> Unit,
) {
    val book = d.getJSONObject("book")
    val accounts = book.list("accounts")
    val today =
        if (d.text("month") == d.text("server_date").take(7)) d.text("today")
        else d.text("month") + "-01"
    val id = r.text("id")
    val values = remember { mutableStateMapOf<String, String>() }
    fun v(k: String, initial: String = "") = values[k] ?: initial
    fun cash(k: String): String {
        val source = if (r.isNull(k)) r.optJSONObject("trip") ?: r else r
        if (s == "Событие" && k == "amount" && !r.isNull("estimate"))
            return r.getLong("estimate").toBigDecimal().movePointLeft(2).toPlainString()
        return if (source.isNull(k)) ""
        else source.optLong(k).toBigDecimal().movePointLeft(2).toPlainString()
    }
    fun n(k: String) = parse(v(k, cash(k)).ifBlank { "0" })
    @Composable
    fun field(k: String, label: String, initial: String = r.text(k), decimal: Boolean = false) {
        Field(label, v(k, initial), decimal) { values[k] = it }
    }
    @Composable
    fun number(k: String, label: String) {
        field(k, label, cash(k), true)
    }
    @Composable
    fun options(k: String, map: Map<String, String>, initial: String) {
        Choices(map.values.toList(), map[v(k, initial)] ?: "") { name ->
            values[k] = map.entries.first { it.value == name }.key
        }
    }
    val account =
        r.text("account").ifEmpty {
            book.optJSONObject("preferences")?.text("favorite")?.takeIf { it.isNotBlank() }
                ?: accounts.first().text("id")
        }
    val names = accounts.associate { it.text("id") to it.text("name") }
    val iso = r.text("date").ifEmpty { if (id.isEmpty()) today else "" }
    fun nullable(x: String): Any = if (x.isBlank()) JSONObject.NULL else x
    val goals =
        mapOf("" to "Без цели") + d.list("goals").associate { it.text("id") to it.text("name") }
    val goal = v("goal", r.text("goal"))
    val price = cash("amount").removePrefix("-")
    fun data() = JSONObject(r.toString())
    @Composable
    fun save(path: String, make: () -> JSONObject) {
        Action("Сохранить") {
            runCatching { vm.save(path, make(), close) }
                .onFailure { vm.error.value = "Проверьте введённые значения" }
        }
    }
    when (s) {
        BALANCE_HISTORY -> key(d.optLong("version")) { BalanceHistory(vm) }
        UNDO -> {
            val current = vm.state.value?.dashboard
            val info = current?.undo
            if (info == null || current.version != r.optLong("version") || current.version != vm.editingVersion)
                Caption("Бюджет изменился. Откройте отмену заново.")
            else UndoDetails(info) { vm.save("undo", obj(), close) }
        }
        "Как вести бюджет", "Мой резерв", "Ближайшая зарплата", "Мои платежи",
        "Новый платёж", "Досрочное погашение", "Расход из резерва" -> BudgetBasics(s, r, d, vm, open, close)
        "Уведомления" -> {
            val alerts = d.getJSONArray("alerts")
            val bills = d.list("upcoming").filter { it.getInt("days") <= 3 }
            Section("Ближайшие платежи")
            if (bills.isEmpty()) Caption("На сегодня и ближайшие три дня платежей нет.")
            for (bill in bills) {
                val date = bill.text("date")
                val whenDue = when (bill.getInt("days")) {
                    0 -> "Сегодня"
                    1 -> "Завтра"
                    else -> dateLabel(date)
                }
                Line(bill.text("name"), amount(bill.getLong("left")), whenDue) {
                    vm.visit(date.take(7), bill.text("id"), open)
                }
            }
            if (alerts.length() > 0) Section("Другие уведомления")
            for (i in 0 until alerts.length()) Line(alerts.getString(i))
        }
        "Сверка счетов" -> {
            val date = v("checkDate", d.text("server_date"))
            field("checkDate", "Дата сверки", date)
            Caption("Пустые поля оставят счета без изменений")
            Caption("Укажите полные остатки из банка. Резерв уже входит в них.")
            accounts.forEach { field("sum." + it.text("id"), it.text("name") + " ₽", "", true) }
            val reserve = book.optLong("reserve").toBigDecimal().movePointLeft(2).toPlainString()
            field("reserve", "Оставить в резерве ₽", reserve, true)
            Line("По целям", amount(d.optLong("allocated")))
            fun changes(): JSONObject {
                val list = JSONArray()
                accounts.forEach {
                    val key = it.text("id")
                    val prefix = "included.$date.$key."
                    if (v("sum.$key").isNotBlank())
                        list.put(
                            obj(
                                "id" to key,
                                "amount" to n("sum.$key"),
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
                return obj(
                    "date" to date,
                    "accounts" to list,
                    "reserve" to parse(v("reserve", reserve).ifBlank { "0" }),
                )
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
                    Line(
                        "Разница с банком",
                        if (review.isNull("difference")) "Неизвестно"
                        else amount(review.optLong("difference")),
                    )
                }
                result.list("balances").forEach { a ->
                    Line(
                        names[a.text("id")].orEmpty(),
                        if (a.isNull("balance")) "Неизвестно" else amount(a.getLong("balance")),
                    )
                }
                save("reconcile") { changes() }
            }
        }
        "Сверка месяца" -> {
            Line("Ожидается", amount(d.optLong("expected")))
            Line("Осталось оплатить", amount(d.optLong("pending")))
            Line(
                "Проверить",
                d.list("rows")
                    .count {
                        it.text("kind") == "unknown" || it.text("category") == "Без категории"
                    }
                    .toString(),
            )
            d.list("balances").forEach { a ->
                Line(
                    names[a.text("id")] ?: "Счёт",
                    if (a.isNull("difference")) "Нет сверки" else amount(a.optLong("difference")),
                )
            }
            val closed = r.optBoolean("closed")
            Action(if (closed) "Открыть для пересмотра" else "Закрыть месяц") {
                vm.save(
                    "plans/" + d.text("month") + if (closed) "/reopen" else "/close",
                    obj(),
                    close,
                )
            }
        }
        "Правила" -> {
            book.list("rules").forEach { Line(it.text("name"), it.text("category")) }
            field("name", "Описание содержит")
            field("category", "Категория")
            save("rules") {
                require(v("name").isNotBlank() && v("category").isNotBlank())
                obj("name" to v("name"), "category" to v("category"))
            }
        }
        "История импорта" -> {
            d.list("imports").forEach { batch ->
                Line(
                    names[batch.text("account")] ?: "Счёт",
                    batch.optInt("count").toString() + " строк",
                    batch.text("created").take(10),
                )
                if (batch.optBoolean("applied"))
                    Action("Отменить импорт") {
                        vm.save("imports/" + batch.text("id") + "/undo", obj(), close)
                    }
            }
        }
        "Шаблон",
        "Бюджет" -> {
            val limits = r.getJSONObject("limits")
            val entries = r.list("items")
            for (k in limits.keys()) {
                field(
                    "limit" + k,
                    k + " ₽",
                    limits.getLong(k).toBigDecimal().movePointLeft(2).toPlainString(),
                    true,
                )
            }
            number("target", "Накопления ₽")
            entries.forEach { i ->
                val key = i.text("id")
                field(
                    "sum" + key,
                    i.text("name") + " ₽",
                    i.getLong("amount").toBigDecimal().movePointLeft(2).toPlainString(),
                    true,
                )
                field("day" + key, "Дата ГГГГ-ММ-ДД", i.text("date"))
            }
            fun planData(): JSONObject {
                val plan = data()
                plan.put("target", n("target"))
                for (k in limits.keys()) if (values.containsKey("limit" + k))
                    plan.getJSONObject("limits").put(k, n("limit" + k))
                plan.list("items").forEach { i ->
                    val key = i.text("id")
                    if (values.containsKey("sum" + key)) i.put("amount", n("sum" + key))
                    if (values.containsKey("day" + key)) i.put("date", nullable(v("day" + key)))
                }
                return plan
            }
            if (s == "Шаблон") save("schedules") { planData() }
            else
                BudgetReview(vm, "budget/preview", values.toMap(), ::planData) {
                    save("plans/" + d.text("month")) { planData() }
                }
        }
        "Расчёт",
        "Отчёты" -> {
            if (s == "Расчёт" && d.optBoolean("partial_month"))
                Caption("Неполный месяц · учтены записанные операции")
            if (s == "Расчёт") {
                Line("Всего на счетах", amount(d.optLong("total"))) { open("Сверка счетов", obj()) }
                d.list("balances").forEach { a ->
                    Line(
                        names[a.text("id")].orEmpty(),
                        if (a.isNull("balance")) "Неизвестно" else amount(a.getLong("balance")),
                    ) {
                        open("Сверка счетов", obj())
                    }
                }
                Line("Резерв", amount(d.optLong("reserve"))) { open("Сверка счетов", obj()) }
                Line("Из него по целям", amount(d.optLong("allocated"))) {
                    open("Сверка счетов", obj())
                }
                if (d.optLong("unassigned") < 0L) Caption("По целям распределено больше, чем в резерве.")
                Caption("Резерв не участвует в ежедневных расходах.")
                d.optJSONObject("day_budget")?.let {
                    DayDetails(ApiContract.dayBudget(it.toString()), d, vm, open)
                }
                Section("Календарный месяц")
                mapOf(
                        "forecast" to "До конца месяца",
                        "daily" to "В день до конца месяца",
                        "variable" to "Лимиты",
                        "free" to "Сверх плана",
                    )
                    .forEach { (key, title) ->
                        Line(title, amount(d.optLong(key))) {
                            open("Бюджет", d.getJSONObject("plan"))
                        }
                    }
                d.list("categories").forEach { c ->
                    Line(c.text("name"), amount(c.optLong("left"))) {
                        open("Бюджет", d.getJSONObject("plan"))
                    }
                }
                Line("Прогноз по дням") { open("По дням", obj()) }
            }
            if (s == "Отчёты") SpendingAnalytics(d, vm, open)
        }
        "Маскот" -> {
            var season by remember { mutableStateOf("Зима") }
            var time by remember { mutableStateOf("День") }
            val seasons = listOf("Зима", "Весна", "Лето", "Осень")
            val times = listOf("Утро", "День", "Вечер", "Ночь")
            Caption("Демонстрация")
            Line("Персонаж", if (art) "Манга" else "Классика") {
                vm.setting("swap", !(vm.settings.value[booleanPreferencesKey("swap")] ?: false))
            }
            Choices(seasons, season) { season = it }
            Choices(times, time) { time = it }
            moods.forEachIndexed { i, m ->
                Line(m)
                Pic(
                    sceneDrawable(art, i, seasons.indexOf(season), times.indexOf(time)),
                    m,
                    Modifier.size(178.dp),
                )
            }
            Action("Автоматически", close)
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
        "Операция" -> {
            val kind = r.text("kind").ifBlank { "expense" }
            val cat = r.text("category").ifBlank { "Продукты" }
            val focus = remember { androidx.compose.ui.focus.FocusRequester() }
            LaunchedEffect(Unit) {
                delay(280)
                focus.requestFocus()
            }
            OutlinedTextField(
                v("amount", price),
                { values["amount"] = it },
                label = { Text("Сумма ₽") },
                keyboardOptions =
                    androidx.compose.foundation.text.KeyboardOptions(
                        keyboardType = androidx.compose.ui.text.input.KeyboardType.Decimal
                    ),
                modifier = Modifier.fillMaxWidth().focusRequester(focus),
            )
            Choices(
                d.list("categories").map { it.text("name") } + listOf("Быт", "Прочее"),
                v("category", cat),
            ) {
                values["category"] = it
            }
            val type = v("kind", kind)
            val incoming = r.optBoolean("incoming") || r.optLong("amount") > 0
            if (id.isNotEmpty() && kind == "expense" && d.text("month") == d.text("server_date").take(7) && !d.getJSONObject("plan").optBoolean("closed")) {
                if (r.optBoolean("from_reserve"))
                    Line("Отменить списание из резерва") { open("Расход из резерва", obj("undo" to id)) }
                else if (d.optLong("reserve") > 0 && r.text("item").isBlank() && r.text("goal").isBlank() && r.list("parts").isEmpty())
                    Line("Оплатить из резерва") { open("Расход из резерва", obj("existing" to id)) }
            }
            val linked =
                v("item", r.text("item")).isNotEmpty() &&
                    type in listOf("expense", "income") &&
                    v("first").isEmpty() &&
                    r.list("parts").isEmpty()
            val finalPayment = v("final", r.optBoolean("final_payment").toString()).toBoolean()
            if (linked)
                Line("Закрыть по факту", if (finalPayment) "Да" else "Нет") {
                    values["final"] = (!finalPayment).toString()
                }
            val included = v("included").toBoolean()
            if (
                id.isEmpty() &&
                    accounts.any {
                        it.text("id") == v("account", account) &&
                            it.text("checked") == v("date", iso)
                    }
            )
                Line("Уже входит в остаток", if (included) "Да" else "Нет") {
                    values["included"] = (!included).toString()
                }
            save(if (id.isBlank()) "transactions" else "transactions/$id") {
                val sum = parse(v("amount", price))
                require(sum > 0)
                data()
                    .put("kind", type)
                    .put("final_payment", linked && finalPayment)
                    .apply { if (id.isEmpty()) put("after_check", !included) }
                    .put("date", v("date", iso))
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
                    .put("account", v("account", account))
                    .put("name", v("name", r.text("name")).ifBlank { v("category", cat) })
                    .put(
                        "item",
                        if (type == "expense" || type == "income") v("item", r.text("item")) else "",
                    )
                    .put("goal", goal)
                    .put("funded", if (goal.isEmpty() || type != "expense") 0L else n("funded"))
                    .put("note", v("note", r.text("note")))
                    .put("original", v("original", r.text("original")))
                    .apply {
                        if (type == "expense" && v("first").isNotEmpty()) {
                            val first = n("first")
                            require(first in 1 until sum && v("second").isNotBlank())
                            put(
                                "parts",
                                JSONArray()
                                    .put(
                                        obj(
                                            "amount" to first,
                                            "category" to v("category", cat),
                                            "item" to v("item", r.text("item")),
                                        )
                                    )
                                    .put(obj("amount" to sum - first, "category" to v("second"))),
                            )
                        }
                    }
                    .put("peer", if (type == "transfer") v("peer", r.text("peer")) else "")
                    .put("category", v("category", cat))
            }
            options(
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
            options("account", names, account)
            if (type == "transfer") {
                Caption(if (incoming) "Откуда перевели" else "Куда перевели")
                options("peer", names, r.text("peer"))
                Caption("Свой перевод меняет остатки двух счетов. Резерв остаётся прежним.")
            }
            field("date", "Дата ГГГГ-ММ-ДД", iso)
            field("name", "Описание")
            field("category", "Категория", cat)
            if (type == "expense") {
                options("goal", goals, r.text("goal"))
                if (goal.isNotEmpty()) number("funded", "Из цели ₽")
                field("note", "Комментарий")
                if (goal.isEmpty()) {
                    field("first", "Разделить чек, первая часть ₽", "", true)
                    if (v("first").isNotEmpty()) field("second", "Категория остатка", "")
                }
            }
            if (type == "refund")
                options(
                    "original",
                    d.list("rows")
                        .filter { it.text("kind") == "expense" }
                        .associate {
                            it.text("id") to
                                it.text("name") +
                                    " " +
                                    money(it.optLong("amount")) +
                                    " " +
                                    it.text("id").take(4)
                        },
                    r.text("original"),
                )
            if (type == "expense" || type == "income")
                options(
                    "item",
                    mapOf("" to "Без привязки") +
                        d.list("items")
                            .filter { (it.text("kind") == "income") == (type == "income") }
                            .associate { it.text("id") to it.text("name") },
                    r.text("item"),
                )
            if (id.isNotEmpty() && type == "unknown")
                Caption("Выберите Доход, чтобы связать поступление с планом")
            if (id.isNotEmpty())
                Action("Повторить") {
                    open(
                        "Операция",
                        obj(
                            "amount" to r.optLong("amount"),
                            "peer" to r.text("peer"),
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
                        text = { Text(r.text("name") + " · " + amount(r.optLong("amount"))) },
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
        "Событие" -> {
            val kind = r.text("kind").ifBlank { "event" }
            val cat = r.text("category").ifBlank { "Топливо" }
            field("name", "Название")
            field("date", "Дата ГГГГ-ММ-ДД", iso)
            var calc by remember { mutableStateOf(!r.isNull("trip")) }
            var both by remember {
                mutableStateOf(r.optJSONObject("trip")?.optBoolean("both") ?: false)
            }
            field("merchant", "Описание для сверки")
            if (kind == "event") Line("Калькулятор", if (calc) "Вкл" else "Выкл") { calc = !calc }
            if (calc) {
                number("km100", "Расстояние, км")
                number("liters100", "Литров на 100 км")
                number("price", "Цена литра ₽")
                number("extra", "Прочие расходы ₽")
                Line("Туда и обратно", if (both) "Да" else "Нет") { both = !both }
            } else number("amount", "Сумма ₽")
            if (kind == "event") {
                field("category", "Категория", cat)
                number("cover", "Покрытие из лимита ₽")
                options("goal", goals, r.text("goal"))
                if (goal.isNotEmpty()) number("funded", "Из цели ₽")
            }
            val included = v("included", (r.text("status") == "included").toString()).toBoolean()
            if (kind != "event")
                Line(
                    if (kind == "income") "Уже входит в остаток"
                    else "Уже оплачено до начала учёта",
                    if (included) "Да" else "Нет",
                ) {
                    values["included"] = (!included).toString()
                }
            fun make(): JSONObject {
                val trip =
                    if (calc)
                        obj(
                            "km100" to n("km100"),
                            "liters100" to n("liters100"),
                            "price" to n("price"),
                            "extra" to n("extra"),
                            "both" to both,
                        )
                    else JSONObject.NULL
                return data()
                    .put("trip", trip)
                    .put(
                        "status",
                        if (included) "included"
                        else if (r.text("status") == "included") "open" else r.text("status"),
                    )
                    .put("merchant", v("merchant", r.text("merchant")))
                    .put("kind", kind)
                    .put("category", v("category", cat))
                    .put("name", v("name", r.text("name")))
                    .put("date", nullable(v("date", iso)))
                    .put("amount", n("amount"))
                    .put("cover", n("cover"))
                    .put("goal", goal)
                    .put("funded", if (goal.isEmpty()) 0L else n("funded"))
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
            save(path) { make() }
            if (
                id.isNotEmpty() &&
                    (r.optLong("left") > 0 || kind == "income" && r.optBoolean("overdue"))
            ) {
                field("move", "Новая дата в другом месяце", "")
                if (v("move").isNotBlank())
                    Action("Перенести остаток") {
                        vm.save("plan-items/$id/move", obj("date" to v("move")), close)
                    }
                Action(if (kind == "income") "Подтвердить получение" else "Создать оплату") {
                    open(
                        "Операция",
                        obj(
                            "item" to id,
                            "account" to account,
                            "amount" to r.optLong("amount") - r.optLong("fact"),
                            "date" to today,
                            "category" to cat.ifEmpty { r.text("name") },
                            "name" to r.text("name"),
                            "kind" to if (kind == "income") "income" else "expense",
                        ),
                    )
                }
                Action("Закрыть по факту") { vm.save(path, data().put("status", "closed"), close) }
            }
        }
        "Счёт" -> {
            field("name", "Название")
            field("date", "Дата начала", iso)
            number("opening", "Начальный остаток ₽")
            Line("Сверить остатки") { open("Сверка счетов", obj()) }
            val kind = r.text("kind").ifBlank { "card" }
            options(
                "kind",
                mapOf("cash" to "Наличные", "card" to "Карта", "saving" to "Накопительный"),
                kind,
            )
            save(if (id.isBlank()) "accounts" else "accounts/$id") {
                val a =
                    data()
                        .put("name", v("name", r.text("name")))
                        .put("date", v("date", iso))
                        .put("kind", v("kind", kind))
                        .put("checked", nullable(v("checked", r.text("checked"))))
                for (k in listOf("opening", "bank_balance")) a.put(
                    k,
                    if (v(k, cash(k)).isBlank()) JSONObject.NULL else n(k),
                )
                a
            }
        }
        "Цель" -> {
            field("name", "Название")
            val loan = v("name", r.text("name")).trim().equals("На кредит", ignoreCase = true)
            number("amount", if (loan) "Сумма досрочного взноса ₽" else "Стоимость ₽")
            number("allocated", "Выделено за всё время ₽")
            field("deadline", "Срок ГГГГ-ММ-ДД")
            save(if (id.isBlank()) "goals" else "goals/$id") {
                data()
                    .put("name", v("name", r.text("name")))
                    .put("amount", n("amount"))
                    .put("allocated", n("allocated"))
                    .put("deadline", nullable(v("deadline", r.text("deadline"))))
            }
        }
        "Автокредит" -> {
            field("loan_end", "Месяц закрытия ГГГГ-ММ")
            number("debt", "Остаток долга ₽")
            number("last_payment", "Последний взнос ₽")
            var raised by remember { mutableStateOf(r.optBoolean("raised")) }
            Line("Увеличить цель до 60 000 ₽", if (raised) "Да" else "Нет") { raised = !raised }
            save("loans") {
                obj(
                    "loan_end" to v("loan_end", r.text("loan_end")),
                    "raised" to raised,
                    "debt" to if (v("debt", cash("debt")).isBlank()) null else n("debt"),
                    "last_payment" to
                        if (v("last_payment", cash("last_payment")).isBlank()) null
                        else n("last_payment"),
                )
            }
        }
        "Выписка" -> {
            val batch by vm.batch.collectAsState()
            val result = batch
            if (result == null) {
                val profiles = book.optJSONObject("profiles") ?: obj()
                val uri by vm.file.collectAsState()
                val busy by vm.busy.collectAsState()
                LaunchedEffect(uri, busy) {
                    if (uri == null || busy || !vm.autoFile) return@LaunchedEffect
                    vm.autoFile = false
                    val key = profiles.keys().asSequence().singleOrNull() ?: return@LaunchedEffect
                    val target = key.substringBefore(":")
                    if (target !in names) return@LaunchedEffect
                    values["account"] = target
                    values["profile"] = key
                    withFrameNanos {}
                    vm.upload(target, profiles.getJSONObject(key))
                }
                Caption("Профиль по заголовкам CSV / XLSX или текстовый PDF Т-Банка")
                options("account", names, account)
                val prefix = v("account", account) + ":"
                val keys = profiles.keys().asSequence().filter { it.startsWith(prefix) }.toList()
                if (keys.isNotEmpty())
                    options(
                        "profile",
                        keys.associateWith { it.substringAfter(":") } + ("" to "Новый профиль"),
                        "",
                    )
                val profile =
                    profiles.optJSONObject(v("profile").takeIf { it in keys } ?: "") ?: obj()
                var mapping by remember { mutableStateOf(false) }
                Line("Сопоставление колонок", if (mapping) "Скрыть" else "Настроить") {
                    mapping = !mapping
                }
                if (mapping) {
                    field("profile_name", "Имя профиля", v("profile").substringAfter(":"))
                    mapOf(
                            "date" to "Дата",
                            "amount" to "Сумма",
                            "debit" to "Списание",
                            "credit" to "Приход",
                            "description" to "Описание",
                            "posted" to "Проводка",
                            "currency" to "Валюта",
                            "external" to "ID",
                            "time" to "Время",
                            "encoding" to "Кодировка 1251 или UTF-8",
                            "separator" to "Разделитель",
                            "sheet" to "Номер листа с нуля",
                            "header" to "Заголовок с нуля",
                        )
                        .forEach { (k, title) -> field(k, title, profile.text(k)) }
                    options(
                        "invert",
                        mapOf("true" to "Обратный знак", "false" to "Обычный знак"),
                        profile.optBoolean("invert").toString(),
                    )
                }
                Caption("Справка Т-Банка сверяется автоматически")
                number("total_in", "Контрольный приход ₽")
                number("total_out", "Контрольный расход ₽")
                Action("Проверить") {
                    runCatching {
                            val mapping = JSONObject(profile.toString())
                            values.forEach { (k, x) ->
                                if (
                                    k !in
                                        listOf(
                                            "profile",
                                            "profile_name",
                                            "account",
                                            "total_in",
                                            "total_out",
                                        )
                                )
                                    mapping.put(
                                        k,
                                        when (k) {
                                            "sheet",
                                            "header" -> x.toIntOrNull() ?: 0
                                            "invert" -> x.toBoolean()
                                            else -> x
                                        },
                                    )
                            }
                            for (k in listOf("total_in", "total_out")) if (v(k).isNotBlank())
                                mapping.put(k, n(k))
                            vm.upload(v("account", account), mapping)
                        }
                        .onFailure { vm.error.value = "Проверьте суммы" }
                }
            } else {
                val rows = result.rows
                Line("Счёт", names[result.account] ?: account)
                val profileName =
                    v(
                        "profile_name",
                        v("profile")
                            .takeIf { it.startsWith(result.account + ":") }
                            ?.substringAfter(":")
                            .orEmpty(),
                    )
                if (result.pdf) Line("Документ", "Справка Т-Банка")
                else if (profileName.isNotBlank()) Line("Профиль", profileName)
                result.period?.let { if (it.size == 2) Caption(it[0] + " — " + it[1]) }
                Line("Строк", rows.size.toString())
                Line("Повторы", rows.count { it.duplicate }.toString())
                Line("Новые", rows.count { !it.duplicate && (it.candidate == null) }.toString())
                Line("Приход", amount(result.income))
                Line("Списания", amount(result.out))
                Caption(
                    if (result.verified) "Контрольные суммы совпали"
                    else "Контрольные суммы не сверены"
                )
                var take by remember { mutableIntStateOf(0) }
                if (rows.isNotEmpty())
                    Line("Строки документа", if (take == 0) "Показать" else "Скрыть") {
                        take = if (take == 0) 30 else 0
                    }
                rows.take(take).forEach { t ->
                    val source = if (t.page > 0) "стр. " + t.page else "№ " + t.line
                    Line(t.name, amount(t.amount), source + " · " + t.date + " " + t.time)
                }
                if (take in 1 until rows.size) Line("Ещё строки") { take += 30 }
                val candidates = rows.filter { it.candidate != null && !it.duplicate }
                candidates.forEach { t ->
                    Caption(t.name + " " + amount(t.amount))
                    options(t.id, mapOf("skip" to "Повтор", "new" to "Новая"), "")
                }
                if (rows.any { it.sources.isNotEmpty() }) {
                    Section("Откуда пришли деньги на карту?")
                    Caption("Для своих пополнений выберите «С накопительного». Учтём оба счёта, резерв останется прежним. Покупки попадут в расходы сами.")
                }
                rows
                    .filter { it.matches.isNotEmpty() || it.transfers.isNotEmpty() || it.sources.isNotEmpty() }
                    .forEach { t ->
                        Caption(t.name + " · " + amount(t.amount) + " · " + t.date)
                        options(
                            "link" + t.id,
                            mapOf("" to if (t.sources.isEmpty()) "Не связывать" else "Разобрать позже") +
                                t.sources.associate { "saving:$it" to "С накопительного · " + names[it] } +
                                t.matches.associate { it.id to it.name } +
                                t.transfers.associate {
                                    it.id to ("Перевод " + it.name + " " + it.date)
                                },
                            "",
                        )
                    }
                val sameDay = rows.filter { row ->
                        !row.duplicate &&
                            accounts.any {
                                it.text("id") == result.account && it.text("checked") == row.date
                            }
                    }
                if (sameDay.isNotEmpty())
                    Caption("Операции в день сверки уже входят в остаток. Для более поздней покупки или перевода выберите «После сверки».")
                sameDay.forEach { row ->
                        val after = v("after." + row.id).toBoolean()
                        Line(
                            row.name,
                            amount(row.amount),
                            if (after) "После сверки" else "Входит в остаток",
                        ) {
                            values["after." + row.id] = (!after).toString()
                        }
                    }
                val choices =
                    obj(
                        "after_check" to
                            JSONObject(
                                values
                                    .filterKeys { it.startsWith("after.") }
                                    .mapKeys { it.key.removePrefix("after.") }
                                    .mapValues { it.value.toBoolean() }
                            ),
                        "decisions" to
                            JSONObject(
                                candidates
                                    .mapNotNull { t ->
                                        val key = t.id
                                        values[key]?.let { key to it }
                                    }
                                    .toMap()
                            ),
                        "links" to
                            JSONObject(
                                values
                                    .filterKeys { it.startsWith("link") }
                                    .mapKeys { it.key.removePrefix("link") }
                            ),
                        "profile_name" to profileName,
                    )
                val closed = result.closed.isNotEmpty()
                var diff by remember(choices.toString()) { mutableStateOf<JSONObject?>(null) }
                val scope = rememberCoroutineScope()
                if (result.applied) Caption("Уже применено")
                else if (closed && diff == null)
                    Action("Проверить закрытые месяцы") {
                        scope.launch {
                            runCatching { vm.importDiff(result.id, choices) }
                                .onSuccess { diff = it }
                                .onFailure { vm.error.value = "Проверьте совпадения и повторите" }
                        }
                    }
                else {
                    diff?.list("changes")?.forEach { i ->
                        Line(
                            i.text("month"),
                            amount(i.optLong("before")) + " → " + amount(i.optLong("after")),
                            "Расходы",
                        )
                    }
                    Action(if (closed) "Открыть месяцы и применить" else "Применить") {
                        vm.save(
                            "imports/" + result.id + "/apply",
                            choices.put("reopen", closed),
                            close,
                        )
                    }
                }
            }
        }
    }
}
