package ru.catyq.app

import androidx.compose.runtime.*
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Confirm only the draft for which the server returned a preview. */
@Composable
internal fun BudgetReview(
    vm: Model,
    path: String,
    inputs: Any,
    data: () -> JSONObject,
    quick: Boolean = false,
    confirm: @Composable (JSONObject) -> Unit,
) {
    key(path, inputs) {
        var preview by remember { mutableStateOf<JSONObject?>(null) }
        var error by remember { mutableStateOf("") }
        val scope = rememberCoroutineScope()
        val result = preview
        if (result == null) {
            if (error.isNotEmpty()) Caption(error)
            Action(if (quick) "Рассчитать лимит" else "Проверить расчёт") {
                scope.launch {
                    runCatching { vm.preview(data(), path) }
                        .onSuccess { preview = it }
                        .onFailure { error = "Проверьте суммы, даты и подключение к серверу" }
                }
            }
        } else {
            if (quick) {
                val q = result.getJSONObject("day_budget")
                Line("Лимит на сегодня", amount(q.getLong("remaining")))
                Line("Доступно на ${q.getInt("days")} дн.", amount(q.getLong("available")))
                if (q.getLong("available") < 0L) Caption("Резерв больше остатка на карте")
            } else {
                DayPreview(result)
                Line("До конца месяца", amount(result.getLong("forecast")))
                Line("В день до конца месяца", amount(result.getLong("daily")))
                Line("Лимиты", amount(result.getLong("variable")))
                Line("Сверх плана", amount(result.getLong("free")))
            }
            confirm(result)
        }
    }
}
