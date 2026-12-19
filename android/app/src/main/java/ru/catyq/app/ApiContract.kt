package ru.catyq.app

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject

/** Validate the fields used for display and retry before replacing the current budget. */
internal object ApiContract {
    private val wire = Json { ignoreUnknownKeys = true }

    @Serializable
    data class Receipt(val version: Long) {
        init { require(version >= 0) }
    }

    // No default: an absent version is invalid, an explicit null means unconfirmed.
    @Serializable
    data class RequestStatus(val version: Long?) {
        init { require(version == null || version >= 0) }
    }

    @Serializable data class ErrorBody(val code: Int, val field: String, val message: String)
    @Serializable data class Account(val id: String, val name: String)
    @Serializable data class Book(val accounts: List<Account>)
    @Serializable data class Plan(val items: List<JsonObject>, val limits: Map<String, Long>, val target: Long)

    @Serializable
    data class Transaction(
        val date: String,
        val account: String,
        val amount: Long,
        val kind: String,
        val name: String,
        val category: String,
        val id: String? = null,
    ) {
        init {
            require(account.isNotBlank() && amount in -10000000000L..10000000000L)
            require(
                when (kind) {
                    "expense" -> amount < 0
                    "transfer" -> amount != 0L
                    "refund", "income", "unknown" -> amount > 0
                    else -> false
                }
            )
        }
    }

    @Serializable data class Change(val version: Long, val data: Transaction)

    @Serializable
    data class Dashboard(
        val version: Long,
        val month: String,
        val today: String,
        val book: Book,
        val plan: Plan,
        val imports: List<JsonObject>,
        @SerialName("backup_stale") val backupStale: Boolean,
        val setup: Boolean = false,
        @SerialName("server_date") val serverDate: String? = null,
        val days: Int? = null,
        val daily: Long? = null,
        val available: Long? = null,
        val free: Long? = null,
        val gross: Long? = null,
        val actual: Long? = null,
        val rows: List<Transaction>? = null,
        val items: List<JsonObject>? = null,
        val categories: List<JsonObject>? = null,
        val balances: List<JsonObject>? = null,
        val alerts: List<String>? = null,
        val projection: List<Long>? = null,
    ) {
        init {
            require(version >= 0)
            if (!setup) {
                require(serverDate != null && days != null && days in 1..31)
                require(daily != null && available != null && free != null)
                require(gross != null && actual != null && rows != null)
                require(rows.all { !it.id.isNullOrBlank() })
                require(items != null && categories != null && balances != null)
                require(alerts != null && projection != null)
            }
        }
    }

    private inline fun <reified T> decode(raw: String): T =
        try {
            wire.decodeFromString<T>(raw)
        } catch (_: IllegalArgumentException) {
            // Decoder exceptions can contain private budget data.
            throw IllegalArgumentException("Некорректный ответ сервера")
        }

    fun dashboard(raw: String) = decode<Dashboard>(raw)
    fun receipt(raw: String) = decode<Receipt>(raw)
    fun status(raw: String) = decode<RequestStatus>(raw)
    fun error(raw: String) = decode<ErrorBody>(raw)
    fun change(raw: String) = decode<Change>(raw)
}
