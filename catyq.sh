#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077

if [[ ! -f .env ]]; then
    read -rs -p "Пароль владельца Catyq (12+ символов) " password
    echo
    if (( ${#password} < 12 )); then
        echo 'Минимум 12 символов' >&2
        exit 1
    fi
    if [[ -z ${CATYQ_TAG:-} ]]; then
        docker build -t catyq-backend:local backend
        docker build -t catyq-frontend:local frontend
    fi
    hash=$(printf '%s\n' "$password" | docker run --rm -i --network none "catyq-backend:${CATYQ_TAG:-local}" hash)
    unset password
    [[ $hash == '$argon2id$'* ]]
    set -C
    printf "OWNER_HASH='%s'\n" "$hash" > .env
    if [[ -n ${CATYQ_TAG:-} ]]; then
        printf 'CATYQ_TAG=%s\n' "$CATYQ_TAG" >> .env
    fi
fi
exec docker compose up -d --wait
