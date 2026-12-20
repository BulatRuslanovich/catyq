package ru.catyq.app

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.preferencesOf
import androidx.test.platform.app.InstrumentationRegistry
import java.time.LocalDate
import java.time.ZoneId
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test

class PaymentReminderTest {
    @Test
    fun deliveryAndCancellation() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val app = instrumentation.targetContext
        instrumentation.uiAutomation.grantRuntimePermission(
            app.packageName,
            Manifest.permission.POST_NOTIFICATIONS,
        )
        val today = LocalDate.now(ZoneId.of("Europe/Moscow"))
        val budget =
            obj(
                "server_date" to today.toString(),
                "book" to obj("zone" to "Europe/Moscow"),
                "upcoming" to
                    JSONArray()
                        .put(
                            obj(
                                "date" to today.plusDays(1).toString(),
                                "name" to "Secret",
                                "left" to 12345,
                            )
                        ),
            )
        val prefs = preferencesOf(booleanPreferencesKey("bill") to true)
        val manager = app.getSystemService(NotificationManager::class.java)
        fun bill() = manager.activeNotifications.firstOrNull { it.id == "bill".hashCode() }

        // NotificationManager publishes and removes notifications asynchronously.
        fun awaitBill(present: Boolean) {
            val deadline = android.os.SystemClock.elapsedRealtime() + 3000
            while (
                (bill() != null) != present && android.os.SystemClock.elapsedRealtime() < deadline
            ) {
                android.os.SystemClock.sleep(20)
            }
        }

        try {
            cancelReminders(app)
            reminders(app, budget, prefs)
            Reminder().onReceive(app, Intent("bill"))
            awaitBill(true)
            val n = requireNotNull(bill()).notification
            assertEquals(Notification.VISIBILITY_SECRET, n.visibility)
            assertEquals(
                "Завтра есть запланированные платежи",
                n.extras.getString(Notification.EXTRA_TEXT),
            )
            budget.put("upcoming", JSONArray())
            reminders(app, budget, prefs)
            awaitBill(false)
            assertNull(bill())
        } finally {
            cancelReminders(app)
        }
    }
}
