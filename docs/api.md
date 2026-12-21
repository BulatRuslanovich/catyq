# HTTP API

All paths below are relative to `/api/v1`. After signing in, fetch `GET /openapi.json` for the [OpenAPI document](../backend/crates/app/openapi.json). It lists routes, authentication schemes and main parameters. JSON schemas cover the dashboard, setup, transactions, request status, imports and month closing or reopening. Other operations currently have route descriptions only. See [domain types](../backend/crates/domain/src/lib.rs) for entity fields.

Amounts are integer kopecks in RUB. Dates use `YYYY-MM-DD` and months use `YYYY-MM`.

## Sessions

Send `X-Catyq: 1` on writes. Browsers use an HttpOnly, SameSite=Strict cookie with Secure outside local mode. For mobile sign-in, send `POST /auth/login` with the following body.

```json
{"password":"<owner password>","mobile":true}
```

The mobile response contains `access` and `refresh`. Send the 15-minute access token as `Authorization: Bearer <access>`. To rotate tokens, send `{"refresh":"<refresh>"}` to `POST /auth/refresh` within 30 days. Logout revokes the session. If refresh fails with HTTP 401, sign in again.

## Budget and transactions

`GET /dashboard` defaults to the current month in the budget's time zone. If `setup` is true, call `POST /setup` with `version` and `data`. Include `start`, `zone`, `partial`, `accounts` and `schedules` in `data`. The first response's `plan` provides an initial template for `schedules`.

The [initial response](../fixtures/api/setup.json) includes the revision, plan template and empty account list. A configured dashboard omits `setup` or sets it to false. It includes `server_date` for the current date and `today` for the calculation date. Read the selected month's transactions from `rows`. Keep unknown fields when editing a complete record.

This excerpt shows a configured budget on December 19 with no transactions.

```json
{"month":"2026-12","today":"2026-12-19","income":8900000,"actual":0,"pending":3560000,"target":3000000,"variable":1960000,"days":13,"daily":180000,"available":2340000,"free":380000}
```

The budget variables I, F, P, S and V correspond to `income`, `actual`, `pending`, `target` and `variable`. Net spending in `gross` includes the `funded` portion. The `items` array holds expected payments and reserves, `flow` contains daily balances, and `rows` contains transactions for the selected month.

`GET /transactions` accepts `month`, `account`, `search` and `offset`. A page contains up to 500 records ordered by date and then insertion order, newest first. Search matches a literal substring of the description, ignoring case. Offset counts records from zero.

### Mascot status and spending hints

On the current open month's dashboard, the optional [`category_hint`](../fixtures/api/category-hint.json) describes one category with the largest absolute change in kopecks. The existing `mood` and temporary reactions still determine the mascot's status independently.

`amount` covers the first `days` calendar days of the month, up to today and capped by the shortest month in the comparison. `average` is the rounded mean in kopecks for those days across `months` previous periods with purchases, drawn from the three preceding months. Closed months use their saved rows. The calculation uses net category spending including refunds and split purchases. A category missing from a period with other purchases counts as zero for that period.

`percent` is the signed whole percentage change from the mean. Both spending amounts must be positive. Categories with no name, **Без категории** and changes that round to zero percent are excluded. Stale or partial budgets omit the hint.

The optional [`payday_hint`](../fixtures/api/payday-hint.json) estimates free money immediately before the next salary or advance. `average` is the rounded mean in kopecks over the last seven complete calendar days, including days with no purchases. It counts everyday purchases net of linked refunds through today, excluding transfers, reserve spending, funded portions and payments linked to plan items.

Using `q = day_budget`, the estimate is `remaining = q.balance - max(average - q.spent, 0) - average × (q.days - 1)`. The period balance already includes scheduled receipts and payments before payday and excludes the reserve. A negative result indicates a shortfall. The hint requires a current open month, a known payday, seven days of history, a positive average, fresh data, full account coverage and known balances.

The optional [`card_hint`](../fixtures/api/card-hint.json) appears when the combined card balance falls below today's remaining allowance and `day_budget.transfer` is positive. It requires a current open month, fresh data, full account coverage and known balances. `card` excludes cash and savings. `available` is the smaller of savings above the full reserve and `day_budget.available`, which already excludes the reserve and unpaid bills. Expected income cannot increase this cap.

The same cap applies to `day_budget.transfer`, which covers only today's shortfall on cards. Both calculations protect the full reserve even when no savings account has been designated.

The optional [`loan_hint`](../fixtures/api/loan-hint.json) shows progress towards an early payment on the current open month's dashboard. The server sums `balance` and `amount` across goals named **На кредит**, ignoring case and surrounding whitespace. These sums become `saved` and `target` in kopecks. `saved` reflects withdrawals and refunds. The outstanding loan principal has no effect on the percentage.

