package ru.catyq.app

import org.json.JSONObject

// Preserve fields that are not displayed when reopening a record for editing.
internal class DashboardState(val dashboard: ApiContract.Dashboard?, val raw: JSONObject) {
    fun edit(section: String, id: String): JSONObject {
        val source = if (section == "accounts") raw.getJSONObject("book") else raw
        return source.list(section).first { it.text("id") == id }
    }

    fun category(name: String) = raw.list("categories").first { it.text("name") == name }

    val plan
        get() = raw.getJSONObject("plan")

    val book
        get() = raw.getJSONObject("book")

    val schedules
        get() = book.getJSONObject("schedules")
}
