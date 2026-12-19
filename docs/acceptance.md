# Catyq 0.2.0 acceptance report

**December 18–19, 2026.** The original trials covered specification 1.5 on Windows x64, Android 17 (API 37) and a local Docker Compose network. User PDF checks ran in memory. All test databases used synthetic data. This report records the results for 0.2.0. See [development checks](testing.md) for the current commands.

## Imports and data integrity

| Scenario | Recorded result |
|---|---|
| I01, activity certificate | A 38-page T-Bank certificate covering June 18 through December 18, 2026 yielded 987 transactions. Credits of ₽651,157.15 and debits of ₽762,521.56 before excluding transfers matched the document totals. |
| I01, monthly statement | Native and WASI readers returned the same 167 rows across six pages. An independent PyMuPDF comparison matched both dates, time where present, account amount, page and cleaned description on every row. Gross totals, cashback and balance changes reconciled to the kopeck. Comparing the overlapping documents in memory found all 167 candidates in both directions. A separate synthetic HTTP test covered repeated purchases, missing times, explicit decisions, undo and a one-kopeck discrepancy. |
| Row extraction | Native Rust and WASI results agreed. A separate coordinate-based PyMuPDF check matched page, transaction date and time, posting date, ruble amount and equally masked description for all 987 rows. The distribution contains no source PDF, private rows or account details from the check. |
| I02–I07 | HTTP tests covered asynchronous imports, exact totals, key reuse, file duplicates, identical purchases, manual matches and undo. Rust tests covered savings transfers, rounding and a prior-month refund. A synthetic two-page certificate exercised account-currency selection, wrapped text, headers, footers, preview and application in the browser. |
| Closing a month | The browser covered closing and reopening. In an isolated database, previewing a late statement preserved the closed snapshot. Applying without consent failed. Reopening worked after confirmation and replaying the file created no extra transaction. |
| Versions and rules | HTTP checks covered concurrent changes to separate entities, conflicts on the same entity, request status, history, recategorization preview, selective application and retaining later edits during undo. |
| S01–S02 | Requests returned 401 before sign-in and after logout. SQLx covered restoring dashboards, events, accounts and goals, rejecting a nonempty target and detecting damaged copies. A Compose restore into an empty database preserved the count, sum and content hashes of 20,000 transactions, the owner data hash and all 20,017 revisions. |
| Reader limits | Checks included 200 versus 201 PDF pages, 20 MiB versus one extra byte, 50,000 versus 50,001 spreadsheet rows, XLSX macros and oversized expansion. On Windows the Node.js WASI child had no application directories, sockets or environment variables. Debian used seccomp and an address-space limit. Normal imports succeeded in both environments. |

## Budget and goals

| Scenario | Recorded result |
|---|---|
| B01–B06 | Covered ₽3,800 above plan during and after a loan, ₽542.30 over 13 days, partial salary, a shortfall before payday and a leap-year February. Edge confirmed an ₽83,000 salary and ₽30,000 loan payment. |
| E01–E04 | Rust covered funding choices, partial payment, closing, undo, a repair with a shortfall and carrying a balance forward. A ₽3,000 trip reduced the browser's buffer from ₽3,800 to ₽800. Repetition, preview and cancellation worked across a month boundary. |
| G01–G02 | Covered one-year projections of ₽725,000 and ₽755,000, spending previously allocated funds and moving from plan to actual spending. The API switched to a ₽60,000 goal after the exact payment schedule. |
| M01–M04 | Tests exercised ₽3,419, ₽3,420, ₽3,800 and ₽3,801 and the night scene. SQLx covered transfers without congratulations, a single salary event, a week spanning February and March, goal priority and concurrent queue consumers. |
| M05–M06 | Edge displayed seven drawings per gallery. Season, evening scene and amount survived two switches. Hiding amounts worked on the home screen and reduced motion disabled animation. |

## Android

