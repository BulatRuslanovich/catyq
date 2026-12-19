# Catyq documentation

## Use Catyq

- [Quick start](../README.md) covers Windows, Linux and Android.
- [Budget guide](user-guide.md) walks through account setup, daily spending, statement imports and undo.
- [Release testing](acceptance.md) lists the supported document formats and the limits of the 0.2.0 trials.

## Run a server

- [Installation](installation.md) covers the local Windows package, Linux with Docker Compose, and building or signing an APK.
- [Backups, recovery and upgrades](operations.md) explains how to verify a backup, restore to a fresh database and roll back an upgrade.

## Develop and test

- [Development checks](testing.md) covers local tooling, isolated test databases, Android and Playwright.
- [HTTP API](api.md) describes authentication, revisions, retries and imports.
- [Budget calculations](../backend/crates/domain/src/lib.rs) use integer kopecks and an explicit calculation date.
- [Document readers](../backend/crates/import/src/lib.rs) handle spreadsheets and text PDFs.
- [Application server](../backend/crates/app/src/main.rs) serves the static web app, handles Axum requests and coordinates PostgreSQL and background tasks.
