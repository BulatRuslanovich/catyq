package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import org.json.JSONObject

internal val transactionTypes =
    mapOf(
        "expense" to "Расход",
        "income" to "Доход",
        "transfer" to "Перевод",
        "refund" to "Возврат",
    )

internal val ApiContract.Transaction.review: Boolean
    get() = kind == "unknown" || category == "Без категории"

internal val ApiContract.Transaction.canCategorize: Boolean
    get() = kind == "expense" && parts.isEmpty()

// Repeating always opens a new draft. Never reuse IDs or links to a scheduled payment.
internal fun repeatDraft(record: JSONObject, dashboard: JSONObject): JSONObject {
    val draft = obj()
    for (field in listOf("amount", "kind", "account", "name", "note", "category")) draft.put(
        field,
        record.opt(field),
    )
    when (record.text("kind")) {
        "refund" -> draft.put("original", record.text("original"))
        "transfer" ->
            draft.put(
                "peer",
                record.text("peer").ifBlank {
                    dashboard
                        .list("rows")
                        .firstOrNull { it.text("id") == record.text("original") }
                        ?.text("account")
                        .orEmpty()
                },
            )
    }
    return draft
}

private val shortDate = DateTimeFormatter.ofPattern("dd MMM", ru)

@Composable
internal fun OperationRecord(
    row: ApiContract.Transaction,
    selecting: Boolean,
    selected: Boolean,
    toggle: () -> Unit,
    edit: () -> Unit,
    repeat: () -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val type = transactionTypes[row.kind] ?: "Проверить"
    val title = row.name.ifBlank { type }
    val label = if (row.review) "Проверить" else row.category.ifBlank { type }
    val tint = if (row.review) c.error else c.onSurfaceVariant
    val mark =
        when {
            row.review -> R.drawable.alert
            row.kind == "income" -> R.drawable.received
            row.kind == "transfer" -> R.drawable.exchange
            row.kind == "refund" -> R.drawable.refund
            row.category == "Продукты" -> R.drawable.basket
            row.category == "Машина" -> R.drawable.car
            else -> R.drawable.wallet
        }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Row(
            Modifier.weight(1f)
                .heightIn(min = 72.dp)
                .then(
                    if (selecting)
                        Modifier.toggleable(
                            selected,
                            enabled = row.canCategorize,
                            role = Role.Checkbox,
                        ) {
                            toggle()
                        }
                    else Modifier.clickable(onClick = edit)
                )
                .padding(vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (selecting && row.canCategorize) Checkbox(selected, null)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(
                    title,
                    fontSize = 15.sp,
                    lineHeight = 19.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (row.review) c.error else c.onSurface,
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        LocalDate.parse(row.date).format(shortDate),
                        color = c.onSurfaceVariant,
                        fontSize = 12.sp,
                        lineHeight = 16.sp,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(painterResource(mark), null, Modifier.size(15.dp), tint)
                        Text(label, color = tint, fontSize = 12.sp, lineHeight = 16.sp)
                    }
                }
            }
            val incoming = row.amount > 0 && !LocalPrivacy.current
            Price(
                (if (incoming) "+" else "") + amount(row.amount),
                Modifier.widthIn(max = 145.dp),
                15,
                if (incoming) c.tertiary else c.onSurface,
            )
        }
        if (!selecting)
            IconButton(onClick = repeat) {
                Icon(
                    painterResource(R.drawable.repeat_operation),
                    "Повторить · $title",
                    Modifier.size(21.dp),
                    c.onSurfaceVariant,
                )
            }
    }
    HorizontalDivider()
}

@Composable
internal fun SheetForm.Categorize() {
    val ids = record.getJSONArray("ids")
    TextEntry("category", "Категория")
    Choices(dashboard.list("categories").map { it.text("name") }, value("category")) {
        values["category"] = it
    }
    Action("Применить") {
        val category = value("category").trim()
        if (category.isEmpty()) vm.error.value = "Укажите категорию"
        else vm.save("categories", obj("ids" to ids, "category" to category), close)
    }
}
