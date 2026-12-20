package ru.catyq.app

import java.time.*
import java.time.format.DateTimeFormatter
import java.util.Locale
import org.json.*

val ru = Locale.forLanguageTag("ru")

fun money(n: Long): String =
    java.text.NumberFormat.getNumberInstance(ru)
        .apply {
            minimumFractionDigits = if (n % 100L == 0L) 0 else 2
            maximumFractionDigits = 2
        }
        .format(n.toBigDecimal().movePointLeft(2)) + " ₽"

fun parse(s: String) =
    s.replace(" ", "").replace(',', '.').toBigDecimal().movePointRight(2).longValueExact()

fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)

fun dateLabel(s: String) =
    if (s.isEmpty()) "Без даты"
    else LocalDate.parse(s).format(DateTimeFormatter.ofPattern("d MMMM", ru))
