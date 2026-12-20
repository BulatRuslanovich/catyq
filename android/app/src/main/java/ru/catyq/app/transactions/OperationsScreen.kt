package ru.catyq.app

import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable

@Composable
internal fun OperationsScreen(state: DashboardState, open: Open, pick: () -> Unit) {
    val d = requireNotNull(state.dashboard)
    val book = d.book
    val rows = d.rows.orEmpty()
    val accounts = book.accounts
    val hidden = LocalPrivacy.current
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
    if (matches.size > limit) Line("Показано $limit из " + matches.size, "Ещё 100") { limit += 100 }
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
