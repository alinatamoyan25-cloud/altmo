#!/usr/bin/env bash
# Stores the info@altamo.store mailbox password only on the Russian VM.
# Never enables customer letters, personal-data collection or payments.
set -euo pipefail

ENV_FILE="${ENV_FILE:-/opt/altamo/.env}"
if [[ "$ENV_FILE" == "/opt/altamo/.env" && $EUID -ne 0 ]]; then
  echo "Запустите с sudo: sudo bash $0"
  exit 1
fi
if [[ ! -f "$ENV_FILE" ]]; then
  echo "Файл настроек не найден: $ENV_FILE"
  exit 1
fi
if [[ -L "$ENV_FILE" ]]; then
  echo "Файл настроек не должен быть символической ссылкой."
  exit 1
fi

IFS= read -r -s -p "Пароль ящика info@altamo.store: " SMTP_PASSWORD
echo ""
if [[ -z "$SMTP_PASSWORD" ]]; then
  echo "Без изменений."
  exit 0
fi
# Single quotes are read literally by both systemd and bash.
if [[ "$SMTP_PASSWORD" == *"'"* ]]; then
  echo "Пароль содержит одинарную кавычку. Смените его в REG.RU и повторите."
  exit 1
fi

umask 077
TMP_FILE="$(mktemp "${ENV_FILE}.XXXXXX")"
trap 'rm -f "${TMP_FILE:-}"' EXIT
grep -Ev '^(ALTAMO_SMTP_(HOST|PORT|USER|PASSWORD)|ALTAMO_ORDER_EMAILS_ENABLED)=' "$ENV_FILE" > "$TMP_FILE" || true
{
  echo "ALTAMO_SMTP_HOST=mail.hosting.reg.ru"
  echo "ALTAMO_SMTP_PORT=465"
  echo "ALTAMO_SMTP_USER=info@altamo.store"
  printf "ALTAMO_SMTP_PASSWORD='%s'\n" "$SMTP_PASSWORD"
  echo "ALTAMO_ORDER_EMAILS_ENABLED=false"
} >> "$TMP_FILE"
# The API service must read it, but no other local user should.
if [[ "$ENV_FILE" == "/opt/altamo/.env" ]] && id -u altamo >/dev/null 2>&1; then
  # Same as the hardened layout: only root writes, the API group reads.
  chown root:altamo "$TMP_FILE"
  chmod 640 "$TMP_FILE"
else
  chown --reference="$ENV_FILE" "$TMP_FILE"
  chmod 600 "$TMP_FILE"
fi
mv -f "$TMP_FILE" "$ENV_FILE"
TMP_FILE=""
echo "Пароль сохранён. Письма покупателям выключены."
if command -v systemctl >/dev/null 2>&1 && [[ "$ENV_FILE" == "/opt/altamo/.env" ]]; then
  systemctl restart altamo-api
fi
