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
        init {
            require(version >= 0)
        }
    }

    // No default: an absent version is invalid, an explicit null means unconfirmed.
    @Serializable
    data class RequestStatus(val version: Long?) {
        init {
            require(version == null || version >= 0)
        }
    }

    @Serializable
    data class SpendingPeriod(
        val month: String,
        val daily: List<Long>,
        val activity: Boolean,
        val partial: Boolean,
        val gross: Long,
        val received: Long,
        val average: Long,
        val result: Long,
        val saved: Long,
        val spent: Map<String, Long>,
        val merchants: List<Merchant> = emptyList(),
    ) {
        init {
            require(daily.size in 1..31 && daily.sum() == gross)
        }
    }

    @Serializable data class Merchant(val name: String, val amount: Long, val count: Int)

    @Serializable
    data class CapitalPoint(
        val month: String,
        val date: String,
        val total: Long,
        val capital: Long,
        val partial: Boolean,
    )

    @Serializable
    data class Comparison(
        val selected: SpendingPeriod,
        val comparison: SpendingPeriod,
        val history: List<CapitalPoint> = emptyList(),
    )

    @Serializable
    data class Upcoming(
        val name: String,
        val id: String,
        val date: String,
        val days: Int,
        val left: Long,
    )

    fun comparison(raw: String) = decode<Comparison>(raw)

    @Serializable data class ErrorBody(val code: Int, val field: String, val message: String)

    @Serializable
    data class Account(
        val id: String,
        val name: String,
        val checked: String? = null,
        val kind: String = "",
    )

    @Serializable
    data class Book(
        val accounts: List<Account>,
        val partial: Boolean = false,
        val loan_end: String = "",
    )

    @Serializable
    data class Item(
        val id: String,
        val name: String,
        val kind: String,
        val amount: Long,
        val date: String? = null,
        val left: Long = 0,
        val fact: Long = 0,
        val overdue: Boolean = false,
        val status: String = "",
    )

    @Serializable
    data class Category(
        val name: String,
        val spent: Long,
        val used: Long,
        val limit: Long,
        val over: Long,
    )

    @Serializable
    data class Goal(val id: String, val name: String, val balance: Long, val amount: Long)

    @Serializable data class Balance(val id: String, val balance: Long?)

    @Serializable data class Shortage(val date: String, val amount: Long)

    @Serializable data class Link(val id: String, val name: String, val date: String? = null)

    @Serializable
    data class ImportRow(
        val id: String,
        val name: String,
        val amount: Long,
        val date: String = "",
        val time: String = "",
        val page: Int = 0,
        val line: Int = 0,
        val candidate: String? = null,
        val duplicate: Boolean = false,
        val matches: List<Link> = emptyList(),
        val transfers: List<Link> = emptyList(),
        val sources: List<String> = emptyList(),
    )

    @Serializable
    data class Batch(
        val id: String,
        val account: String,
        val rows: List<ImportRow>,
        val verified: Boolean,
        val income: Long,
        val out: Long,
        val period: List<String>? = null,
        val pdf: Boolean = false,
        val applied: Boolean = false,
        val closed: List<String> = emptyList(),
    )

    @Serializable
    data class Plan(val items: List<Item>, val limits: Map<String, Long>, val target: Long)

    @Serializable
    data class Transaction(
        val date: String,
        val account: String,
        val amount: Long,
        val kind: String,
        val name: String,
        val category: String,
        val id: String? = null,
        val note: String = "",
        val parts: List<JsonObject> = emptyList(),
    ) {
        init {
            require(account.isNotBlank() && amount in -10000000000L..10000000000L)
            require(
                when (kind) {
                    "expense" -> amount < 0
                    "transfer" -> amount != 0L
                    "refund",
                    "income",
                    "unknown" -> amount > 0
                    else -> false
                }
            )
        }
    }

    @Serializable data class Change(val version: Long, val data: Transaction)

    @Serializable
    data class BudgetEntry(val id: String, val name: String, val date: String, val amount: Long)

    @Serializable
    data class DayBudget(
        val days: Int,
        val end: String,
        val after_reserve: Long,
        val pending: Long,
        val available: Long,
        val expected: Long,
        val balance: Long,
        val opening: Long,
        val guide: Long,
        val limit: Long,
        val spent: Long,
        val remaining: Long,
        val over: Long,
        val without_income: Long,
        val projected: Long,
        val transfer: Long,
        val usage: Int,
        val tomorrow: Long?,
        val risk: Shortage?,
        val events: List<BudgetEntry>,
        val late: List<BudgetEntry>,
    ) {
        init {
            require(days > 0 && usage in 0..100 && remaining >= 0 && limit >= 0)
        }
    }

    @Serializable data class BalanceChange(val label: String, val from: Long?, val to: Long?)

    @Serializable
    data class BalanceEvent(
        val version: Long,
        val created: String,
        val reason: String,
        val amounts: List<BalanceChange>,
    ) {
        init {
            require(version > 0 && reason.isNotBlank() && amounts.isNotEmpty())
            require(runCatching { java.time.Instant.parse(created) }.isSuccess)
        }
    }

    @Serializable
    data class BalanceHistory(val items: List<BalanceEvent>, val next: Long?) {
        init {
            require(next == null || next > 0)
        }
    }

    @Serializable data class UndoOperation(val name: String, val date: String, val amount: Long)

    @Serializable
    data class Undo(
        val description: String,
        val created: String,
        val transactions: Int,
        val amounts: List<BalanceChange>,
        val month: String? = null,
        val operation: UndoOperation? = null,
    ) {
        init {
            require(description.isNotBlank() && transactions >= 0)
            java.time.Instant.parse(created)
            month?.let { java.time.YearMonth.parse(it) }
            operation?.let { java.time.LocalDate.parse(it.date) }
        }
    }

    @Serializable
    data class LoanHint(val saved: Long, val target: Long, val percent: Int?) {
        init {
            require(saved >= 0 && target >= 0)
            require(if (target == 0L) percent == null else percent != null && percent in 0..100)
        }
    }

    @Serializable
    data class CardHint(val card: Long, val available: Long) {
        init {
            require(available > 0)
        }
    }

    @Serializable
    data class PaydayHint(val days: Int, val average: Long, val remaining: Long) {
        init {
            require(days == 7 && average > 0 && remaining != Long.MIN_VALUE)
        }
    }

    @Serializable
    data class CategoryHint(
        val category: String,
        val days: Int,
        val months: Int,
        val amount: Long,
        val average: Long,
        val percent: Long,
    ) {
        init {
            require(category.isNotBlank() && days in 1..31 && months in 1..3)
            require(amount > 0 && average > 0 && percent >= -100 && percent != 0L)
        }
    }

    @Serializable
    data class Dashboard(
        val version: Long,
        val month: String,
        val today: String,
        val book: Book,
        val plan: Plan,
        val imports: List<JsonObject>,
        val setup: Boolean = false,
        val undo: Undo? = null,
        val stale: Boolean = false,
        val hour: Int = 0,
        val mood: Int = 0,
        @SerialName("loan_hint") val loanHint: LoanHint? = null,
        @SerialName("card_hint") val cardHint: CardHint? = null,
        @SerialName("payday_hint") val paydayHint: PaydayHint? = null,
        @SerialName("category_hint") val categoryHint: CategoryHint? = null,
        val cash: Long? = null,
        val incomplete: Boolean = false,
        val shortage: Shortage? = null,
        val capital: Long = 0,
        val saved: Long = 0,
        val target: Long = 0,
        val forecast: Long = 0,
        val goals: List<Goal> = emptyList(),
        val unassigned: Long = 0,
        @SerialName("server_date") val serverDate: String? = null,
        val days: Int? = null,
        val total: Long? = null,
        val card: Long? = null,
        val reserve: Long = 0,
        val allocated: Long = 0,
        val expected: Long = 0,
        val pending: Long = 0,
        val salary: String? = null,
        @SerialName("salary_daily") val salaryDaily: Long? = null,
        @SerialName("salary_days") val salaryDays: Int? = null,
        @SerialName("salary_balance") val salaryBalance: Long? = null,
        @SerialName("partial_month") val partialMonth: Boolean = false,
        @SerialName("unknown_accounts") val unknownAccounts: Int = 0,
        @SerialName("day_budget") val dayBudget: DayBudget? = null,
        val daily: Long? = null,
        val available: Long? = null,
        val free: Long? = null,
        val gross: Long? = null,
        val actual: Long? = null,
        val rows: List<Transaction>? = null,
        val items: List<Item>? = null,
        val categories: List<Category>? = null,
        val balances: List<Balance>? = null,
        val alerts: List<String>? = null,
        val upcoming: List<Upcoming> = emptyList(),
        val projection: List<Long>? = null,
    ) {
        val loanReserve: Long
            get() =
                goals
                    .filter { it.name.trim().equals("На кредит", ignoreCase = true) }
                    .sumOf { it.balance }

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

    fun batch(raw: String) = decode<Batch>(raw)

    fun dayBudget(raw: String) = decode<DayBudget>(raw)

    fun balanceHistory(raw: String) = decode<BalanceHistory>(raw)

    fun dashboard(raw: String) = decode<Dashboard>(raw)

    fun receipt(raw: String) = decode<Receipt>(raw)

    fun status(raw: String) = decode<RequestStatus>(raw)

    fun error(raw: String) = decode<ErrorBody>(raw)

    fun change(raw: String) = decode<Change>(raw)
}
