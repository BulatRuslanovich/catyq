# Release builds

Change the workspace version in [backend/Cargo.toml](../backend/Cargo.toml) and refresh `backend/Cargo.lock`. The three Rust packages inherit the version. [Gradle](../android/app/build.gradle.kts) computes `versionCode` as `major × 10000 + minor × 100 + patch`. Minor and patch must each be below 100. The HTTP API keeps its own version.

Run the [checks](testing.md). For version 1.0.0, verify the expected tag and build a source archive from the checked-out commit with Python 3.11+.

```bash
python3 deploy/package.py version --tag v1.0.0
python3 deploy/package.py source
```

The [tag workflow](../.github/workflows/release.yml) checks version agreement and increasing Android codes. It runs both jobs on the tagged commit.

1. Windows builds the executable, WASI reader and static web files, packages a ZIP, extracts it into a clean directory and tests login.
2. Linux builds the backend and frontend images independently, tests Compose and saves both in one Docker archive.
3. For offline Android signing, keep the existing key on the signing machine. Run `sh android/gradlew -p android :app:testReleaseUnitTest :app:assembleRelease` with `CATYQ_KEYSTORE` and `CATYQ_KEY_PASSWORD` set privately. On Windows use `android/gradlew.bat`. Place the signed APK in `release/Catyq-1.0.0.apk`. Verify its certificate against the previous release before publishing. Without signing secrets, the tag workflow runs the release build and tests, then downloads the published APK for signature and version verification. The APK must be available when that step runs.
   For signing on the runner, configure both repository secrets `CATYQ_KEYSTORE_BASE64` and `CATYQ_KEY_PASSWORD` with alias `catyq`. The repository variable `CATYQ_CERT_SHA256` can override the pinned Catyq certificate fingerprint for a separately signed fork.
4. [The packager](../deploy/package.py) checks the APK signature, application ID, version, certificate and ZIP contents. It generates `SHA256SUMS` for the APK, Windows ZIP, Docker archive and source ZIP. The workflow uploads artifacts for review. Publishing is a separate step.

Verify downloads with `sha256sum --check SHA256SUMS` from the artifact directory. See [installation](installation.md) for running the images or building from source.

## Release notes for 1.0.0

The SQLite schema is unchanged from 0.3.0. Back up the data directory before updating. For development builds with a different schema, use a separate data directory. Never delete an existing budget to install an update. Application updates on Android require the same signing identity and a higher version code. The optional HTTPS profile uses ports 80 and 443. Local installs use 127.0.0.1:8787.

Before distributing the build, record the results of a clean Windows installation and an Android upgrade using the APK signed with the release key.