The server rounds progress down to a whole percent and caps it at 100 while preserving the full saved amount. A zero target gives `percent: null`. The hint is absent for stale or partial budgets and when there is no matching goal.

### Compare spending

`GET /reports/comparison?month=2026-12&compare=2026-11` returns the [two periods](../fixtures/api/comparison.json) in `selected` and `comparison`. When either month is current, both periods end on the same day number, capped at today in the owner's time zone and the last day of the shorter month. Otherwise each period covers the whole month. Closed months use their stored snapshots.

Each `daily` entry represents purchases minus refunds in kopecks, starting at day one. The entries sum to `gross`. A negative day means refunds exceeded purchases. Transfers and income are excluded from this series. The `activity` flag distinguishes a net zero with activity from an empty period. The `partial` flag warns of incomplete history.

The selected period includes up to ten positive net spending groups in `merchants`. Each group contains the description, purchase count and amount. The top-level `history` holds up to twelve actual month-end points through the selected month or today. Each point includes the observation date, total known balances, savings balance and partial coverage flag.

`GET /reports/monthly.pdf?month=2026-12` returns an authenticated PDF attachment with a private no-store cache policy. The report covers the selected month through today and rejects future months. Omitting the month selects the current month.

Dashboard `upcoming` entries cover outstanding payments due today through 30 days ahead in the owner's time zone, independent of the displayed month. Each entry contains the plan item ID, name, date, days until due and outstanding amount in kopecks.

### Balance history

`GET /history/balances` returns up to 25 [budget changes](../fixtures/api/balance-history.json), newest first, across all months. For the next page, pass the returned `next` value as `before` to request versions below that number. Stop when `next` is null.

Each item groups the account balances and total reserve changed by one write. `created` is the UTC time of the write. Both `from` and `to` are balances in kopecks calculated for that day in the budget's time zone. A null balance is unknown, while zero is a known balance. Writes that leave all these amounts unchanged are omitted.

### Undo a budget change

The optional `undo` object on the [dashboard after a purchase](../fixtures/api/after.json) describes the single reversible change at that revision. `amounts` shows the effect of undo in kopecks, with `from` and `to` evaluated on the day of the change. Null means no known balance. An empty list is valid for edits that leave balances unchanged. The preview is global to the owner, even when viewing a different month.

After confirmation send `POST /undo` with `X-Catyq: 1`, a unique `Idempotency-Key` and the displayed dashboard version.

```json
{"version":2,"data":{}}
```

The example restores the purchase amount and returns `{"version":3}`. An outdated version returns HTTP 409. An unavailable undo returns HTTP 422. Retry only with the same request and key. Setup and previews do not create an undo. Automatic monthly plan creation advances the budget revision and invalidates a prior undo.

### Save and retry

Send the dashboard `version` that was current when the user opened the form. Use a fresh `Idempotency-Key` for each change. The server requires it for new transactions, reserve spending, import application and undoing the latest budget change. Keep the same HTTP method, path, month, body bytes and key for every retry. A successful response contains the committed revision.

The shared [budget before the purchase](../fixtures/api/before.json) has revision 1. Send this [expense](../fixtures/api/expense.json) to `POST /transactions?month=2026-12` with `X-Catyq: 1` and a unique key. The amount is −₽35.42.

```json
{"version":1,"data":{"date":"2026-12-02","amount":-3542,"kind":"expense","name":"Test shop","category":"Продукты","account":"t"}}
```

The [receipt](../fixtures/api/receipt.json) contains `{"version":2}`. Reload the [dashboard](../fixtures/api/after.json) to see one expense and `actual` of 3542. A later replay returns the original revision even if the budget has since changed.

| Result of `GET /requests/{key}` after a lost response | Action |
|---|---|
| An integer `version` | The write committed. Refresh the dashboard. |
| [Explicit null](../fixtures/api/pending.json) | No commit is visible yet. The original request may still be running. Retry with the identical request and key. |
| Missing `version`, unreadable response or failed lookup | The outcome is unknown. Keep the key and check again. |

The browser checks status after a connection failure and replays an unconfirmed request once. It keeps the key in memory while the form remains open. Android keeps the pending key and request details in protected storage. Tapping Save again with unchanged input reuses the key. On resume, Android checks the pending write before fetching the dashboard.

### Errors and concurrent edits

API errors contain an HTTP status in `code`, an optional location expressed as a string in `field` and a Russian `message`. General errors use an empty string for `field`.

| HTTP status | Meaning and action |
|---|---|
| 401 | Sign in or renew the mobile session. |
| 403 | Send `X-Catyq: 1` on writes. |
| 405 | Use a method listed in the `Allow` header. |
| 409 | Reload and review the change. A stale revision can return `field: "version"`. Reusing a committed key for changed data returns [a key conflict](../fixtures/api/conflict.json). |
| 422 | Correct the reported input, for example `data.amount`, `data.date`, `data.kind`, `data.account` or `month`. |

