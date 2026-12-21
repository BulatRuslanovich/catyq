package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import java.time.*
import java.time.format.TextStyle

@Composable
internal fun WeekStrip(
    d: ApiContract.Dashboard,
    selection: String? = null,
    choose: (String) -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    val home = selection == null
    val period = YearMonth.parse(d.month)
    val today = LocalDate.parse(d.serverDate ?: d.today)
    val anchor = selection?.takeIf { it.isNotEmpty() }?.let(LocalDate::parse) ?: today
    val start =
        when {
            home -> today
            YearMonth.from(anchor) != period -> period.atDay(1)
            else -> period.atDay((anchor.dayOfMonth - 1).coerceIn(1, period.lengthOfMonth() - 6))
        }
    val marked = d.items.orEmpty().filter { it.left != 0L }.mapNotNull { it.date }.toMutableSet()
    if (home) {
        d.dayBudget?.events?.forEach { marked.add(it.date) }
        d.salary?.let { marked.add(it) }
    }
    if (home && manga) {
        HorizontalDivider(thickness = 2.dp, color = c.onSurface)
        Spacer(Modifier.height(8.dp))
    }
    Row(
        Modifier.fillMaxWidth()
            .then(
                if (home && !manga)
                    Modifier.background(c.surfaceVariant, RoundedCornerShape(18.dp)).padding(4.dp)
                else Modifier
            ),
        horizontalArrangement = Arrangement.spacedBy(if (home) 5.dp else 8.dp),
    ) {
        repeat(7) { i ->
            val date = start.plusDays(i.toLong())
            val iso = date.toString()
            val active = if (home) i == 0 else selection == iso
            val shape = if (manga) RoundedCornerShape(1.dp) else controlShape()
            val name =
                date.dayOfWeek.getDisplayName(TextStyle.SHORT, ru).replaceFirstChar {
                    it.uppercase()
                }
            val label = name + " " + dateLabel(iso) + if (iso in marked) ", есть события" else ""
            val skewed = home && manga && active
            Column(
                Modifier.weight(1f)
                    .drawWithContent {
                        drawContext.canvas.withSave {
                            if (skewed) {
                                drawContext.canvas.translate(3.dp.toPx(), 0f)
                                drawContext.canvas.skew(-.1f, 0f)
                            }
                            drawContent()
                        }
                    }
                    .clip(shape)
                    .background(if (active) c.primary else Color.Transparent)
                    .then(
                        if (!active && today == date) Modifier.border(1.5.dp, c.primary, shape)
                        else Modifier
                    )
                    .semantics {
                        contentDescription = label
                        selected = active
                    }
                    .clickable { choose(if (!home && active) "" else iso) }
                    .heightIn(min = if (home) 56.dp else 64.dp)
                    .padding(top = 5.dp, bottom = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                val tint = if (active) c.onPrimary else c.onSurface
                Text(
                    name,
                    fontSize = if (home) 11.sp else 13.sp,
                    lineHeight = 16.sp,
                    color = if (active || !home) tint else c.onSurfaceVariant,
                )
                Text(
                    date.dayOfMonth.toString(),
                    fontFamily = if (manga && home) oswald else null,
                    fontWeight = FontWeight.Bold,
                    fontSize = 17.sp,
                    lineHeight = 22.sp,
                    color = tint,
                )
                Spacer(Modifier.height(3.dp))
                val dot =
                    when {
                        iso !in marked -> Color.Transparent
                        active || !home -> tint
                        else -> c.secondary
                    }
                Spacer(Modifier.size(5.dp).background(dot, CircleShape))
            }
        }
    }
}

@Composable
internal fun SectionLink(title: String, link: String, action: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().padding(top = 19.dp, bottom = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Heading(title, Modifier.weight(1f), 21)
        TextButton(onClick = action, contentPadding = PaddingValues(horizontal = 2.dp)) {
            Text(
                link + "  →",
                color = c.secondary,
                fontSize = 13.sp,
                lineHeight = 17.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@Composable
internal fun Expandable(
    title: String,
    total: String = "",
    icon: Int? = null,
    forecast: Boolean = false,
    content: @Composable ColumnScope.() -> Unit,
) {
    var expanded by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    @Composable
    fun label(modifier: Modifier) {
        Text(
            title,
            modifier,
            color = if (forecast || icon == null) c.onSurface else c.onSurfaceVariant,
            fontSize = 15.sp,
            lineHeight = 19.sp,
            fontWeight = if (forecast || icon == null) FontWeight.SemiBold else FontWeight.Medium,
        )
    }
    @Composable
    fun value(modifier: Modifier) {
        if (forecast) Caption(total)
        else if (total.endsWith("₽")) Price(total, modifier, 17)
        else Text(total, modifier, fontWeight = FontWeight.Bold, fontSize = 15.sp)
    }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val width = maxWidth.value / LocalDensity.current.fontScale
        val stack = total.isNotEmpty() && (width < 255f || (width < 320f && total.length > 12))
        Row(
            Modifier.fillMaxWidth()
                .heightIn(min = if (forecast) 52.dp else 60.dp)
                .semantics { stateDescription = if (expanded) "Развёрнуто" else "Свёрнуто" }
                .clickable(role = Role.Button) { expanded = !expanded }
                .padding(vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null)
                Icon(
                    painterResource(icon),
                    null,
                    Modifier.size(if (forecast) 20.dp else 23.dp),
                    c.primary,
                )
            if (stack)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    label(Modifier)
                    value(Modifier)
                }
            else {
                label(Modifier.weight(1f))
                if (total.isNotEmpty()) value(Modifier.widthIn(max = 140.dp))
            }
            Chevron(expanded)
        }
    }
    if (expanded)
        Column(
            Modifier.fillMaxWidth().padding(start = 6.dp, end = 6.dp, bottom = 12.dp),
            content = content,
        )
    HorizontalDivider()
}
