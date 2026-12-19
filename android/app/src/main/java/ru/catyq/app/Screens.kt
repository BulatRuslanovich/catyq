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

@Composable
fun Screen(page: Int, d: JSONObject, vm: Model, art: Boolean, open: Open, pick: () -> Unit) {
    val settings by vm.settings.collectAsState()
    fun flag(k: String) = settings[booleanPreferencesKey(k)] == true
    val book = d.getJSONObject("book")
    val items = d.list("items")
    val rows = d.list("rows")
    val accounts = book.list("accounts")
    val hidden = LocalPrivacy.current
    val manga = LocalManga.current
    val current = d.text("server_date").take(7)
    val period = YearMonth.parse(d.text("month"))
    fun missing(i: JSONObject) =
        i.text("kind") == "income" &&
            i.optBoolean("overdue") &&
            i.text("status") !in listOf("closed", "cancelled", "draft")
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        if (page != 0 || period.toString() != current) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                TextButton({ vm.selectMonth(period.minusMonths(1).toString()) }) { Text("‹ Назад") }
                TextButton({ vm.selectMonth("") }) { Text(period.toString()) }
                TextButton({ vm.selectMonth(period.plusMonths(1).toString()) }) { Text("Далее ›") }
            }
        }
        if (page == 0) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Heading(dateLabel(d.text("today")))
                TextButton(pick) { Text("↑ Выписка") }
            }
        }
        if (page == 2) {
            val today =
                if (current == period.toString()) LocalDate.parse(d.text("today"))
                else period.atDay(2)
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
        LaunchedEffect(page, d.optLong("version"), hidden, d.optInt("hour")) {
            if (
                page == 0 &&
                    !hidden &&
                    !flag("hide") &&
                    d.optInt("hour") in 6..21 &&
                    !d.optBoolean("stale") &&
                    period.toString() == current
            )
                vm.claim()
        }
        if (page < 4)
            Hero(
                d,
                page,
                !flag("hide"),
                art,
                reaction,
                !flag("static") && !d.optBoolean("stale"),
                { open("Расчёт", obj()) },
                { open("Маскот", obj()) },
            )
        when (page) {
            0 -> {
                Row(Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
                    Column(Modifier.weight(1f)) {
                        Caption("До конца месяца")
                        Heading(amount(d.optLong("available")))
                    }
                    Column(Modifier.weight(1f)) {
                        Caption("Сверх плана")
                        Heading(amount(d.optLong("free")))
                    }
                }
                HorizontalDivider(thickness = 2.dp)
                Caption(
                    accounts.joinToString(" · ") {
                        it.text("name") +
                            " " +
                            if (it.isNull("checked")) "без сверки"
                            else dateLabel(it.text("checked"))
                    }
                )
                if (book.optBoolean("partial")) Caption("Неполное покрытие счетов")
                items.filter(::missing).forEach { i ->
                    Line(i.text("name"), "Проверить", "Поступление исключено из прогноза") {
                        open("Событие", i)
                    }
                }
                Section("Ближайшее")
                val payments =
                    items.filter { it.text("kind") != "income" && it.optLong("left") > 0 }
                if (payments.isEmpty()) Caption("Платежей нет")
                payments.take(2).forEach { r ->
                    Line(r.text("name"), amount(r.optLong("left")), dateLabel(r.text("date"))) {
                        open("Событие", r)
                    }
                }
                Action("Запланировать") { open("Событие", obj()) }
                Section("Расходы")
                d.list("categories").forEach { r ->
                    Line(
                        r.text("name"),
                        amount(r.optLong("spent")),
                        if (r.optLong("over") > 0 && !hidden)
                            "! Превышение " + amount(r.optLong("over"))
                        else "из " + amount(r.optLong("limit")),
                    ) {
                        open("Категория", r)
                    }
                    if (!hidden) {
                        val c = LocalContentColor.current
                        Canvas(Modifier.fillMaxWidth().height(6.dp).border(1.dp, c)) {
                            val width =
                                size.width *
                                    (r.optLong("used").toFloat() /
                                            r.optLong("limit").coerceAtLeast(1))
                                        .coerceIn(0f, 1f)
                            drawRect(
                                c,
                                size = androidx.compose.ui.geometry.Size(width, size.height),
                            )
                            if (manga) {
                                var x = 0f
                                while (x < width) {
                                    drawLine(
                                        Color.Gray,
                                        androidx.compose.ui.geometry.Offset(x, size.height),
                                        androidx.compose.ui.geometry.Offset(x + 6, 0f),
                                        2f,
                                    )
                                    x += 10
                                }
                            }
                        }
                    }
                }
                Line(
                    "На счетах",
                    if (d.isNull("cash")) "Нет данных" else amount(d.optLong("cash")),
                    if (d.optBoolean("incomplete")) "Остаток не подтверждён" else "",
                ) {
                    open("По дням", obj())
                }
                d.optJSONObject("shortage")?.let {
                    Line("Нехватка " + dateLabel(it.text("date")), amount(it.optLong("amount")))
                }
                Line(
                    "Накопления",
                    amount(d.optLong("saved")),
                    "Цель " + amount(d.optLong("target")),
                )
            }
            1 -> {
                var search by rememberSaveable { mutableStateOf("") }
                var scope by rememberSaveable { mutableStateOf("Все") }
                var bank by rememberSaveable { mutableStateOf("Все счета") }
                if (!hidden) Field("Поиск", search) { search = it }
                Choices(listOf("Все", "Бюджет", "Проверить"), scope) { scope = it }
                Choices(listOf("Все счета") + accounts.map { it.text("name") }, bank) { bank = it }
                TextButton(pick) { Text("Загрузить выписку") }
                var limit by rememberSaveable { mutableIntStateOf(100) }
                val matches =
                    remember(search, d, scope, bank) {
                        rows.filter { t ->
                            val a = accounts.firstOrNull { it.text("id") == t.text("account") }
                            val check =
                                t.text("kind") == "unknown" || t.text("category") == "Без категории"
                            val type =
                                mapOf(
                                    "transfer" to "Перевод",
                                    "expense" to "Расход",
                                    "income" to "Доход",
                                    "refund" to "Возврат",
                                )[t.text("kind")]
                            (bank == "Все счета" || a?.text("name") == bank) &&
                                (scope == "Все" ||
                                    scope == "Бюджет" && t.text("kind") != "transfer" ||
                                    scope == "Проверить" && check) &&
                                (t.text("category") +
                                        " " +
                                        t.text("date") +
                                        " " +
                                        t.text("note") +
                                        " " +
                                        t.text("name") +
                                        " " +
                                        type +
                                        " " +
                                        t.optJSONArray("parts") +
                                        " " +
                                        " " +
                                        money(t.optLong("amount")) +
                                        " " +
                                        a?.text("name"))
                                    .contains(search, true)
                        }
                    }
                if (matches.size > limit)
                    Line("Показано $limit из " + matches.size, "Ещё 100") { limit += 100 }
                matches.take(limit).forEach { r ->
                    val review =
                        r.text("kind") == "unknown" || r.text("category") == "Без категории"
                    Line(
                        (if (review) "! " else "") + r.text("name"),
                        amount(r.optLong("amount")),
                        dateLabel(r.text("date")) + " · " + r.text("category"),
                    ) {
                        open("Операция", r)
                    }
                }
                if (rows.isEmpty()) Caption("Пока нет операций")
            }
            2 -> {
                Action("Поездка в Челны") {
                    open("Событие", obj("name" to "Поездка в Челны", "category" to "Топливо"))
                }
                Action("Добавить событие") { open("Событие", obj()) }
                for (done in listOf(false, true)) {
                    Section(if (done) "Завершено" else "Предстоит")
                    items
                        .filter { (it.optLong("left") == 0L && !missing(it)) == done }
                        .forEach { r ->
                            Line(
                                r.text("name"),
                                amount(
                                    if (missing(r)) r.optLong("amount") - r.optLong("fact")
                                    else r.optLong(if (done) "fact" else "left")
                                ),
                                dateLabel(r.text("date")),
                            ) {
                                open("Событие", r)
                            }
                        }
                }
                Line("Изменить бюджет") { open("Бюджет", d.getJSONObject("plan")) }
                Line("Прогноз по дням") { open("По дням", obj()) }
            }
            3 -> {
                val series = d.getJSONArray("projection")
                if (!hidden) {
                    val c = LocalContentColor.current
                    Canvas(Modifier.fillMaxWidth().height(120.dp)) {
                        val max = series.getLong(12).coerceAtLeast(1)
                        fun point(k: Int) =
                            androidx.compose.ui.geometry.Offset(
                                8 + (size.width - 16) * k / 12,
                                size.height - 10 - (size.height - 24) * series.getLong(k) / max,
                            )
                        for (i in 0..12) {
                            drawCircle(c, 7f, point(i))
                            if (i > 0) drawLine(c, point(i - 1), point(i), 4f)
                        }
                    }
                }
                Line("Через полгода", amount(series.getLong(6)))
                Line("Через год", amount(series.getLong(12)))
                Line("Автокредит", book.text("loan_end").ifEmpty { "Ещё 2–3 платежа" }) {
                    open("Автокредит", book)
                }
                Section("Мои цели")
                d.list("goals").forEach { r ->
                    Line(
                        r.text("name"),
                        amount(r.optLong("balance")),
                        "из " + amount(r.optLong("amount")),
                    ) {
                        open("Цель", r)
                    }
                }
                Line("Не распределено", amount(d.optLong("unassigned")))
                Action("Добавить цель") { open("Цель", obj()) }
                Line("Цель месяца", amount(d.optLong("target")))
                Line("По текущему плану", amount(d.optLong("forecast")))
            }
            4 -> {
                if (manga && !flag("hide")) Pic(R.drawable.m3, null, Modifier.fillMaxWidth().height(70.dp))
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
                val permission =
                    androidx.activity.compose.rememberLauncherForActivityResult(
                        androidx.activity.result.contract.ActivityResultContracts
                            .RequestPermission()
                    ) {
                        vm.resume()
                    }
                Section("Напоминания")
                for ((key, label) in
                    listOf("bill" to "Платёж завтра", "stale" to "Обновление выписки")) {
                    Line(label, if (flag(key)) "Вкл" else "Выкл") {
                        vm.setting(key, !flag(key))
                        if (!flag(key))
                            permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
                        else cancelReminder(vm.app, key)
                    }
                }
                if (d.optBoolean("backup_stale")) Caption("Нет доступной резервной копии за последние сутки")
                val verified = runCatching {
                    java.time.Instant.parse(d.text("backup_verified_at"))
                        .atZone(java.time.ZoneId.systemDefault())
                        .format(java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm"))
                }.getOrDefault("нет данных")
                Caption("Последнее пробное восстановление — $verified")
                Section("Счета")
                accounts.forEachIndexed { i, r ->
                    val a = d.list("balances")[i]
                    Line(
                        r.text("name"),
                        if (a.isNull("balance")) "Неизвестно" else amount(a.optLong("balance")),
                    ) {
                        open("Счёт", r)
                    }
                }
                Line("Добавить счёт") { open("Счёт", obj()) }
                Line("Отчёты") { open("Отчёты", obj()) }
                Line("Шаблон месяца") { open("Шаблон", book.getJSONObject("schedules")) }
                Line("Правила") { open("Правила", obj()) }
                Line("Сверка месяца") { open("Сверка месяца", d.getJSONObject("plan")) }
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
        "Сверка месяца" -> {
            Line("Ожидается", amount(d.optLong("expected")))
            Line("Резервы", amount(d.optLong("pending")))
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
            save(if (s == "Шаблон") "schedules" else "plans/" + d.text("month")) {
                val plan = data()
                plan.put("target", n("target"))
                for (k in limits.keys()) if (values.containsKey("limit" + k))
                    plan.getJSONObject("limits").put(k, n("limit" + k))
                plan.list("items").forEach { i ->
                    val key = i.text("id")
                    if (values.containsKey("sum" + key)) i.put("amount", n("sum" + key))
                    if (values.containsKey("day" + key)) i.put("date", nullable(v("day" + key)))
                }
                plan
            }
        }
        "Расчёт",
        "Отчёты" -> {
            mapOf(
                    "income" to "Доходы",
                    "received" to "Получено",
                    "actual" to "Чистые расходы",
                    "pending" to "Обязательства",
                    "target" to "Накопления",
                    "variable" to "Лимиты",
                    "daily" to "На день",
                    "free" to "Сверх плана",
                    "average" to "Средний чек",
                    "result" to "Итог месяца",
                )
                .forEach { (k, title) -> Line(title, amount(d.optLong(k))) }
            if (s == "Отчёты") {
                val period = YearMonth.parse(d.text("month"))
                var compare by remember { mutableStateOf(period.minusMonths(1)) }
                var other by remember { mutableStateOf<JSONObject?>(null) }
                var failure by remember { mutableStateOf(false) }
                val days =
                    if (d.text("server_date").startsWith(d.text("month")))
                        d.text("server_date").takeLast(2)
                    else ""
                LaunchedEffect(compare) {
                    other = null
                    failure = false
                    try {
                        other = vm.report(compare.toString(), days)
                    } catch (e: Exception) {
                        if (e is CancellationException) throw e
                        failure = true
                    }
                }
                Section("Сравнить с " + compare.toString())
                Row {
                    TextButton({ compare = compare.minusMonths(1) }) { Text("‹ Месяц") }
                    TextButton({ compare = compare.plusMonths(1) }) { Text("Месяц ›") }
                }
                if (failure) Caption("Нет данных")
                other?.let { v ->
                    if (days.isNotEmpty()) Caption("По " + days + " число")
                    Line("Расходы", amount(v.optLong("gross")))
                    Line("Изменение", amount(d.optLong("gross") - v.optLong("gross")))
                    val a = d.getJSONObject("spent")
                    val b = v.getJSONObject("spent")
                    (a.keys().asSequence() + b.keys().asSequence()).distinct().forEach { k ->
                        Line(k, amount(a.optLong(k)) + " / " + amount(b.optLong(k)))
                    }
                }
            }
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
                    if (t.isNull("balance")) "Неизвестно" else amount(t.optLong("balance")),
                    "Списания " + amount(t.optLong("out")),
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
            save(if (id.isBlank()) "transactions" else "transactions/$id") {
                val sum = parse(v("amount", price))
                require(sum > 0)
                data()
                    .put("kind", type)
                    .put("date", v("date", iso))
                    .put(
                        "amount",
                        if (
                            type == "income" ||
                                type == "unknown" ||
                                type == "refund" ||
                                type == "transfer" && r.optLong("amount") > 0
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
            options("account", names, account)
            if (type == "transfer") {
                Caption("Куда")
                options("peer", names, r.text("peer"))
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
            if (id.isNotEmpty())
                Action("Повторить") {
                    open(
                        "Операция",
                        obj(
                            "amount" to r.optLong("amount"),
                            "kind" to kind,
                            "account" to account,
                            "category" to cat,
                            "date" to today,
                        ),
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
                Action("Создать оплату") {
                    open(
                        "Операция",
                        obj(
                            "item" to id,
                            "account" to account,
                            "amount" to r.optLong("amount") - r.optLong("fact"),
                            "date" to r.text("date").ifEmpty { today },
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
            field("checked", "Дата сверки")
            number("bank_balance", "По данным банка ₽")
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
            number("amount", "Стоимость ₽")
            number("allocated", "Выделено ₽")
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
                val rows = result.list("rows")
                Line("Счёт", names[result.text("account")] ?: account)
                val profileName =
                    v(
                        "profile_name",
                        v("profile")
                            .takeIf { it.startsWith(result.text("account") + ":") }
                            ?.substringAfter(":")
                            .orEmpty(),
                    )
                if (result.optBoolean("pdf")) Line("Документ", "Справка Т-Банка")
                else if (profileName.isNotBlank()) Line("Профиль", profileName)
                result.optJSONArray("period")?.let {
                    if (it.length() == 2) Caption(it.optString(0) + " — " + it.optString(1))
                }
                Line("Строк", rows.size.toString())
                Line("Повторы", rows.count { it.optBoolean("duplicate") }.toString())
                Line(
                    "Новые",
                    rows.count { !it.optBoolean("duplicate") && it.isNull("candidate") }.toString(),
                )
                Line("Приход", amount(result.optLong("income")))
                Line("Списания", amount(result.optLong("out")))
                Caption(
                    if (result.optBoolean("verified")) "Контрольные суммы совпали"
                    else "Контрольные суммы не сверены"
                )
                var take by remember { mutableIntStateOf(0) }
                if (rows.isNotEmpty())
                    Line("Строки документа", if (take == 0) "Показать" else "Скрыть") {
                        take = if (take == 0) 30 else 0
                    }
                rows.take(take).forEach { t ->
                    val source =
                        if (t.optInt("page") > 0) "стр. " + t.text("page")
                        else "№ " + t.text("line")
                    Line(
                        t.text("name"),
                        amount(t.optLong("amount")),
                        source + " · " + t.text("date") + " " + t.text("time"),
                    )
                }
                if (take in 1 until rows.size) Line("Ещё строки") { take += 30 }
                val candidates =
                    rows.filter { !it.isNull("candidate") && !it.optBoolean("duplicate") }
                candidates.forEach { t ->
                    Caption(t.text("name") + " " + amount(t.optLong("amount")))
                    options(t.text("id"), mapOf("skip" to "Повтор", "new" to "Новая"), "")
                }
                rows
                    .filter { it.has("matches") || it.has("transfers") }
                    .forEach { t ->
                        Caption(t.text("name") + " · " + amount(t.optLong("amount")))
                        options(
                            "link" + t.text("id"),
                            mapOf("" to "Не связывать") +
                                t.list("matches").associate { it.text("id") to it.text("name") } +
                                t.list("transfers").associate {
                                    it.text("id") to
                                        ("Перевод " + it.text("name") + " " + it.text("date"))
                                },
                            "",
                        )
                    }
                val choices =
                    obj(
                        "decisions" to
                            JSONObject(
                                candidates
                                    .mapNotNull { t ->
                                        val key = t.text("id")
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
                val closed = (result.optJSONArray("closed")?.length() ?: 0) > 0
                var diff by remember(choices.toString()) { mutableStateOf<JSONObject?>(null) }
                val scope = rememberCoroutineScope()
                if (result.optBoolean("applied")) Caption("Уже применено")
                else if (closed && diff == null)
                    Action("Проверить закрытые месяцы") {
                        scope.launch {
                            runCatching { vm.importDiff(result.text("id"), choices) }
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
                            "imports/" + result.text("id") + "/apply",
                            choices.put("reopen", closed),
                            close,
                        )
                    }
                }
            }
        }
    }
}
