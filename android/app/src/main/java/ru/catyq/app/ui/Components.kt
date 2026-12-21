package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.*

val titles = listOf("Сегодня", "Операции", "План", "Цели", "Ещё")
val moods =
    listOf(
        "Всё по плану",
        "Экономия за неделю",
        "Доход поступил",
        "Близко к лимиту",
        "Риск нехватки денег",
        "Цель достигнута",
        "Сладких снов",
    )
val LocalManga = staticCompositionLocalOf { true }
val LocalPrivacy = staticCompositionLocalOf { false }

@Composable fun amount(n: Long) = if (LocalPrivacy.current) "••••" else money(n)

@Composable
fun Heading(s: String, modifier: Modifier = Modifier, size: Int = 18) {
    Text(
        s,
        modifier,
        fontSize = size.sp,
        lineHeight = (size + 5).sp,
        fontFamily = if (LocalManga.current) oswald else nunito,
        fontWeight = if (LocalManga.current) FontWeight.Bold else FontWeight.Black,
        letterSpacing = if (LocalManga.current) (-.025).em else (-.04).em,
        fontStyle = if (LocalManga.current || s == "Catyq") FontStyle.Italic else FontStyle.Normal,
    )
}

@Composable
fun Caption(s: String) {
    Text(
        s,
        fontSize = 13.sp,
        lineHeight = 17.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
fun Section(s: String) {
    Heading(s, Modifier.padding(top = 18.dp, bottom = 8.dp), 19)
}

@Composable
internal fun Chevron(
    expanded: Boolean? = null,
    tint: Color = MaterialTheme.colorScheme.onSurfaceVariant,
) {
    Icon(
        painterResource(R.drawable.down),
        null,
        Modifier.size(if (expanded == null) 16.dp else 18.dp)
            .rotate(
                when (expanded) {
                    null -> -90f
                    true -> 180f
                    false -> 0f
                }
            ),
        tint,
    )
}

@Composable
internal fun Price(
    value: String,
    modifier: Modifier = Modifier,
    size: Int = 16,
    color: Color = LocalContentColor.current,
) {
    Text(
        value,
        modifier,
        autoSize = TextAutoSize.StepBased(minFontSize = 12.sp, maxFontSize = size.sp),
        maxLines = 1,
        lineHeight = 1.3.em,
        fontWeight = FontWeight.Bold,
        textAlign = TextAlign.End,
        letterSpacing = (-.035).em,
        color = color,
    )
}

@Composable
fun Line(
    s: String,
    v: String = "",
    sub: String = "",
    icon: Int? = null,
    click: (() -> Unit)? = null,
) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = if (icon != null || sub.isNotEmpty()) 60.dp else 48.dp)
            .then(if (click != null) Modifier.clickable(onClick = click) else Modifier)
            .padding(vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null)
            Icon(painterResource(icon), null, Modifier.size(21.dp), c.onSurfaceVariant)
        Column(Modifier.weight(1f)) {
            Text(
                s,
                fontWeight =
                    if (icon != null || sub.isNotEmpty()) FontWeight.SemiBold
                    else FontWeight.Normal,
                fontSize = if (icon == null) 14.sp else 15.sp,
            )
            if (sub.isNotEmpty()) Caption(sub)
        }
        if (v.isNotEmpty()) {
            if (v.endsWith("₽")) Price(v, Modifier.widthIn(max = 152.dp), 15)
            else
                Text(
                    v,
                    Modifier.widthIn(max = 144.dp),
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    textAlign = TextAlign.End,
                )
        }
        if (click != null) Chevron(tint = c.onSurface)
    }
    HorizontalDivider()
}

@Composable
fun Field(
    s: String,
    v: String,
    decimal: Boolean = false,
    secret: Boolean = false,
    set: (String) -> Unit,
) {
    OutlinedTextField(
        v,
        set,
        label = { Text(s) },
        singleLine = true,
        shape = controlShape(),
        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
        keyboardOptions =
            KeyboardOptions(
                keyboardType =
                    if (decimal) KeyboardType.Decimal
                    else if (secret) KeyboardType.Password else KeyboardType.Text
            ),
        visualTransformation =
            if (secret) PasswordVisualTransformation() else VisualTransformation.None,
    )
}

@Composable
fun Action(label: String, fn: () -> Unit) {
    val manga = LocalManga.current
    Button(
        fn,
        Modifier.fillMaxWidth()
            .padding(vertical = 7.dp)
            .heightIn(min = 50.dp)
            .actionShadow(MaterialTheme.colorScheme, manga),
        shape = controlShape(),
    ) {
        Text(
            label,
            fontFamily = if (manga) null else nunito,
            fontSize = 17.sp,
            lineHeight = 21.sp,
            fontWeight = if (manga) FontWeight.ExtraBold else FontWeight.Black,
            fontStyle = if (manga) FontStyle.Italic else FontStyle.Normal,
        )
    }
}

@Composable
fun Choices(options: List<String>, chosen: String, set: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    var expanded by remember(options) { mutableStateOf(false) }
    val visible =
        if (options.size <= 6 || expanded) options
        else (options.take(4) + options.filter { it == chosen }).distinct()
    FlowRow(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        visible.forEach {
            FilterChip(
                chosen == it,
                { set(it) },
                { Text(it) },
                modifier = Modifier.heightIn(min = 48.dp),
                shape = controlShape(),
                colors =
                    FilterChipDefaults.filterChipColors(
                        selectedContainerColor = c.primary,
                        selectedLabelColor = c.onPrimary,
                        labelColor = c.onSurface,
                    ),
                border = BorderStroke(1.dp, if (chosen == it) c.primary else c.outlineVariant),
            )
        }
        if (options.size > 6)
            TextButton({ expanded = !expanded }) {
                Text(if (expanded) "Свернуть" else "Ещё · " + (options.size - visible.size))
            }
    }
}

@Composable
internal fun Segments(options: List<String>, chosen: String, set: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val shape = controlShape()
    BoxWithConstraints(
        Modifier.fillMaxWidth()
            .clip(shape)
            .background(c.surfaceVariant)
            .then(if (LocalManga.current) Modifier.border(1.dp, c.onSurface, shape) else Modifier)
            .padding(4.dp)
    ) {
        val width = maxWidth.value / LocalDensity.current.fontScale
        val items =
            when {
                width < 205f -> 1
                width < 308f && options.size == 4 -> 2
                else -> options.size
            }
        FlowRow(
            Modifier.fillMaxWidth(),
            maxItemsInEachRow = items,
            horizontalArrangement = Arrangement.spacedBy(3.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            for (option in options) {
                val selected = chosen == option
                Box(
                    Modifier.weight(1f)
                        .clip(shape)
                        .background(if (selected) c.primary else Color.Transparent)
                        .selectable(selected) { set(option) }
                        .heightIn(min = 44.dp)
                        .padding(horizontal = 3.dp, vertical = 5.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        option,
                        fontSize = 14.sp,
                        lineHeight = 17.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center,
                        color = if (selected) c.onPrimary else c.onSurface,
                    )
                }
            }
        }
    }
}
