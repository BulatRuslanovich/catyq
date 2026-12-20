package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*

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
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    var filters by rememberSaveable { mutableStateOf(false) }
    val filtered = scope != "Все" || bank != "Все счета"
    var limit by rememberSaveable(d.month) { mutableIntStateOf(100) }
    val matches =
        remember(search, d, scope, bank) {
            rows
                .filter { t ->
                    val account = accounts.firstOrNull { it.id == t.account }?.name.orEmpty()
                    (bank == "Все счета" || account == bank) &&
                        (scope == "Все" ||
                            scope == "Бюджет" && t.kind != "transfer" ||
                            scope == "Проверить" && t.review) &&
                        (search.isBlank() ||
                            listOf(
                                    t.category,
                                    t.date,
                                    t.note,
                                    t.name,
                                    transactionTypes[t.kind].orEmpty(),
                                    t.parts,
                                    money(t.amount),
                                    account,
                                )
                                .joinToString(" ")
                                .contains(search, true))
                }
                .sortedByDescending { it.date }
        }
    var selecting by remember(d.month, d.version, hidden) { mutableStateOf(false) }
    var picked by remember(selecting, matches) { mutableStateOf(emptySet<String>()) }
    Banner(manga, 120.dp) {
        Column(
            Modifier.fillMaxWidth().padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            for ((label, key) in
                listOf(
                    "Расходы" to "gross",
                    "Получено" to "received",
                    "Средний чек" to "average",
                )) {
                val first = key == "gross"
                Row(
                    Modifier.fillMaxWidth().padding(bottom = if (first) 6.dp else 0.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        label,
                        Modifier.weight(1f),
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Text(
                        if (state.raw.isNull(key) && !hidden) "Нет данных"
                        else amount(state.raw.optLong(key)),
                        Modifier.widthIn(max = 190.dp).drawBehind {
                            if (first && manga)
                                brushStroke(
                                    Color(0xffff4732),
                                    0f,
                                    size.height + 1.dp.toPx(),
                                    size.width,
                                    5.dp.toPx(),
                                )
                        },
                        fontSize = if (first) 23.sp else 17.sp,
                        autoSize =
                            TextAutoSize.StepBased(
                                minFontSize = 12.sp,
                                maxFontSize = if (first) 23.sp else 17.sp,
                            ),
                        lineHeight = 1.15.em,
                        maxLines = 1,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = (-.04).em,
                        fontStyle = if (manga) FontStyle.Italic else FontStyle.Normal,
                    )
                }
            }
        }
    }
    Row(
        Modifier.fillMaxWidth().padding(vertical = 15.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (!hidden) {
            val field =
                if (manga)
                    Modifier.drawBehind {
                            drawLine(
                                c.onSurface,
                                Offset(0f, size.height - 1.dp.toPx()),
                                Offset(size.width, size.height - 1.dp.toPx()),
                                2.dp.toPx(),
                            )
                        }
                        .clipToBounds()
                else Modifier.background(c.surfaceVariant, CircleShape)
            BasicTextField(
                search,
                { search = it },
                Modifier.weight(1f).then(field).heightIn(min = 48.dp).semantics {
                    contentDescription = "Поиск операций"
                },
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface),
                cursorBrush = SolidColor(c.primary),
                singleLine = true,
                decorationBox = { fieldContent ->
                    Row(
                        Modifier.padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        Icon(painterResource(R.drawable.search), null, Modifier.size(18.dp))
                        Box(Modifier.weight(1f)) {
                            if (search.isEmpty()) Text("Поиск", color = c.onSurfaceVariant)
                            fieldContent()
                        }
                    }
                },
            )
        }
        IconButton(
            { filters = !filters },
            Modifier.size(48.dp)
                .border(
                    if (filters || filtered) 2.dp else 1.dp,
                    if (filters || filtered) c.primary
                    else if (manga) c.onSurface else c.surfaceVariant,
                    controlShape(),
                ),
            shape = controlShape(),
            colors =
                IconButtonDefaults.filledIconButtonColors(
                    containerColor = c.surfaceVariant,
                    contentColor = c.onSurface,
                ),
        ) {
            Icon(painterResource(R.drawable.filters), "Фильтры", Modifier.size(18.dp))
        }
        if (hidden) Text("Фильтры")
        if (!hidden && (selecting || matches.any { it.canCategorize })) {
            OutlinedButton(
                onClick = { selecting = !selecting },
                modifier = Modifier.heightIn(min = 48.dp),
                shape = controlShape(),
                contentPadding = PaddingValues(horizontal = 10.dp),
                border = BorderStroke(1.dp, if (manga) c.onSurface else c.outlineVariant),
            ) {
                Text(
                    if (selecting) "Отмена" else "Выбрать",
                    fontWeight = FontWeight.Bold,
                    color = c.onSurface,
                )
            }
        }
    }
    if (filters) {
        Choices(listOf("Все счета") + accounts.map { it.name }, bank) { bank = it }
        Segments(listOf("Все", "Бюджет", "Проверить"), scope) { scope = it }
    } else if (filtered)
        Line("$bank · $scope", "Сбросить") {
            scope = "Все"
            bank = "Все счета"
        }
    if (picked.isNotEmpty())
        Action("Изменить категорию · " + picked.size) {
            open("Категоризация", obj("ids" to org.json.JSONArray(picked.toList())))
        }
    matches.take(limit).forEach { row ->
        val id = requireNotNull(row.id)
        OperationRecord(
            row,
            selecting,
            id in picked,
            toggle = { picked = if (id in picked) picked - id else picked + id },
            edit = { open("Операция", state.edit("rows", id)) },
            repeat = { open("Операция", repeatDraft(state.edit("rows", id), state.raw)) },
        )
    }
    if (matches.size > limit) Line("Показано $limit из " + matches.size, "Ещё 100") { limit += 100 }
    if (matches.isEmpty()) {
        Column(
            Modifier.fillMaxWidth().padding(vertical = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(
                painterResource(R.drawable.transfers),
                null,
                Modifier.size(32.dp),
                c.onSurfaceVariant,
            )
            Section(if (rows.isEmpty()) "За месяц ещё нет операций" else "Ничего не найдено")
            if (rows.isNotEmpty())
                TextButton({
                    scope = "Все"
                    bank = "Все счета"
                    search = ""
                }) {
                    Text("Сбросить фильтры")
                }
        }
    }
    TextButton(pick, Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Icon(painterResource(R.drawable.upload), null, Modifier.size(16.dp), c.onSurfaceVariant)
        Text("  Загрузить выписку", color = c.onSurfaceVariant)
    }
}
