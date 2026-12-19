# Catyq release roadmap

The goal is to install Catyq on a clean machine, upgrade an existing budget and recover the same financial totals after a rollback. A successful release should let an owner restore a budget on another machine using the [recovery guide](docs/operations.md).

This plan started with the December 19, 2026 comparison of Catyq `d920e52` and Caimack `d2977392` in the neighboring `music-streaming` repository. The numbered changes describe implementation order. They are independent of GitHub pull request numbers.

## Design choices

Keep one Rust server serving the static web client, PostgreSQL, Caddy and a native Android app. Preserve integer kopecks, explicit calculation dates, the existing `domain`, `import` and `app` boundaries, owner revisions and idempotent retries. Keep Catyq's database, storage, credentials and signing identity independent of other applications.

| Goal | Caimack reference | Catyq approach |
|---|---|---|
| Repeatable checks | `Makefile` and `.github/workflows/*-ci.yml` | Run the same targets locally and in CI with disposable databases. |
| Module boundaries | `docs/architecture.md`, `backend/crates/api`, `frontend/src/app`, Android packages for API, session and UI | Extract one user workflow at a time within the existing components. |
| Server upgrades | `caimack.sh`, `docker-compose.yml`, `db/README.md` | Pin images, separate migrations, check readiness and provide diagnostics. |
| Releases | `scripts/release/`, `docs/releases.md`, `tests/test_caimack_cli.py` | Produce a signed APK, Windows package and server image from one commit. |
| Documentation | `README.md`, `docs/README.md` and `CONTRIBUTING.md` | Keep the quick start short and separate owner, operator and developer instructions. |

## Phase 1. Data protection and repeatable checks

### 1. First backup and recovery — implemented locally

The original server could start its backup loop before creating the owner. An empty owner table could pass the write path and later fail restoration. The original freshness check only read a database timestamp.

- [Server startup](backend/crates/app/src/main.rs) creates the owner before launching the scheduler. Saving initial account setup wakes it after commit.
- [Backup handling](backend/crates/app/src/backup.rs) validates required snapshot data, records the filename and size, checks readability and supports a trial restore with `verify-backup`. The dashboard exposes the last successful verification time separately.
- [Migration 005](backend/crates/app/migrations/005_backup_status.sql) preserves old status rows. An existing configured budget receives a fresh copy because the previous row has no filename.

**Acceptance.** Restore the first automatic copy into an empty database. After importing rows and closing a month, restore a second copy and compare the seven backed-up tables. Test unreadable or missing files, write failure, a wrong key, corrupted content and a nonempty destination.

### 2. Disposable test environments — implemented locally

The old SQLx command selected an optional test requiring two private PDFs. The documented HTTP command skipped the monthly statement branch. The smoke test defaulted to the normal local port and could write to an existing budget.

- [The runner](tests/run.py) creates a disposable PostgreSQL 17 container, loopback ports and temporary credentials for each scenario. The database group excludes the optional private-document check.
- [The HTTP suite](tests/advanced.mjs) requires both valid and mismatched versions of the certificate and the monthly statement. [The generator](tests/statement.py) supports DejaVu Sans on Linux and Arial on Windows.
- [Configuration guards](tests/test-api.mjs) require an explicit local server address and password. Each writing scenario checks for a fresh budget before setup.

**Acceptance.** Run `make test-db smoke` twice without private documents. Missing configuration must stop the HTTP scripts before any request.

### 3. Shared checks and CI — implemented locally

[Make targets](Makefile) and the [workflow](.github/workflows/checks.yml) cover the following groups. See [development checks](docs/testing.md) for prerequisites and PowerShell commands.

| Group | Checks |
|---|---|
| Backend | Rustfmt, Clippy, locked tests, SQLx, document limits, synthetic imports, retry, undo and recovery |
| Web | Locked npm install, ESLint, Prettier, TypeScript, Vitest, static export, Playwright and expense recovery against Rust |
| Server | Installer syntax, Compose configuration, Docker image build, packaged web files and CLI |
| Android | Unit tests, lint, debug app and instrumentation APK builds |

**Release checks still required.** Confirm the workflow on a hosted runner, repeat Android instrumentation and run physical device checks, exercise a fresh Windows install, upgrade from the previous release, roll back and repeat the performance tests under the documented resource limits.

## Phase 2. Follow one expense through the system

### 4. Dashboard, expense and retry contract — implemented locally

