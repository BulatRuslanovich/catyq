# HTTP API

All paths below are relative to `/api/v1`. After signing in, fetch `GET /openapi.json` for the [OpenAPI document](../backend/crates/app/openapi.json). It lists routes, authentication schemes and main parameters. See [domain types](../backend/crates/domain/src/lib.rs) for entity fields.

Amounts are integer kopecks in RUB. Dates use `YYYY-MM-DD` and months use `YYYY-MM`.

## Sessions

Send `X-Catyq: 1` on writes. Browsers use an HttpOnly, SameSite=Strict cookie with Secure outside local mode. For mobile sign-in, send `POST /auth/login` with the following body.

```json
{"password":"<owner password>","mobile":true}
```

The mobile response contains `access` and `refresh`. Send the 15-minute access token as `Authorization: Bearer <access>`. To rotate tokens, send `{"refresh":"<refresh>"}` to `POST /auth/refresh` within 30 days. Logout revokes the session. If refresh fails with HTTP 401, sign in again.

## Budget and transactions

`GET /dashboard` defaults to the current month in the budget's time zone. If `setup` is true, call `POST /setup` with `version` and `data`. Include `start`, `zone`, `partial`, `accounts` and `schedules` in `data`. The first response's `plan` provides an initial template for `schedules`.

This excerpt shows a configured budget on December 19 with no transactions.

```json
{"month":"2026-12","today":"2026-12-19","income":8900000,"actual":0,"pending":3560000,"target":3000000,"variable":1960000,"days":13,"daily":180000,"available":2340000,"free":380000}
```

The budget variables I, F, P, S and V correspond to `income`, `actual`, `pending`, `target` and `variable`. Net spending in `gross` includes the `funded` portion. The `items` array holds expected payments and reserves, `flow` contains daily balances, and `rows` contains transactions for the selected month.

`GET /transactions` accepts `month`, `account`, `search` and `offset`. Each page contains up to 500 records.

### Save and retry

Send the latest dashboard `version` and a `data` object on versioned writes. The server returns the committed version. On HTTP 409, reload the dashboard and review the change. PATCH expects a complete record with the same ID, including any split fields.

Use a unique `Idempotency-Key` for transaction creation and apply requests. After a lost response, check `GET /requests/{key}`. Its `version` is the committed version or null. Retry with the identical body, path, month and key.

For example, `POST /transactions` records a ₽309.89 expense.

```json
{"version":1,"data":{"date":"2026-12-19","account":"t","amount":-30989,"kind":"expense","name":"Store","category":"Продукты"}}
```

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

If a month is closed, send your decisions to `POST /imports/{batch}/preview` first. The values `before`, `after`, `old_free` and `free` are in kopecks. Submit `POST /imports/{batch}/apply` with the original version and decisions. Only set `data.reopen` to true after confirming the change. Undo with the current version at `POST /imports/{batch}/undo`. Later edits cause a conflict unless `data.keep_edited` is true, which preserves the edited rows.

## Other operations

| Request | Behavior |
|---|---|
| `GET /history` | Accepts `section`, `id` and `offset`. Returns up to 100 changes. |
| `POST /routes/preview` and `POST /routes` | Accept dated events in `data.lines`. Each saved line shares the same `route`. |
| `POST /routes/{id}/close` and `POST /routes/{id}/cancel` | Finish or cancel all stages. |
| `POST /rules/preview` and `POST /rules/apply` | Preview recategorization and submit selected `data.ids`. Only untouched rows in open months can change. |
| `POST /preferences` | Set `freshness` in days, lists `categories`, `archived` and `warn`, and a `favorite` account ID. |
| `POST /loans` | Supply an optional `payments` array with `date` and `amount` for each payment. |

## Backup status

`GET /dashboard` and `GET /reports` return `backup_stale: true` if backups are disabled or the latest copy is missing, unreadable, at least 24 hours old or an unexpected size. `backup_verified_at` holds the UTC time of the last successful [trial restore](operations.md) or null. It may refer to a previous file.