For `PATCH /transactions/{id}`, send the full record, including the ID and any split fields. An older revision can still succeed if the target record has remained unchanged. If two devices edit the same record from the same revision, one succeeds and the other receives HTTP 409.

### Preview a scenario

`POST /scenarios/preview?month=2026-12` evaluates a change without committing it.

```json
{"version":1,"data":{"kind":"event","date":"2026-12-22","name":"Trip","amount":300000,"category":"Топливо","cover":120000}}
```

The trip calculator stores `trip.km100` in hundredths of a kilometer and `trip.liters100` in hundredths of a liter per 100 km. `price` and `extra` use kopecks. `both` includes the return journey.

## Import a statement

1. Send raw bytes to `POST /imports?account=t&async=1`. For custom headers, URL-encode the profile below and pass it in `profile`. The header names match the source file.
2. HTTP 202 returns a **job ID**. Poll `GET /imports/{id}` until the status is `ready` or `error`.
3. Use the **batch ID** from the ready result for preview, apply and undo. The server retains parsed rows for review and does not persist the original document.

```json
{"date":"Дата","description":"Описание","amount":"Сумма","external":"ID","separator":";","header":0,"sheet":0,"total_in":8300000,"total_out":61978}
```

The two T-Bank text PDF layouts, **Справка о движении средств** and **Выписка**, provide their own totals. Monthly `income` includes cashback. A transaction time may be blank. `posted` is the processing date and `page` starts at 1. Review `period`, `verified`, `closed` and `rows`.

For a possible duplicate, `candidate` and `existing_name` identify the prior transaction. `same_import` means the account, amount, purchase date, posting date and description match a prior import. In `data.decisions` map each disputed incoming row ID to `skip` to keep the prior record or `new` to add another. Exact external ID duplicates are skipped automatically. In `data.links` map a row ID to a chosen suggestion ID from `matches` or `transfers`.

For a card deposit, the optional row field `sources` lists savings account IDs. To record a transfer using only the card statement, set `data.links[row.id]` to `saving:<source ID>`. The new transfer credits the card and debits its peer. When a matching opposite entry exists, choose its ID from `transfers` instead. A matched manual entry can be retained using `data.decisions[row.id] = "skip"`.

If a month is closed, send your decisions to `POST /imports/{batch}/preview` first. The values `before`, `after`, `old_free` and `free` are in kopecks. Submit `POST /imports/{batch}/apply` with the original version and decisions. Only set `data.reopen` to true after confirming the change. Undo with the current version at `POST /imports/{batch}/undo`. Later edits cause a conflict unless `data.keep_edited` is true, which preserves the edited rows.

## Close or reopen a month

Send `POST /plans/{month}/close` with the current `version` and an empty `data` object. The dashboard identifies the frozen calculation with `closed_version`. To reopen it, send `POST /plans/{month}/reopen` with the new revision. Supply a separate key for each action. The same receipt lookup and retry rules apply to closing, reopening, applying an import and undoing it.

## Other operations

| Request | Behavior |
|---|---|
| `GET /history` | Accepts `section`, `id` and `offset`. Returns up to 100 changes. |
| `POST /routes/preview` and `POST /routes` | Accept dated events in `data.lines`. Each saved line shares the same `route`. |
| `POST /routes/{id}/close` and `POST /routes/{id}/cancel` | Finish or cancel all stages. |
| `POST /rules/preview` and `POST /rules/apply` | Preview recategorization and submit selected `data.ids`. Only untouched rows in open months can change. |
| `POST /preferences` | Set `freshness` in days, lists `categories`, `archived` and `warn`, and a `favorite` account ID. |
| `POST /loans` | Supply the full `payments` array with `date` and `amount` for each payment. For a calculated schedule set `debt` to the remaining total including interest and `loan_monthly` to the regular instalment in kopecks. The server verifies all dates against the first day of payment, with month-end clamping, and checks the final remainder. Omit `loan_monthly` or send null with a manual schedule. Optional `loan_rate_bps` stores the annual rate in basis points for reference. The dashboard returns `loan_paid` for linked expenses net of refunds, capped per scheduled payment. |

## Readiness

Use `GET /health/ready` at the site root, outside the API prefix. It returns HTTP 200 when the server can read the owner in SQLite and 503 when that check fails. The response includes the application version and the result of the last maintenance cycle. It contains no budget data.

```json
{"ready":true,"version":"1.1.0","maintenance_failed":false}
```

## Reconciliation and forecasting

