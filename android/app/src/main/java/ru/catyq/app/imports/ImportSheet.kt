package ru.catyq.app

import androidx.compose.runtime.*
import kotlinx.coroutines.*
import org.json.*

@Composable
internal fun SheetForm.ImportHistory() {
    dashboard.list("imports").forEach { batch ->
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

@Composable
internal fun SheetForm.ImportStatement() {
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
        OptionPicker("account", names, account)
        val prefix = value("account", account) + ":"
        val keys = profiles.keys().asSequence().filter { it.startsWith(prefix) }.toList()
        if (keys.isNotEmpty())
            OptionPicker(
                "profile",
                keys.associateWith { it.substringAfter(":") } + ("" to "Новый профиль"),
                "",
            )
        val profile = profiles.optJSONObject(value("profile").takeIf { it in keys } ?: "") ?: obj()
        var mapping by remember { mutableStateOf(false) }
        Line("Сопоставление колонок", if (mapping) "Скрыть" else "Настроить") { mapping = !mapping }
        if (mapping) {
            TextEntry("profile_name", "Имя профиля", value("profile").substringAfter(":"))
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
                .forEach { (k, title) -> TextEntry(k, title, profile.text(k)) }
            OptionPicker(
                "invert",
                mapOf("true" to "Обратный знак", "false" to "Обычный знак"),
                profile.optBoolean("invert").toString(),
            )
        }
        Caption("Справка Т-Банка сверяется автоматически")
        AmountEntry("total_in", "Контрольный приход ₽")
        AmountEntry("total_out", "Контрольный расход ₽")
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
                    for (k in listOf("total_in", "total_out")) if (value(k).isNotBlank())
                        mapping.put(k, kopecks(k))
                    vm.upload(value("account", account), mapping)
                }
                .onFailure { vm.error.value = "Проверьте суммы" }
        }
    } else {
        val rows = result.rows
        Line("Счёт", names[result.account] ?: account)
        val profileName =
            value(
                "profile_name",
                value("profile")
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
            if (result.verified) "Контрольные суммы совпали" else "Контрольные суммы не сверены"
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
            OptionPicker(t.id, mapOf("skip" to "Повтор", "new" to "Новая"), "")
        }
        if (rows.any { it.sources.isNotEmpty() }) {
            Section("Откуда пришли деньги на карту?")
            Caption(
                "Для своих пополнений выберите «С накопительного». Учтём оба счёта, резерв останется прежним. Покупки попадут в расходы сами."
            )
        }
        rows
            .filter {
                it.matches.isNotEmpty() || it.transfers.isNotEmpty() || it.sources.isNotEmpty()
            }
            .forEach { t ->
                Caption(t.name + " · " + amount(t.amount) + " · " + t.date)
                OptionPicker(
                    "link" + t.id,
                    mapOf("" to if (t.sources.isEmpty()) "Не связывать" else "Разобрать позже") +
                        t.sources.associate { "saving:$it" to "С накопительного · " + names[it] } +
                        t.matches.associate { it.id to it.name } +
                        t.transfers.associate { it.id to ("Перевод " + it.name + " " + it.date) },
                    "",
                )
            }
        val sameDay =
            rows.filter { row ->
                !row.duplicate &&
                    accounts.any {
                        it.text("id") == result.account && it.text("checked") == row.date
                    }
            }
        if (sameDay.isNotEmpty())
            Caption(
                "Операции в день сверки уже входят в остаток. Для более поздней покупки или перевода выберите «После сверки»."
            )
        sameDay.forEach { row ->
            val after = value("after." + row.id).toBoolean()
            Line(row.name, amount(row.amount), if (after) "После сверки" else "Входит в остаток") {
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
                vm.save("imports/" + result.id + "/apply", choices.put("reopen", closed), close)
            }
        }
    }
}