- [OpenAPI](backend/crates/app/openapi.json) describes the two dashboard states, transactions, request status, imports and month closing. [Server errors](backend/crates/app/src/contract.rs) identify invalid fields and conflicting revisions or keys.
- [Shared examples](fixtures/api/) cover a single expense before and after commit. [TypeScript](frontend/app/api.ts) and [Kotlin](android/app/src/main/java/ru/catyq/app/ApiContract.kt) validate dashboard data and distinguish an unconfirmed write from an invalid response.
- [HTTP tests](tests/smoke.mjs) drop the response after commit and race two sessions editing the same expense. They check replay and changed input for an expense and an import. [Month closing](tests/advanced.mjs) has the same retry checks.

**Acceptance.** [Contract tests](docs/testing.md#api-contract-checks) reject missing required fields. Chromium checks recovery by receipt and Android checks resubmission with the original key and body. Both show a single expense. Run `make test-expense` to check the browser against the Rust server before and after commit.

### 5–7. Refactor one platform at a time

| Change | Baseline | Work |
|---|---|---|
| 5. Rust | [main.rs](backend/crates/app/src/main.rs) mixes CLI, sessions, SQL, routing and budget changes. | Extract startup, authentication, persistence and explicit Axum handlers for the dashboard and transactions. Keep the write, revision history and retry receipt in one transaction. |
| 6. Web | [page.tsx](frontend/app/page.tsx) originally held 3,490 lines for networking, forms and tabs. [Strict TypeScript](frontend/tsconfig.json) is disabled. | Extract the API client, Zod schemas, queries and expense form. Split tabs and imports. Replace generic records with typed models and enable strict mode. Keep the layout checks. |
| 7. Android | [Model.kt](android/app/src/main/java/ru/catyq/app/Model.kt) combines network access, storage, sessions, imports and UI state. Screens read JSON directly. | Extract the API, session manager, protected storage and repositories. Introduce typed state for the dashboard and expense flow, then imports and planning. |

Compare the same financial examples before and after each extraction. Make changes to formulas in separate reviews.

## Phase 3. Installation, upgrade and rollback

### 8. Server lifecycle

[init.sh](deploy/init.sh) handles first installation. [Compose](compose.yaml) currently checks PostgreSQL readiness. The server applies migrations before executing database commands. Running a new binary for the initial backup can therefore change the schema first.

1. Add `catyq migrate` and check schema compatibility on startup and backup. Update [the Windows launcher](Start-Catyq.ps1), Compose and empty-database recovery together.
2. Check API readiness, database access and schema compatibility before routing traffic. Report version, background failures and backup health without personal information.
3. Add `catyq.sh` with install, status, doctor, logs, backup, verify-backup and update commands. Check ports, free space and directories. Resume an interrupted installation while preserving keys.
4. Document shared proxy deployment. The default Caimack and Catyq stacks both publish ports 80 and 443. Serve Catyq on a separate hostname through the existing proxy while keeping database networks, volumes and secrets separate.
5. Pause writes, verify a backup using the current release, migrate, start the new version and compare totals. If the schema is incompatible, restore the original snapshot to another database with the previous image. Keep both databases until verification succeeds.

**Acceptance.** Exercise first install, restart, upgrade, interrupted upgrade and rollback on a test host. Confirm sign-in, transaction count, sums and a closed month.

### 9. Tagged releases

At baseline, all three Rust packages declared `0.1.0` while [Android](android/app/build.gradle.kts) and [the packager](deploy/package.py) declared `0.2.0`. Choose one application version source. Check Cargo.lock, an increasing Android versionCode and agreement with the release tag. Keep API versioning independent.

Build a pinned image, signed APK, Windows ZIP, source archive and SHA256SUMS from one commit. Keep source builds available. Check signatures, archive contents, a clean launch after extraction and an APK upgrade over the previous version. Include migrations, compatibility and rollback in the release notes.

## Documentation and field testing

Update each guide with the change it describes. The [documentation index](docs/README.md) links to setup, the owner guide, recovery, API, tests and the [historical acceptance report](docs/acceptance.md). Add architecture, configuration, troubleshooting, password recovery, contribution and release guides as those workflows stabilize. For future releases, map each specification scenario to a test, its result and any manual checks left.

Before everyday use, verify PDF sharing on a physical phone, next-day unlock, process death during a write, notifications and the complete A05 flow. Exercise Android and web together over external HTTPS.

Repeat the benchmark with 20,000 entries. Target a dashboard p95 under one second over 50 warm reads and a preview under 30 seconds for a 1,000-row PDF. Separately measure the first read after a write, memory and lock duration. [The loader](backend/crates/app/src/main.rs#L103) reads the entire history. If measurements show a bottleneck, start with SQL filtering and pagination for the transaction list and preserve complete history where calculations require it.
