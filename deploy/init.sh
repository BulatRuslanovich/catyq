#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
: "${1:?Укажите домен}"
[[ "$1" =~ ^[a-zA-Z0-9.-]+$ ]] || exit 1
[[ ! -e .env ]] || { echo ".env уже существует"; exit 1; }
secrets=/srv/catyq/secrets
copies=${2:-/srv/catyq/backups}
[[ "$copies" =~ ^/[a-zA-Z0-9_./-]+$ && "$copies" != / ]] || exit 1
[[ ! -e "$secrets/owner.hash" && ! -e "$secrets/backup.key" && ! -e "$copies" ]] || { echo "Для новой установки нужны пустые пути"; exit 1; }
docker build -t catyq-bootstrap -f deploy/Dockerfile .
read -rs -p "Пароль владельца (12+ символов) " password
echo
hash=$(printf '%s\n' "$password" | docker run --rm -i --network none catyq-bootstrap hash)
unset password
install -d -m 700 -o 10001 -g 10001 "$secrets" "$copies"
printf '%s\n' "$hash" > "$secrets/owner.hash"
openssl rand 32 > "$secrets/backup.key"
chown 10001:10001 "$secrets/owner.hash" "$secrets/backup.key"
printf 'DOMAIN=%s\nDB_PASSWORD=%s\nSECRETS_DIR=%s\nBACKUP_DIR=%s\n' "$1" "$(openssl rand -hex 32)" "$secrets" "$copies" > .env
docker compose up --build -d