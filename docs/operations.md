# Running Catyq

## Local configuration

Run [catyq.sh](../catyq.sh) from the source directory. It creates a private `.env` with an Argon2id password hash. The server uses this hash only when creating the owner. See [.env.example](../.env.example) for settings. Edit the generated file and run `docker compose up -d --wait` after changes.

| Setting | Default | Purpose |
|---|---|---|
| `APP_PORT` | `8787` | Host port on 127.0.0.1 |
| `CATYQ_LOCAL` | `1` | Permit browser cookies over loopback HTTP. Set to `0` for HTTPS. |
| `COMPOSE_PROFILES` | Empty | Enable the optional Caddy service with `https` |
| `DOMAIN` | `localhost` | Hostname for Caddy |
| `CATYQ_TAG` | `local` | Tag shared by the two Catyq images |

The backend runs as UID 10001. Its volume `data` contains `/data/catyq.sqlite`. Only one server should open that file. SQLite can create a temporary journal while writing. Keep the directory writable. Running `docker compose down` keeps the volume. **Adding `-v` deletes the budget.**

On Windows the launcher stores `catyq.sqlite` and `owner.hash` in `%LOCALAPPDATA%\Catyq` by default. Keep the directory private. Anyone with direct access to the database can read its contents.

## HTTPS

If a proxy already runs on the host, give Catyq its own hostname and forward all paths to `http://127.0.0.1:8787`. Set `CATYQ_LOCAL=0` and leave the Caddy profile disabled. A proxy in a separate container needs a reachable upstream, since its loopback belongs to that container.

To use the included [Caddyfile](../deploy/Caddyfile), point a domain at this host and make TCP ports 80 and 443 available. Add the following lines to `.env` and replace the example hostname.

```dotenv
COMPOSE_PROFILES=https
DOMAIN=finance.example.org
CATYQ_LOCAL=0
```

Run `docker compose up -d --wait` and sign in at the HTTPS address. To disable Caddy, run `docker compose down` before removing these lines and starting again.

## Reset the password

From the project directory, enter a new password of at least 12 characters.

```bash
read -rs -p 'New password ' password
printf '%s\n' "$password" | docker compose exec -T backend catyq reset-password
unset password
```

On Windows stop Catyq first. Adjust the database path for a custom data directory.

```powershell
$env:CATYQ_DB = Join-Path $env:LOCALAPPDATA 'Catyq\catyq.sqlite'
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$password = Read-Host 'New password' -AsSecureString
try {
  [Net.NetworkCredential]::new('', $password).Password | & .\backend\target\release\catyq-app.exe reset-password
} finally {
  $password.Dispose()
  Remove-Item Env:CATYQ_DB
}
```

The reset updates the owner in SQLite and revokes existing sessions. Sign in again on each device.

## Troubleshooting

- **Port busy** — Set `APP_PORT=8800` in `.env` and restart Compose. Use `-Port 8800` on Windows.
- **No response** — Check `docker compose ps`, `docker compose logs --tail 50 backend frontend` and [readiness](http://127.0.0.1:8787/health/ready).
- **SQLite cannot open the file** — Check free space and write permissions on the data directory. Keep the volume attached to the backend.
- **Source edits missing** — Run `docker compose up -d --build --wait`. To rebuild only the interface use `docker compose up -d --build --no-deps frontend`.
- **Phone cannot connect** — Open the HTTPS address on the phone and check the certificate and hostname. Loopback on the phone refers to the phone itself.
