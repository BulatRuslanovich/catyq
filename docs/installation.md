# Installation

Choose Windows for use on one PC or Linux with HTTPS for a server accessible from Android. Each installation owns its database and key. Run commands from the project root unless instructed otherwise.

## Windows x64

Install Node.js 24 with npm. The Windows package uses Node for the isolated WASI reader and for initial PostgreSQL installation. A source build also needs stable Rust with the MSVC toolchain and rustup.

```powershell
.\Start-Catyq.ps1
```

At first launch set an owner password of at least 12 characters. Open [the local web app](http://127.0.0.1:8787). Press Ctrl+C to stop. Use the same data directory when you restart. If the port is busy, pass `-Port 8800`. Use `-DataDirectory` for a separate installation. Stop the application before rebuilding with `.\Start-Catyq.ps1 -Rebuild`.

The script binds the app and a dedicated PostgreSQL instance to 127.0.0.1 on ports 8787 and 54840. Local testing used PostgreSQL 18.1. Docker is optional on this path. HTTP on loopback is intended for use on this PC only.

The default directory `%LOCALAPPDATA%\Catyq` contains PostgreSQL data, the owner password hash and backups. Keep a protected copy of `backup.key` off the computer. Copy the `backups` directory to separate storage.

### Upgrade from 0.1.0

Stop the old instance, back up the data directory and key, extract the new archive into another folder and point the script at the existing data directory. Migrations run at startup. Never run two instances against one data directory. The 0.2.0 package contains the static site in `frontend/out-v2` and the server in `backend/target/v2/release`.

## Linux server

Prepare Docker with Compose, OpenSSL, a domain with a DNS record pointing to the host and available TCP ports 80 and 443. The default Caddy setup uses both. If you already host Caimack or another proxy on these ports, plan a shared proxy or use a separate host before installing.

Use a new backup path on a separate disk. Replace both example arguments.

```bash
sudo bash deploy/init.sh finance.example.org /mnt/backups/catyq
sudo docker compose ps
```

The installer prompts for the owner password and writes an Argon2id hash, a backup key and `.env`. The application runs as UID 10001 and reads files under `/srv/catyq/secrets`. The installer refuses to overwrite an existing deployment. See [operations](operations.md) for upgrades.

For manual setup, start with [.env.example](../.env.example). Set `DOMAIN`, use a random hexadecimal `DB_PASSWORD` and set `SECRETS_DIR` and `BACKUP_DIR`. The secrets directory needs `owner.hash` from the `catyq hash` command, which reads the password on standard input, and a `backup.key` containing exactly 32 random bytes. The hash initializes a new owner. Replacing the file alone leaves an existing owner's password unchanged.

Caddy serves the web app and API on one origin. PostgreSQL 17 uses a named volume. Only the proxy publishes ports. Test HTTPS, a synthetic import and [recovery](operations.md) before relying on the server.

## Android

Install the signed APK on Android 13 or later (API 33+). Enter the full HTTPS server address without `/api/v1` and the owner password. On the phone, 127.0.0.1 refers to the phone itself.

Choose Catyq from **Поделиться** (Share) or open **Ещё → Загрузить выписку**. With one saved profile, the app requests a preview automatically. Check the account, dates, rows and totals before confirming. For a different account, close the preview and pick the file through **Ещё**. If the connection drops after submitting an expense, retry with the same fields to reuse the request key.

### Build and sign

Use Android SDK 37.0, JDK 25 and the included Gradle wrapper. The original build used JBR 25. Debug builds allow local HTTP for localhost, 127.0.0.1 and the emulator host 10.0.2.2.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Set-Location android
.\gradlew.bat assembleDebug testDebugUnitTest
```

Updates need the original signing key with alias `catyq`. The following example assumes a keystore in `%USERPROFILE%\.catyq\catyq.jks` and a sibling password file. Keep both protected and separate from source, database backups and distributed APKs.

```powershell
$env:CATYQ_KEYSTORE = "$HOME\.catyq\catyq.jks"
$env:CATYQ_KEY_PASSWORD = Get-Content "$HOME\.catyq\password"
try {
    .\gradlew.bat assembleRelease
} finally {
    Remove-Item Env:CATYQ_KEY_PASSWORD
}
```

Use a separate `GRADLE_USER_HOME` if shared AAR transforms fail. Release APKs appear under `android/app/build/outputs/apk/release`. Increment `versionCode` for each published update.
