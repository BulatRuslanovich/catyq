# Catyq

Catyq is a self-hosted personal budget for one owner. Track spending in Russian rubles, see what you can spend today and plan for bills and savings goals. The browser and Android clients share a Rust server and one SQLite database. Enter purchases or import statements manually.

## Start with Docker Compose

Install Docker with Compose and run this command from the project directory in Bash.

```bash
./catyq.sh
```

Choose a password of at least 12 characters. Open [Catyq](http://127.0.0.1:8787) and [set up your budget](docs/user-guide.md). Only the frontend publishes a port, on loopback. The server stores `catyq.sqlite` in the `data` volume. Run `docker compose down` to stop and `./catyq.sh` to start again. Removing the volume erases the budget.

## Windows x64

Install Node.js 24 with npm. Source builds also require stable Rust with MSVC. Run `.\Start-Catyq.ps1` in PowerShell, choose a password and open [the local app](http://127.0.0.1:8787). Press Ctrl+C to stop.

## Android

[Enable HTTPS](docs/operations.md#https), install the signed APK on Android 13 or later and enter the server URL without `/api/v1`. Sign in with the same password.

[Installation](docs/installation.md) · [Documentation](docs/README.md) · [Roadmap (RU)](docs/roadmap.md) · [Contributing](CONTRIBUTING.md)