All amounts are integer kopecks. The server uses the owner's local calendar. The dashboard returns `total` for known balances and `unknown_accounts` for excluded balances. Each unknown balance is null. A known zero is 0. `card` sums known card balances only. `available = total - reserve - pending`, `forecast = available + expected` and `free = forecast - variable`. `daily` divides the nonnegative forecast by the inclusive day count. `salary_daily` uses the separate interval ending before `salary`. The server looks for salary and advance entries across the current month and the next twelve months. Pre-existing frozen reports retain their original values.

### Daily allowance

Dashboard, report and budget preview responses include `day_budget`. It is null for legacy frozen reports and when all balances are unknown. Clients display `day_budget.remaining` for the current period. The top-level monthly figures keep their existing meaning. All currency fields are integer kopecks.

| Fields in `day_budget` | Meaning |
|---|---|
| `days`, `end` | Inclusive period from the report day through the day before the next unpaid future salary. A null top-level `salary` means a temporary month-end period. |
| `events`, `late` | Signed upcoming amounts with source IDs and dates. Unconfirmed late income is excluded. Salary due today also requires confirmation. |
| `after_reserve`, `pending`, `available` | Known balances less reserve, payments due, then the difference. |
| `expected`, `balance`, `opening` | Additional dated receipts, current budget including them, then that budget plus net everyday spending today. |
| `guide`, `without_income` | Opening budget divided by days, with or without expected receipts, clamped to zero and rounded down. `salary_daily` matches the guide when a payday exists. |
| `limit`, `risk` | Limit capped by the available funds before receipts for every prefix of the period. Risk reports the first affected date and missing amount at the guide. |
| `spent`, `remaining`, `over`, `usage` | Net everyday spending, positive parts of limit minus spending and vice versa, and rounded usage capped at 100 percent. |
| `tomorrow`, `projected`, `transfer` | Tomorrow's allowance if spending stops now, projected total including reserve at period end under the recommended limits, and suggested transfer from savings. |

The dashboard uses the top-level `shortage` through `day_budget.end` for the payment warning. It reports the first negative balance above reserve before that day's receipts, assuming no additional shopping. The uncapped guide can trigger `day_budget.risk` even when the lower limit covers every payment. In daylight the mascot uses scene 4 for a shortage within the period and scene 3 for an overrun without a shortage.

Within the period each `flow` row also carries `spending`, `projected_low` and `projected_balance` above reserve. Original `low` and `balance` cover scheduled movements alone. No daily counter is persisted. Replaying a read after restart uses the same transactions, plan and checkpoints. See [the daily spending rules](user-guide.md#daily-spending).

Use the same versioned body for preview and confirmation. Preview routes return the calculated figures without writing state. Confirmation supports the same idempotency key and receipt lookup as transactions.

| Preview | Confirmation | Data |
|---|---|---|
| POST /setup/preview | POST /setup | Include optional `first_plan` for the start month, `reserve`, and accounts with `checked` and `bank_balance`. Use `status: "included"` on settled first-month items and `limits_since` on remaining allowances. |
| POST /reconcile/preview | POST /reconcile | Send `reserve` and/or `date` with `accounts`. Each account supplies `id`, `amount` and an optional `included` map from transaction ID to boolean. The response includes same-day rows and differences in `reviews`. |
| POST /scenarios/preview | POST /events | Provide `quick_plan` of `salary` or `bill`, positive `amount`, `date` and a bill `name`. The item belongs to the due month. Preview returns today's report. |
| POST /reserve-expense/preview | POST /reserve-expense | Send a new withdrawal with a `name`, or reference an existing expense as for loan payments. Both routes accept an optional `goal` ID. Omitting it uses unassigned funds. |
| POST /loan-payment/preview | POST /loan-payment | Use a positive `amount`, `account`, `date` and optional `included` for a new early payment, or `existing` for a separate expense this month. Add `undo: true` to release the existing expense from the reserve. Confirmation requires an idempotency key. |
| POST /budget/preview?month=YYYY-MM | PUT /plans/YYYY-MM | Supply a full plan. A month edit leaves the recurring template unchanged. |

Setup and reconciliation accept `reserve_account` as a savings account ID or an empty string. The reserve is deducted once from total funds. The optional reconciliation array `reserve_goals` contains current goal balances in kopecks. Send `id` and `balance` for existing goals, or `name` and `balance` for new ones. Unlisted goals retain their balances. The sum must fit the reserve. `from_reserve` marks a confirmed reserve expense including an early loan payment. The bank's repayment schedule remains unchanged.

An earlier transaction has no effect on a confirmed balance. For new same-day rows, `after_check` defaults to true for manual entries and false for imports. Import decisions accept a map keyed by row ID. A linked transaction with `final_payment: true` settles the item at the actual total. Removing the transaction also removes that settlement.
