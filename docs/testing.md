# Development checks

Run commands from the repository root unless a step changes directories. [GitHub Actions](../.github/workflows/checks.yml) runs checks on pull requests, pushes to main and manual dispatch. The standard suite uses synthetic data and temporary credentials.

## Linux setup

Install Git, GNU Make, Bash, stable Rust with rustfmt and Clippy, a C compiler, Node.js 24 with npm, Python 3.11+ with venv, Docker with Compose and DejaVu Sans. Set `CATYQ_TEST_FONT` to a TTF with Cyrillic and the ruble sign if the font lives elsewhere.

```bash
make help
make setup
make check
make test-db
make smoke
```

`make setup` installs the web and API test dependencies from their respective lockfiles and creates `output/venv`. To use your own Python environment, install `tests/requirements.txt` there and run `make PYTHON=/path/to/python smoke`.

| Target | Coverage |
|---|---|
| `make rust-check` | Formatting, Clippy with warnings treated as errors, and Rust tests |
| `make web-check` | ESLint, Prettier, TypeScript, Vitest and the static Next.js export under `frontend/out` |
| `make deploy-check` | Installer syntax, loopback and LAN Compose configurations, subnet validation, HTTP test configuration guards, OpenAPI schemas, documentation links and JSON examples |
| `make check` | All three groups above |
| `make test-db` | Concurrent claim of a single event using in-memory SQLite |
| `make smoke` | Parser limits, XLSX, CSV, both T-Bank PDF layouts, mismatched totals, conflicts, retries, undo, closing a month and SQLite integrity |
| `make test-expense` | Chromium with the actual Rust server and a disposable database. Run after building the web app and installing Chromium. |
| `make benchmark` | A separate 20,000-entry development benchmark. The local debug build differs from the release environment in the [acceptance report](acceptance.md) |
| `make container-check` | Separate backend and frontend builds, local UI, login, reset, revocation, restart and Nginx LAN allow/deny checks on a disposable volume |
| `make benchmark-release` | Release builds, SQLite and local HTTPS with 2 CPUs and 3,880 MiB total. Requires Linux cgroup v2 and Compose 2.24.4+ |
| `make android-check` | JUnit, Android Lint and debug builds of the app and instrumentation APKs |
| `make layout` | Chromium checks across five tabs, dialogs, screen widths, interaction states and a lost expense response |

## Source formatting

Use `make format` to rewrite sources and `make format-check` to check them without writing. Both commands use Cargo, the frontend's pinned Prettier, Ruff and ktfmt. Install Ruff 0.17.8 in the development environment and put the ktfmt 0.55 standalone jar in `output/ktfmt.jar`, or supply `RUFF` and `KTFMT_JAR` to Make. These tools are only required for the combined formatting targets. Generated outputs, lockfiles, fixtures and Gradle wrapper files stay outside the source patterns.

The [layout runner](../tests/responsive.mjs) installs a fresh [synthetic browser budget](../tests/browser/budget.mjs) for each viewport. [Interaction checks](../tests/browser/interactions.mjs) cover keyboard focus, touch, hover and the width matrix.

## API contract checks

The [examples](../fixtures/api/) describe a synthetic budget and a single ₽35.42 purchase. Use the same files for [JSON Schema checks](../tests/contract.test.mjs), [web tests](../frontend/app/api.test.ts) and [Android unit tests](../android/app/src/test/java/ru/catyq/app/ApiContractTest.kt). The Android app packages these files only for tests.

