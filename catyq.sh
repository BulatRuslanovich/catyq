#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077

fail() { echo "$*" >&2; exit 1; }

configure_lan() {
    local address=$1 prefix a b c d octet ip network mask
    [[ $address =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/[1-9][0-9]?$ ]] ||
        fail 'Укажите адрес этой машины с префиксом сети, например 192.168.1.13/24'
    LAN_HTTP_HOST=${address%/*}
    prefix=${address#*/}
    IFS=. read -r a b c d <<< "$LAN_HTTP_HOST"
    for octet in "$a" "$b" "$c" "$d"; do
        [[ $octet != 0?* ]] && (( octet <= 255 )) || fail 'Неверный IPv4'
    done
    (( prefix <= 32 && (
        (a == 10 && prefix >= 8) ||
        (a == 172 && b >= 16 && b <= 31 && prefix >= 12) ||
        (a == 192 && b == 168 && prefix >= 16)
    ) )) || fail 'Вся подсеть должна быть внутри 10.0.0.0/8, 172.16.0.0/12 или 192.168.0.0/16'
    ip=$(( a << 24 | b << 16 | c << 8 | d ))
    mask=$(( (1 << (32 - prefix)) - 1 ))
    network=$(( ip & ~mask ))
    (( prefix >= 31 || (ip != network && ip != network + mask) )) ||
        fail 'Укажите IP машины, а не адрес сети или широковещательный адрес'
    printf -v LAN_HTTP_CIDR '%d.%d.%d.%d/%d' "$a" "$((network >> 16 & 255))" \
        "$((network >> 8 & 255))" "$((network & 255))" "$prefix"
    export LAN_HTTP_HOST LAN_HTTP_CIDR
}

compose=(docker compose)
up=(up -d --wait)
if (( $# )); then
    [[ $1 == lan && ( $# == 2 || ( $# == 3 && $3 == --check ) ) ]] ||
        fail 'Использование: ./catyq.sh [lan IPv4/префикс [--check]]'
    configure_lan "$2"
    compose+=(-f compose.yaml -f compose.lan.yaml)
    settings=$(OWNER_HASH=check "${compose[@]}" config --environment |
        sed -nE '/^(APP_PORT|CATYQ_TAG|CATYQ_LOCAL|COMPOSE_PROFILES)=/p')
    port=8787
    tag=local
    while IFS='=' read -r key value; do
        case "$key" in
            APP_PORT) port=${value:-8787} ;;
            CATYQ_TAG) tag=${value:-local} ;;
            CATYQ_LOCAL) [[ ${value:-1} == 1 ]] || fail 'Для HTTP в локальной сети нужен CATYQ_LOCAL=1' ;;
            COMPOSE_PROFILES) [[ ,${value//[[:space:]]/}, != *,https,* ]] || fail 'Отключите профиль HTTPS перед запуском локального HTTP' ;;
        esac
    done <<< "$settings"
    printf 'Catyq в локальной сети: http://%s:%s (подсеть %s)\n' "$LAN_HTTP_HOST" "$port" "$LAN_HTTP_CIDR"
    echo 'HTTP не шифрует пароль и бюджет. Используйте только доверенную сеть.'
    if [[ ${3:-} == --check ]]; then
        OWNER_HASH=check "${compose[@]}" config --quiet
        exit 0
    fi
    # Existing source installations may still have the previous frontend image.
    if [[ -f .env && $tag == local ]]; then up+=(--build); fi
fi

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
exec "${compose[@]}" "${up[@]}"
