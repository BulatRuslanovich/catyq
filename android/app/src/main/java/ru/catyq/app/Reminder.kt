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
    c.getSystemService(AlarmManager::class.java).cancel(intent(c, key))
    c.getSystemService(NotificationManager::class.java).cancel(key.hashCode())
}

fun cancelReminders(c: Context) {
    listOf("bill", "stale").forEach { cancelReminder(c, it) }
}

fun reminders(c: Context, d: JSONObject, p: Preferences) {
    val book = d.getJSONObject("book")
    val zone = ZoneId.of(book.text("zone"))
    val today = LocalDate.parse(d.text("today"))
    val next =
        d.list("items")
            .filter { it.optLong("left") > 0 && it.text("kind") != "income" && !it.isNull("date") }
            .map { LocalDate.parse(it.text("date")).minusDays(1) }
            .filter { it >= today }
            .minOrNull()
    val stale =
        book
            .list("accounts")
            .map {
                if (it.isNull("checked")) today
                else LocalDate.parse(it.text("checked")).plusDays(d.optLong("freshness", 7) + 1)
            }
            .minOrNull()
    for ((key, date) in listOf("bill" to next, "stale" to stale)) {
        val alarm = c.getSystemService(AlarmManager::class.java)
        if (date == null || p[booleanPreferencesKey(key)] != true) {
            alarm.cancel(intent(c, key))
            continue
        }
        val last = c.getSharedPreferences("alerts", 0).getString(key, null)
        val whenAt =
            date
                .coerceAtLeast(if (last == today.toString()) today.plusDays(1) else today)
                .atTime(10, 0)
                .atZone(zone)
                .toInstant()
                .toEpochMilli()
        if (key == "bill" && date == today && last == today.toString()) continue
        alarm.set(
            AlarmManager.RTC,
            whenAt.coerceAtLeast(System.currentTimeMillis() + 5000),
            intent(c, key),
        )
    }
}

class Reminder : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (
            c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
        )
            return
        val key = i.action ?: return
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
                .setContentText(
                    if (key == "bill") "Проверьте план на завтра" else "Пора обновить выписку"
                )
                .setSmallIcon(R.drawable.calendar)
                .setContentIntent(launch)
                .setAutoCancel(true)
                .setVisibility(Notification.VISIBILITY_SECRET)
                .build(),
        )
        c.getSharedPreferences("alerts", 0).edit {
            putString(key, LocalDate.now().toString())
        }
    }
}
