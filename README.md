# Catyq

Catyq is a self-hosted personal budget for one owner. Track spending in Russian rubles, see what you can spend today, and plan for bills and savings goals. The web and Android apps share a Rust calculation engine. You can enter purchases or import statements. Catyq has no connection to your bank.

The last documented trial release is [0.2.0](docs/acceptance.md). The current branch includes database migration 005. Before upgrading, [back up your data](docs/operations.md) with the version you currently run.

## Run locally on Windows x64

Install Node.js 24 with npm. Building from source also requires stable Rust with MSVC. From the project root, run PowerShell.

```powershell
.\Start-Catyq.ps1
```

Choose an owner password of at least 12 characters. Open [Catyq on this PC](http://127.0.0.1:8787). Press Ctrl+C to stop the server. Keep a protected copy of `%LOCALAPPDATA%\Catyq\backup.key` off the machine, separate from your backups.

## Run a Linux server and connect Android

For a fresh installation, prepare Docker with Compose, OpenSSL, a domain pointing to the host, and TCP ports 80 and 443. Replace the example domain and choose a new backup directory on a separate disk. If an existing proxy already owns those ports, resolve the port conflict before running the installer.

```bash
sudo bash deploy/init.sh finance.example.org /mnt/backups/catyq
sudo docker compose ps
```

Open your HTTPS address. On Android 13 or later, install the signed APK and enter the same URL without `/api/v1`. Sign in with the owner password. See [installation](docs/installation.md) for build instructions and storage locations.

## Start a budget

1. [Set up accounts and a monthly plan](docs/user-guide.md). Try the [sample CSV](fixtures/example.csv) on a disposable installation.
2. [Verify the first backup](docs/operations.md) and store your key separately.
3. To work on the code, start with `make help` and the [testing guide](docs/testing.md).

[Documentation](docs/README.md) · [HTTP API](docs/api.md) · [Release testing](docs/acceptance.md)
