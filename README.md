# Catyq

Catyq is a self-hosted personal budget for one owner. Track spending in Russian rubles, see what you can spend today and plan for bills and savings goals. The browser and Android clients share a Rust server and one SQLite database. Enter purchases or import statements manually.

## Start with Docker Compose

Install Docker with Compose and run this command from the project directory in Bash.

```bash
./catyq.sh
```

Choose a password of at least 12 characters. Open [Catyq](http://127.0.0.1:8787) and [set up your budget](docs/user-guide.md). Only the frontend publishes a port, on loopback by default. The server stores `catyq.sqlite` in the `data` volume. Run `docker compose down` to stop. Removing the volume erases the budget.

## Home network

For a trusted network, replace the example with the host's private IPv4 address and prefix. This starts both services and shares the same budget with the browser and Android. HTTP sends passwords and budget data without encryption.

```bash
./catyq.sh lan 192.168.1.13/24
```

Open `http://192.168.1.13:8787` on your phone. Repeat the LAN command to restart, or run `./catyq.sh` to return to loopback. [Инструкция для домашней сети и Android](docs/lan.md)

## Windows x64

Install Node.js 24 with npm. Source builds also require stable Rust with MSVC. Run `.\Start-Catyq.ps1` in PowerShell, choose a password and open [the local app](http://127.0.0.1:8787). Press Ctrl+C to stop.

## Android

Install the signed APK on Android 13 or later and enter the server URL without `/api/v1`. Use [HTTPS](docs/operations.md#https) or explicitly allow HTTP for a private LAN address. Sign in with the same password.

[Installation](docs/installation.md) · [Documentation](docs/README.md) · [Roadmap (RU)](docs/roadmap.md) · [Contributing](CONTRIBUTING.md)
