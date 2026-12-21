# Installation

Choose Windows for use on one PC or Linux with Docker Compose for a shared server. Android can connect over HTTPS or [private LAN HTTP](lan.md). Each installation owns one SQLite database. Run commands from the project root unless instructed otherwise.

## Windows x64

Install Node.js 24 with npm. The Windows package uses Node for the isolated WASI reader. A source build also needs stable Rust with the MSVC toolchain and rustup.

```powershell
.\Start-Catyq.ps1
```

At first launch set an owner password of at least 12 characters. Open [the local web app](http://127.0.0.1:8787). Press Ctrl+C to stop. Use the same data directory when you restart. If the port is busy, pass `-Port 8800`. Use `-DataDirectory` for a separate installation. Stop the application before rebuilding with `.\Start-Catyq.ps1 -Rebuild`.

The launcher stores the database in `%LOCALAPPDATA%\Catyq\catyq.sqlite` and the initial password hash in `owner.hash`. It serves the local interface and API together. Docker is optional on Windows.

## Docker Compose

Install Docker with Compose and Bash. Run the launcher from a source checkout or the extracted source archive. On Linux x64, you can also extract `Catyq-1.2.0-linux-x64.zip` and use the same commands in its `Catyq` directory. This [Linux package](releases.md#local-linux-x64-package) contains the compiled server and web files. If extraction removed executable permissions, run `bash catyq.sh`.

```bash
./catyq.sh
docker compose ps
```

Choose a password with at least 12 characters. The launcher creates `.env` and starts [the two services](../compose.yaml). Open [the local web app](http://127.0.0.1:8787). You can use the [sample CSV](../fixtures/example.csv) with a disposable budget. Run `docker compose down` to stop. Use the same directory and project name for subsequent starts.

For the prebuilt images, extract the matching source archive, load both images and supply the release tag on the first run.

```bash
docker load -i Catyq-1.2.0-server.tar.gz
CATYQ_TAG=1.2.0 ./catyq.sh
```

See [operations](operations.md) for a custom port, HTTPS with Caddy, a shared proxy and password reset.

## Android

Install the signed APK on Android 13 or later (API 33+). Enter the full HTTPS server address without `/api/v1` and the owner password. On the phone, 127.0.0.1 refers to the phone itself. To connect to a trusted home server over HTTP, [start the LAN listener](lan.md) and select **Разрешить HTTP в локальной сети**. Allow nearby devices when prompted on Android 17+. **Upgrading from 1.1.0 requires reinstalling the app.** See the [signing change](releases.md#release-notes-for-120) before uninstalling.

Choose Catyq from **Поделиться** (Share) or open **Ещё → Загрузить выписку**. With one saved profile, the app requests a preview automatically. Check the account, dates, rows and totals before confirming. For a different account, close the preview and pick the file through **Ещё**. If the connection drops after submitting an expense, retry with the same fields to reuse the request key.

### Build and sign

Use Android SDK 37.0, JDK 25 and the included Gradle wrapper. The original build used JBR 25. Debug builds allow local HTTP for localhost, 127.0.0.1 and the emulator host 10.0.2.2.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Set-Location android
.\gradlew.bat assembleDebug testDebugUnitTest
```

Updates need the original signing key with alias `catyq`. The following example assumes a keystore in `%USERPROFILE%\.catyq\catyq.jks` and a sibling password file. Keep both protected and separate from source and distributed APKs.

```powershell
$env:CATYQ_KEYSTORE = "$HOME\.catyq\catyq.jks"
$env:CATYQ_KEY_PASSWORD = Get-Content "$HOME\.catyq\password"
try {
    .\gradlew.bat assembleRelease
} finally {
    Remove-Item Env:CATYQ_KEY_PASSWORD
}
```

Use a separate `GRADLE_USER_HOME` if shared AAR transforms fail. Release APKs appear under `android/app/build/outputs/apk/release`. The [release version](releases.md) determines `versionCode`.
