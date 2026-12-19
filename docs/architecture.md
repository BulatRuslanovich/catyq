# Architecture

Catyq has one owner. A browser and the native Android app can use the same budget at once. Both call the [HTTP API](api.md). The server computes totals using integer kopecks, explicit dates and the owner's time zone.

## Deployment

- [Frontend](../frontend/Dockerfile) builds a Next.js static export. [Nginx](../frontend/nginx.conf) serves it on the loopback port and forwards API and readiness requests to the backend.
- [Backend](../backend/Dockerfile) builds Rust independently. Only the backend opens SQLite. [Compose](../compose.yaml) mounts the data volume there. Optional Caddy handles public HTTPS.
- On Windows, [the launcher](../Start-Catyq.ps1) sets `WEB_DIR` so the Rust server can serve the exported files directly. `CATYQ_DB` selects the SQLite path.

## From an expense to the dashboard

1. The web [expense form](../frontend/app/ExpenseForm.tsx) and [Android repositories](../android/app/src/main/java/ru/catyq/app/Repositories.kt) send the amount, account, date, current revision and a unique request key.
2. [Authentication](../backend/crates/app/src/auth.rs) verifies a browser cookie or mobile token. The [transaction handler](../backend/crates/app/src/transactions.rs) delegates the write to [changes](../backend/crates/app/src/changes.rs). A committed request key returns the original revision for a matching request.
3. [Persistence](../backend/crates/app/src/persistence.rs) serializes access through one SQLite connection. The [schema](../backend/crates/app/schema.sql) stores account and plan state separately from transactions. Changes to records, revisions, the receipt and any month closure commit together.
4. The [domain](../backend/crates/domain/src/lib.rs) uses all required history for balances, forecasts and spending. Only the transaction list applies SQL filters and pagination. The [dashboard](../backend/crates/app/src/dashboard.rs) can reuse one response for the same month, minute and revision.
5. The [web API client](../frontend/app/api.ts) checks the receipt after a lost response. Android's [session manager](../android/app/src/main/java/ru/catyq/app/SessionManager.kt) and [vault](../android/app/src/main/java/ru/catyq/app/Vault.kt) protect session and pending request state. [Dashboard state](../android/app/src/main/java/ru/catyq/app/DashboardState.kt) keeps the complete record for editing fields that the summary omits.

## Imports

[Import handlers](../backend/crates/app/src/imports.rs) run [document readers](../backend/crates/import/src/lib.rs) outside the database transaction. A preview is separate from application. Applying selected rows uses the same revision and receipt checks as a manual change. Unapplied previews expire after 24 hours.
