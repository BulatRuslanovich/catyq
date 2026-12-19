# Release builds

Change the workspace version in [backend/Cargo.toml](../backend/Cargo.toml) and refresh `backend/Cargo.lock`. The three Rust packages inherit the version. [Gradle](../android/app/build.gradle.kts) computes `versionCode` as `major × 10000 + minor × 100 + patch`. Minor and patch must each be below 100. The HTTP API keeps its own version.

Run the [checks](testing.md). For version 0.3.0, verify the expected tag and build a source archive from the checked-out commit with Python 3.11+.

```bash
python3 deploy/package.py version --tag v0.3.0
python3 deploy/package.py source
```

The [tag workflow](../.github/workflows/release.yml) checks version agreement and increasing Android codes. It runs both jobs on the tagged commit.

1. Windows builds the executable, WASI reader and static web files, packages a ZIP, extracts it into a clean directory and tests login.
2. Linux builds the backend and frontend images independently, tests Compose and saves both in one Docker archive.
3. The Android build uses the repository secrets `CATYQ_KEYSTORE_BASE64` and `CATYQ_KEY_PASSWORD` with alias `catyq`. Set the repository variable `CATYQ_CERT_SHA256` to the signing certificate fingerprint.
4. [The packager](../deploy/package.py) checks the APK signature, application ID, version, certificate and ZIP contents. It generates `SHA256SUMS` for the APK, Windows ZIP, Docker archive and source ZIP. The workflow uploads artifacts for review. Publishing is a separate step.

Verify downloads with `sha256sum --check SHA256SUMS` from the artifact directory. See [installation](installation.md) for running the images or building from source.

## Release notes for 0.3.0

Start a fresh SQLite budget. This build has no data import or downgrade path for earlier development databases. Application updates on Android require the same signing identity and a higher version code. The optional HTTPS profile uses ports 80 and 443. Local installs use 127.0.0.1:8787.

Before distributing the build, record results from the [field checklist](../ROADMAP.md#remaining-field-checks), including installation on Windows and the APK update signed with the release key.