Debug and release builds succeeded. Two JUnit tests passed and the APK had a v2 signature. A Compose UI test with MockWebServer on an API 37 emulator covered sign-in, hiding and showing amounts, entering ₽35.42, sending −3,542 kopecks with a request key, refreshing the dashboard and returning to sign-in after session revocation.

- **A02.** A synthetic CSV arrived from MediaStore through ACTION_SEND. The app sent the selected URI content to the correct account, kept the profile name, received a preview and applied it once after the user tapped the button.
- **A03.** After a dropped response, the app displayed the date and time of an encrypted snapshot from the previous day. Quick entry disappeared and a direct save made no request. The test did not simulate crossing midnight or unlocking the device.
- **A04.** When the connection dropped after the expense reached the server, Android retried with the original body and key. A separate server check confirmed that reusing the key created no duplicate.

## Web and Windows

The static Next.js build and Vitest passed. Playwright sessions in Edge covered login, setup, navigation, calendar, reports, goals, recategorization, PDF review, payments and privacy.

- **Responsive layout.** A synthetic deficit and partially tracked month exercised 21 widths from 320 to 2,560 pixels across five tabs and two styles. All 210 combinations were checked for overflow and wrapping of key amounts. Tests covered daily spending, upcoming bills, collapsed and expanded totals, privacy, transaction selection, quick entry and group confirmation of PDF matches.
- **Forms.** The run covered login, both setup steps, five tabs and 23 dialogs. Classic used 360 × 800 and 1893 × 942. Manga used 320 × 680, 390 × 844 and 1366 × 768. The 253 screenshots captured date inputs, dialog bounds, scrolling to close and save controls, and the transition from column mapping to totals. Touch emulation and a 410-pixel viewport simulated a phone keyboard.
- **Interaction.** Both themes in both styles covered 54 desktop and 55 emulated mobile states per combination. Samples of available controls were checked for hover and press feedback, stable positions, touch cancellation, visible deletion above save and retention of the selected calendar day. The synthetic checks suppressed form submission.
- **Windows package.** A clean x64 extraction started with Windows PowerShell 5.1 and a fresh database. The home page returned HTTP 200. The advanced synthetic PDF test rejected a one-kopeck mismatch.

## Performance

An Intel Core i5-9400F machine ran Docker Desktop, PostgreSQL 17, a release Rust build and local HTTPS through Caddy with a trusted test root. The containers shared limits of 2 CPUs and 3,880 MiB. PostgreSQL and Caddy each received 0.6 CPU and the app received 0.8 CPU.

The database held 20,000 transactions in one month. After three warm-up requests, 50 reads of the same dashboard including JSON parsing yielded a p95 of **94 ms**. Previewing a synthetic 1,000-row PDF took **315 ms**. A prior run measured 118 ms and 457 ms respectively. Before optimization, with a concurrent build and different CPU allocation, the dashboard took 3.47 seconds.

The server checks the session and owner revision on each read and reuses a response only within the current minute. Cold starts and the first read after a write can take longer.

## Remaining limits

- I01 covers two supplied T-Bank text layouts. Scans and OCR are unsupported. Password protection, other layouts or incompatible font tables may require CSV. The reader rejected one experimental PDF with an Arial character map generated by PyMuPDF. Isolation and damaged inputs have not had an exhaustive audit.
- A01 and S01 received partial emulator coverage. Sharing used an explicit CSV intent. The bank's share menu, PDF delivery from a phone, next-day unlock, process death during a write, real notifications, large text with TalkBack and the full A05 month recreation and payment flow remain unverified. Multi-day routes, category archives, revision history and exact schedules have fuller support on the web.
- No physical phone, two-device interaction, external domain, public certificate or remote installation was tested. HTTPS ran locally. There is no automatic bank synchronization.
- Animations use the supplied illustrations and simplified character motion. The owner still needs to resolve ambiguous transfers, matches and post-import edits.
