# Release builds

Change the workspace version in [backend/Cargo.toml](../backend/Cargo.toml) and refresh `backend/Cargo.lock`. The three Rust packages inherit the version. [Gradle](../android/app/build.gradle.kts) computes `versionCode` as `major × 10000 + minor × 100 + patch`. Minor and patch must each be below 100. The HTTP API keeps its own version.

Run the [checks](testing.md). For version 1.2.0, verify the expected tag and build a source archive from the checked-out commit with Python 3.11+. Commit the release files first, since the archive uses `HEAD`.

```bash
python3 deploy/package.py version --tag v1.2.0
python3 deploy/package.py source --tag v1.2.0
```

The [tag workflow](../.github/workflows/release.yml) checks version agreement and increasing Android codes. It runs both jobs on the tagged commit.

1. Windows builds the executable, WASI reader and static web files, packages a ZIP, extracts it into a clean directory and tests login.
2. Linux builds the backend and frontend images independently, tests Compose and saves both in one Docker archive.
3. Keep the signing key on the signing machine. For offline signing, use the commands below. On Windows use `android/gradlew.bat`. Without signing secrets, the tag workflow runs the release build and tests, then downloads the signed APK from the corresponding GitHub release. The APK must be available when that step runs.
   For signing on the runner, configure both repository secrets `CATYQ_KEYSTORE_BASE64` and `CATYQ_KEY_PASSWORD` with alias `catyq`. The repository variable `CATYQ_CERT_SHA256` can override the pinned Catyq certificate fingerprint for a separately signed fork.
4. [The packager](../deploy/package.py) checks the APK signature, application ID, version, certificate and ZIP contents. It generates `SHA256SUMS` for the APK, Windows ZIP, Docker archive and source ZIP. The workflow uploads artifacts for review. Publishing is a separate step.

Verify downloads with `sha256sum --check SHA256SUMS` from the artifact directory. See [installation](installation.md) for running the images or building from source.

## Local Linux x64 package

For a machine with Docker Compose, package an existing x86-64 Linux release binary and static export with [runtime Dockerfiles](../deploy/linux/). Build with a glibc version compatible with Debian 13. The resulting ZIP uses the same launcher and Compose volume as the checkout. Docker needs the Debian and Nginx runtime images on first use. Extract the ZIP before running the launcher. Only the image archive from CI is intended for `docker load`.

```bash
cargo build --manifest-path backend/Cargo.toml --release --locked -p catyq-app
npm --prefix frontend run build
python3 deploy/package.py linux --tag v1.2.0
```

## Sign on Linux

With JDK 25 and `ANDROID_HOME` configured, use the protected files in `~/.catyq`. Back up both files securely outside the checkout. Never copy them into the release.

```bash
(
  set -e
  export CATYQ_KEYSTORE="$HOME/.catyq/catyq.jks"
  export CATYQ_KEY_PASSWORD="$(cat "$HOME/.catyq/password")"
  sh android/gradlew -p android :app:testReleaseUnitTest :app:assembleRelease
  mkdir -p release
  cp android/app/build/outputs/apk/release/app-release.apk release/Catyq-1.2.0.apk
  python3 deploy/package.py apk --tag v1.2.0
)
```

Once the signed APK, Linux binary and web export are ready, run the following commands on the release commit. They verify the APK, create the Linux and source archives, and write and check the three local checksums.

```bash
python3 deploy/package.py local --tag v1.2.0
(cd release && sha256sum --check SHA256SUMS)
```

## Release notes for 1.2.0

- Generate a car loan schedule from the remaining total including interest, the regular payment and the first unpaid date. Adjust individual instalments or preview an early repayment without changing the saved schedule.
- The daily budget shows tomorrow's revised allowance after overspending. A shortfall warning gives the first date and amount that scheduled payments would leave uncovered even if spending stops.
- Reconcile account balances during the monthly review. Blank fields leave accounts unchanged and zero records an empty account. A zero savings target disables suggested replacement deposits.
- **Android signing.** Version 1.2.0 (code 10200) uses the original 1.0.0 key again. Android can update 1.0.0 directly. For 1.1.0, check that changes have reached the server, save the server address and confirm you know the owner password. Uninstall 1.1.0, then install 1.2.0 and sign in again. Uninstalling clears local settings.
- Back up the server database before upgrading. Keep the existing Compose project, data volume and `.env` file. Upgrade the server before using the new loan fields.

## Release notes for 1.1.0

- The web and Android interfaces have updated navigation, artwork, typography and budget views. Browser tabs follow the selected section and style.
- [LAN mode](lan.md) adds an optional private IPv4 listener with a subnet filter. Local-only access remains the default. Web writes work without `crypto.randomUUID` over HTTP.
- Android asks for permission on Android 17+ before connecting to a local IP. An explicit HTTP opt-in applies to one private server and port for the session. HTTPS verification stays enabled.
- **Signing change.** Version 1.1.0 (Android code 10100) establishes a new signing identity. Android cannot install this APK over an installation signed with the 1.0.0 key. Confirm that changes are on the server and you know the owner password before uninstalling the old app. Local app settings will be lost.
- The database schema and HTTP API version are unchanged from 1.0.0. Back up the data before upgrading. Keep the same Compose project and volume.

The default certificate SHA-256 is pinned in [the packager](../deploy/package.py). Check any existing CI signing credentials or fingerprint override against this fingerprint before running the tag workflow.
