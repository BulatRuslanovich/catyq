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
    confirm: @Composable (JSONObject) -> Unit,
) {
    key(path, inputs) {
        var preview by remember { mutableStateOf<JSONObject?>(null) }
        var error by remember { mutableStateOf("") }
        val scope = rememberCoroutineScope()
        val result = preview
        if (result == null) {
            if (error.isNotEmpty()) Caption(error)
            Action("Проверить расчёт") {
                scope.launch {
                    runCatching { vm.preview(data(), path) }
                        .onSuccess { preview = it }
                        .onFailure { error = "Проверьте суммы, даты и подключение к серверу" }
                }
            }
        } else {
            Line("Доступно сейчас", amount(result.getLong("available")))
            Line("До конца месяца", amount(result.getLong("forecast")))
            Line("На день", amount(result.getLong("daily")))
            Line("Лимиты", amount(result.getLong("variable")))
            Line("Сверх плана", amount(result.getLong("free")))
            confirm(result)
        }
    }
}