1. Run `node --test tests/contract.test.mjs` to check the examples against [OpenAPI](../backend/crates/app/openapi.json). Negative cases remove required fields and supply invalid amounts.
2. Run `make smoke` to validate actual Rust responses and successful JSON requests. A loopback proxy drops a response after commit. The tests verify the original receipt, changed payload rejection, concurrent edits from two sessions and retries for imports and month closing.
3. Run `make web-check` and `make android-check` to check client parsing. Playwright and Android instrumentation each use a simulated server and assert that the transaction list contains a single expense after recovery. See the [UI test instructions](#browser-and-android-tests).

When changing the API, capture examples only from synthetic data, update the schema and test both clients. Keep new response fields compatible with installed versions.

## Database isolation

[The runner](../tests/run.py) starts each HTTP scenario with a new temporary SQLite file, random credentials and a loopback port. The advanced test checks saved batches, revisions and closed months and runs `PRAGMA integrity_check` after the server exits. The Compose checks use independent random project names and remove their own volumes. Never point writing tests at a personal installation.

The standard suite skips `check_local_statement_overlap`. To run that optional check locally, set `CATYQ_TEST_CERTIFICATE` and `CATYQ_TEST_MONTHLY` to two PDFs for the same account where the certificate covers the full monthly statement. Keep these documents out of CI.

```bash
cargo test --manifest-path backend/Cargo.toml -p catyq-app check_local_statement_overlap -- --ignored
```

## Browser and Android tests

After `make web-check`, use the project's pinned Playwright version to install Chromium. Minimal Linux installations may also require system libraries.

```bash
frontend/node_modules/.bin/playwright install chromium --only-shell
make layout
make test-expense
```

Keep port 8795 free or set `CATYQ_LAYOUT_PORT` to another free port. Set `CATYQ_LAYOUT_WORKERS` to run multiple independent themes in parallel if the host has enough resources. The default is one worker. Playwright starts a [loopback Node server](../tests/browser/serve.mjs) that reads the built export once at startup. Run `make web-check` before testing a new build. Each viewport gets its own browser context and test timeout. The [navigation helper](../tests/browser/load.mjs) reports failed Next.js assets separately from expected API failures. Running from the project root writes screenshots under `output/playwright`.

To stress the chart flow without changing the configured timeout or retrying failed tests, run `npx --no-install --prefix frontend playwright test -c frontend/playwright.config.mjs -g "expense chart" --workers=6 --repeat-each=24`.

The separate [browser integration test](../frontend/expense.mjs) interrupts one purchase after commit and a second purchase before the server sees it. The browser should recover the first by looking up its key and replay the second exactly once. The test checks the transaction count and spending total after each purchase.

For Android, use JDK 25, Android SDK 37.0 and the included Gradle wrapper. Set `ANDROID_HOME`. CI builds the instrumentation APK. To run the UI tests, start a test emulator and run `./gradlew connectedDebugAndroidTest` from `android`.

For a physical [LAN check](lan.md), use a disposable budget. Confirm the phone can reach `/health/ready`, then try signing in without HTTP consent and with a public IP. Both attempts should stop before a request is sent. On Android 17+, deny local network access and retry with permission. Check that the same test expense appears once after reopening the app and refreshing a second browser. Sign out and confirm that the HTTP checkbox is clear.

After changing the web landscape or mascot, run `node frontend/android-scenes.mjs` with the same Playwright installation. It renders all seasons, times of day and moods, including the empty landscape for the plan. Commit the generated WebP files in `drawable-nodpi` and the aliases in `values/scenes.xml` together. Android uses the same Onest, Oswald and Nunito typefaces as the web app. Their licenses are in `android/app/src/main/assets`.

[TabLayoutTest](../android/app/src/androidTest/java/ru/catyq/app/TabLayoutTest.kt) selects all five tabs for each style and theme using the synthetic dashboard. To save PNGs on a disposable emulator with both debug APKs installed, run `adb shell am instrument -w -e class ru.catyq.app.TabLayoutTest -e captureTabs true ru.catyq.app.test/androidx.test.runner.AndroidJUnitRunner`. The app's private `cache/test-tabs` directory holds the captures. Regular runs do not write screenshots.

The [balance workflow](../frontend/balances.mjs) also runs under `make test-expense`. To include the native Android round trip, use a fresh disposable emulator with both debug APKs installed, adb on PATH and `CATYQ_TEST_EMULATOR` set to its serial (for example `emulator-5554`). The test forwards the disposable server to emulator loopback, signs in, compares the totals, changes the reserve on Android and reloads the browser. The ordinary instrumentation suite skips this case without the temporary server arguments.

## Windows PowerShell

```powershell
cargo fmt --manifest-path backend/Cargo.toml --all --check
cargo clippy --manifest-path backend/Cargo.toml --workspace --all-targets --locked -- -D warnings
cargo test --manifest-path backend/Cargo.toml --workspace --locked
npm ci --prefix tests --ignore-scripts
npm ci --prefix frontend
npm --prefix frontend run lint
npm --prefix frontend run format:check
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build
node --test tests/contract.test.mjs tests/config.test.mjs tests/docs.test.mjs
.\android\gradlew.bat -p android testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest
```

The isolated HTTP runner also supports Windows with Python, the built WASI reader and Node.js on PATH. Set `CATYQ_READER` to the compiled reader if it is outside the default target directory. [Start-Catyq.ps1](../Start-Catyq.ps1) also builds a WASI reader for Windows and opens the local SQLite file. Pass a new `-DataDirectory` for manual testing.

## Windows reader checks

After building with the Windows script, create `output`, install Python dependencies and select a suitable font. The examples use Arial.

```powershell
New-Item -ItemType Directory -Force output
python -m pip install -r tests/requirements.txt
python tests/statement_table.py output/table.xlsx
python tests/synthetic_pdf.py output/bench.pdf
python tests/statement.py output/fiction.pdf C:/Windows/Fonts/arial.ttf
python tests/statement.py output/mismatch.pdf C:/Windows/Fonts/arial.ttf --mismatch
python tests/statement.py output/monthly.pdf C:/Windows/Fonts/arial.ttf --monthly
python tests/statement.py output/monthly-bad.pdf C:/Windows/Fonts/arial.ttf --monthly --mismatch
python tests/parse.py backend/target/release/catyq-app.exe output/table.xlsx output/bench.pdf
python tests/limits.py backend/target/release/catyq-app.exe
python tests/check_statement.py output/fiction.pdf --expect 2 12300 41235
```

To reproduce I01 locally, supply the original certificate path. This compares the native and WASI rows in memory and prints only counts and totals in kopecks. It requires no server or database. Omit `--expect` and the three values when checking another document.

```powershell
python tests/check_statement.py "D:/private/certificate.pdf" --expect 987 65115715 76252156
```
