package ru.catyq.app

import androidx.compose.runtime.*
import org.json.*

// One field map survives recomposition of the keyed sheet. Keep the original JSON
// for edits so fields omitted from the dashboard summary round-trip unchanged.
internal class SheetForm(
    val title: String,
    val record: JSONObject,
    val dashboard: JSONObject,
    val vm: Model,
    val art: Boolean,
    val open: Open,
    val close: () -> Unit,
    val values: MutableMap<String, String>,
) {
    val book = dashboard.getJSONObject("book")
    val accounts = book.list("accounts")
    val today =
        if (dashboard.text("month") == dashboard.text("server_date").take(7))
            dashboard.text("today")
        else dashboard.text("month") + "-01"
    val id = record.text("id")

    fun value(k: String, initial: String = "") = values[k] ?: initial

    fun cash(k: String): String {
        val source = if (record.isNull(k)) record.optJSONObject("trip") ?: record else record
        if (title == "Событие" && k == "amount" && !record.isNull("estimate"))
            return record.getLong("estimate").toBigDecimal().movePointLeft(2).toPlainString()
        return if (source.isNull(k)) ""
        else source.optLong(k).toBigDecimal().movePointLeft(2).toPlainString()
    }

    fun kopecks(k: String) = parse(value(k, cash(k)).ifBlank { "0" })

    @Composable
    fun TextEntry(
        k: String,
        label: String,
        initial: String = record.text(k),
        decimal: Boolean = false,
    ) {
        Field(label, value(k, initial), decimal) { values[k] = it }
    }

    @Composable
    fun AmountEntry(k: String, label: String) {
        TextEntry(k, label, cash(k), true)
    }

    @Composable
    fun OptionPicker(k: String, map: Map<String, String>, initial: String) {
        Choices(map.values.toList(), map[value(k, initial)] ?: "") { name ->
            values[k] = map.entries.first { it.value == name }.key
        }
    }

    val account =
        record.text("account").ifEmpty {
            book.optJSONObject("preferences")?.text("favorite")?.takeIf { it.isNotBlank() }
                ?: accounts.first().text("id")
        }
    val names = accounts.associate { it.text("id") to it.text("name") }
    val iso = record.text("date").ifEmpty { if (id.isEmpty()) today else "" }

    fun nullable(x: String): Any = if (x.isBlank()) JSONObject.NULL else x

    val goals =
        mapOf("" to "Без цели") +
            dashboard.list("goals").associate { it.text("id") to it.text("name") }
    val goal
        get() = value("goal", record.text("goal"))

    val price = cash("amount").removePrefix("-")

    fun data() = JSONObject(record.toString())

    @Composable
    fun SaveAction(path: String, make: () -> JSONObject) {
        Action("Сохранить") {
            runCatching { vm.save(path, make(), close) }
                .onFailure { vm.error.value = "Проверьте введённые значения" }
        }
    }
}
