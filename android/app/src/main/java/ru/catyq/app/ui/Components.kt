package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.input.*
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
        fontWeight = if (LocalManga.current) FontWeight.ExtraBold else FontWeight.Bold,
        letterSpacing = (-.035f * size).sp,
        fontStyle = if (LocalManga.current || s == "Catyq") FontStyle.Italic else FontStyle.Normal,
    )
}

@Composable
fun Caption(s: String) {
    Text(
        s,
        fontSize = 13.sp,
        lineHeight = 17.sp,
        color = LocalContentColor.current.copy(alpha = .74f),
    )
}

@Composable
fun Section(s: String) {
    Heading(s, Modifier.padding(top = 18.dp, bottom = 8.dp), 19)
}

@Composable
fun Line(s: String, v: String = "", sub: String = "", click: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = 48.dp)
            .then(if (click != null) Modifier.clickable { click() } else Modifier)
            .padding(vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(s, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            if (sub.isNotEmpty()) Caption(sub)
        }
        Text(v, Modifier.widthIn(max = 150.dp), fontWeight = FontWeight.Bold)
        if (click != null) Text("  ›", fontSize = 22.sp)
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
    Button(
        fn,
        Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(vertical = 3.dp),
        shape = RoundedCornerShape(if (LocalManga.current) 8.dp else 15.dp),
    ) {
        Text(
            label,
            fontWeight = FontWeight.Bold,
            fontStyle = if (LocalManga.current) FontStyle.Italic else FontStyle.Normal,
        )
    }
}

@Composable
fun Choices(options: List<String>, chosen: String, set: (String) -> Unit) {
    Row(
        Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        options.forEach {
            FilterChip(
                chosen == it,
                { set(it) },
                { Text(it) },
                modifier = Modifier.heightIn(min = 48.dp),
            )
        }
    }
}
