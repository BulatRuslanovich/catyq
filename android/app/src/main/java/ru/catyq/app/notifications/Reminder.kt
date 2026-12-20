package ru.catyq.app

import android.app.*
import android.content.*
import android.content.pm.PackageManager
import androidx.core.content.edit
import androidx.datastore.preferences.core.*
import java.time.*
import org.json.JSONObject

private fun intent(c: Context, key: String) =
    PendingIntent.getBroadcast(
        c,
        key.hashCode(),
        Intent(c, Reminder::class.java).setAction(key),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

fun cancelReminder(c: Context, key: String) {
    c.getSharedPreferences("alerts", 0).edit {
        remove(key)
        if (key == "bill") {
            remove("dates")
            remove("zone")
        }
    }
    c.getSystemService(AlarmManager::class.java).cancel(intent(c, key))
    c.getSystemService(NotificationManager::class.java).cancel(key.hashCode())
}

fun cancelReminders(c: Context) {
    listOf("bill", "stale").forEach { cancelReminder(c, it) }
}

internal fun nextReminder(dates: Set<LocalDate>, today: LocalDate, last: String?): LocalDate? =
    dates
        .flatMap { listOf(it.minusDays(1), it) }
        .filter { it >= today && it.toString() != last }
        .minOrNull()

// Persist dates only. Re-arm the next alarm on delivery and after reboot.
private fun scheduleBills(c: Context) {
    val prefs = c.getSharedPreferences("alerts", 0)
    val dates =
        prefs.getStringSet("dates", emptySet()).orEmpty().map { LocalDate.parse(it) }.toSet()
    val zone = ZoneId.of(prefs.getString("zone", "Europe/Moscow"))
    val today = LocalDate.now(zone)
    val next = nextReminder(dates, today, prefs.getString("bill", null))
    val alarm = c.getSystemService(AlarmManager::class.java)
    if (dates.none { it == today || it == today.plusDays(1) })
        c.getSystemService(NotificationManager::class.java).cancel("bill".hashCode())
    if (next == null) {
        alarm.cancel(intent(c, "bill"))
        return
    }
    val at = next.atTime(10, 0).atZone(zone).toInstant().toEpochMilli()
    alarm.setAndAllowWhileIdle(
        AlarmManager.RTC_WAKEUP,
        at.coerceAtLeast(System.currentTimeMillis() + 5000),
        intent(c, "bill"),
    )
}

fun reminders(c: Context, d: JSONObject, p: Preferences) {
    val book = d.getJSONObject("book")
    val zone = ZoneId.of(book.text("zone"))
    val today = LocalDate.parse(d.text("server_date"))
    if (p[booleanPreferencesKey("bill")] == true) {
        val due =
            if (d.has("upcoming")) d.list("upcoming")
            else
                d.list("items").filter {
                    it.optLong("left") > 0 && it.text("kind") != "income" && !it.isNull("date")
                }
        c.getSharedPreferences("alerts", 0).edit {
            putString("zone", zone.id)
            putStringSet("dates", due.map { it.text("date") }.toSet())
        }
        scheduleBills(c)
    } else cancelReminder(c, "bill")
    if (p[booleanPreferencesKey("stale")] != true) {
        cancelReminder(c, "stale")
        return
    }
    val stale =
        book
            .list("accounts")
            .map {
                if (it.isNull("checked")) today
                else LocalDate.parse(it.text("checked")).plusDays(d.optLong("freshness", 7) + 1)
            }
            .minOrNull()
    val alarm = c.getSystemService(AlarmManager::class.java)
    if (stale == null) {
        alarm.cancel(intent(c, "stale"))
        return
    }
    val last = c.getSharedPreferences("alerts", 0).getString("stale", null)
    val whenAt =
        stale
            .coerceAtLeast(if (last == today.toString()) today.plusDays(1) else today)
            .atTime(10, 0)
            .atZone(zone)
            .toInstant()
            .toEpochMilli()
    alarm.set(
        AlarmManager.RTC,
        whenAt.coerceAtLeast(System.currentTimeMillis() + 5000),
        intent(c, "stale"),
    )
}

class Reminder : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == Intent.ACTION_BOOT_COMPLETED) {
            scheduleBills(c)
            return
        }
        if (
            c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
        )
            return
        val key = i.action ?: return
        val prefs = c.getSharedPreferences("alerts", 0)
        val today = LocalDate.now(ZoneId.of(prefs.getString("zone", ZoneId.systemDefault().id)))
        val message =
            if (key == "bill") {
                val dates = prefs.getStringSet("dates", emptySet()).orEmpty()
                val now = today.toString() in dates
                val tomorrow = today.plusDays(1).toString() in dates
                if ((!now && !tomorrow) || prefs.getString("bill", null) == today.toString()) {
                    scheduleBills(c)
                    return
                }
                when {
                    now && tomorrow -> "Проверьте платежи на сегодня и завтра"
                    now -> "Сегодня есть неоплаченные платежи"
                    else -> "Завтра есть запланированные платежи"
                }
            } else "Пора обновить выписку"
        val n = c.getSystemService(NotificationManager::class.java)
        n.createNotificationChannel(
            NotificationChannel("reminders", "Напоминания", NotificationManager.IMPORTANCE_DEFAULT)
        )
        val launch =
            PendingIntent.getActivity(
                c,
                0,
                Intent(c, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE,
            )
        n.notify(
            key.hashCode(),
            Notification.Builder(c, "reminders")
                .setContentTitle("Catyq")
                .setContentText(message)
                .setSmallIcon(R.drawable.calendar)
                .setContentIntent(launch)
                .setAutoCancel(true)
                .setVisibility(Notification.VISIBILITY_SECRET)
                .build(),
        )
        c.getSharedPreferences("alerts", 0).edit { putString(key, today.toString()) }
        if (key == "bill") scheduleBills(c)
    }
}
