#!/usr/bin/env bash
# Owner-run switch for real Robokassa payments on the Russian VM.
# Run only a root-owned, SHA-256-checked copy from /root, never from /opt/altamo.
#   prepare  deliver live passwords from Lockbox to the isolated signer (payments stay off)
#   on       enable payments after every check passes; rolls back on failure
#   off      stop new payments; late ResultURL notifications are still accepted
# Never enables personal-data collection, order processing or customer letters.
set -euo pipefail

ENV_FILE="${ENV_FILE:-/opt/altamo/.env}"
LIVE_CONF="${LIVE_CONF:-/etc/altamo/lockbox-live.conf}"
SYNC="${SYNC:-/usr/local/libexec/altamo/sync-lockbox-robokassa.mjs}"
READY_URL="${READY_URL:-http://127.0.0.1:8080/api/storefront/readiness}"

die() { echo "СТОП: $*" >&2; exit 1; }

[[ $EUID -eq 0 || -n "${ALTAMO_TEST:-}" ]] || die "нужны права администратора."
[[ -f "$ENV_FILE" && ! -L "$ENV_FILE" ]] || die "не найден обычный файл настроек."

env_get() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n1 | sed 's/^"\(.*\)"$/\1/'; }

replace_env() { # replace_env SOURCE: atomically install SOURCE as the settings file
  [[ -n "${ALTAMO_TEST:-}" ]] || chown root:altamo "$1"
  chmod 0640 "$1"
  mv -f "$1" "$ENV_FILE"
}

env_set() { # env_set KEY VALUE (non-secret values only)
  local tmp
  tmp="$(mktemp "${ENV_FILE}.XXXXXX")"
  awk -v k="$1=" 'index($0, k) != 1' "$ENV_FILE" > "$tmp"
  printf '%s=%s\n' "$1" "$2" >> "$tmp"
  replace_env "$tmp"
}

ready() { # ready 'JavaScript condition on r'
  local body
  body="$(curl -fsS --retry 10 --retry-delay 1 --retry-connrefused --max-time 10 "$READY_URL")" || return 1
  printf '%s' "$body" | node -e '
    const r = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    process.exit(new Function("r", "return " + process.argv[1])(r) ? 0 : 1);
  ' "$1"
}

prepare() {
  local id
  [[ -f "$SYNC" ]] || die "не установлен защищённый синхронизатор Lockbox."
  id="$(env_get ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID)"
  [[ "$id" =~ ^[a-z0-9]{16,40}$ ]] || die "на сервере не задан идентификатор секрета Lockbox."
  install -d -m 0755 "$(dirname "$LIVE_CONF")"
  # Same Lockbox secret: the sync program writes live keys only to the signer's file.
  (umask 077; printf 'ALTAMO_LOCKBOX_ROBOKASSA_LIVE_SECRET_ID=%s\n' "$id" > "$LIVE_CONF")
  node "$SYNC"
  systemctl restart altamo-robokassa-signer
  sleep 2
  env_set ROBOKASSA_MERCHANT_LOGIN altamo
  env_set ROBOKASSA_HASH_ALGORITHM SHA256
  echo "Рабочие пароли переданы подписанту. Платежи не включены."
}

turn_on() {
  local key backup
  for key in ENABLE_PII_COLLECTION ALTAMO_PII_PROCESSING_APPROVED ALTAMO_ORDER_PROCESSING_APPROVED; do
    [[ "$(env_get "$key")" == "true" ]] || die "сначала отдельно разрешите обработку данных и заказов ($key)."
  done
  for key in ALTAMO_PRIVACY_POLICY_VERSION ALTAMO_OFFER_VERSION; do
    [[ -n "$(env_get "$key")" ]] || die "не указана версия утверждённого документа ($key)."
  done
  [[ "$(env_get ROBOKASSA_RECEIPT_SNO)" =~ ^(usn_income)?$ ]] || die "система налогообложения в настройках не УСН «доходы»."
  [[ "$(env_get ROBOKASSA_RECEIPT_TAX)" =~ ^(none)?$ ]] || die "в настройках чека указан НДС."
  ready 'r.robokassaSignerIsolated && r.robokassaFiscalSettingsReady' || die "подписант или настройки чека не готовы."
  ready 'r.backupVerifiedAt && r.offsiteBackupVerifiedAt' || die "нет проверенной внешней копии базы."
  [[ -n "${ALTAMO_TEST:-}" ]] || [[ "$(runuser -u postgres -- psql -d altamo -tAc "SELECT to_regclass('public.robokassa_payments') IS NOT NULL AND to_regclass('public.order_customer_details') IS NOT NULL")" == "t" ]] \
    || die "в базе нет таблиц платежей."
  read -r -p "Введите ВКЛЮЧИТЬ для приёма настоящих денег: " key
  [[ "$key" == "ВКЛЮЧИТЬ" ]] || die "отменено."
  backup="$(mktemp "${ENV_FILE}.before-live.XXXXXX")"
  cp -p "$ENV_FILE" "$backup"
  trap 'replace_env "'"$backup"'"; systemctl restart altamo-api; echo "Включение отменено, настройки восстановлены." >&2' EXIT
  env_set ROBOKASSA_TEST_MODE false
  env_set ROBOKASSA_LIVE_MODE_APPROVED true
  systemctl restart altamo-api
  ready 'r.robokassaConfigured && r.robokassaLivePaymentsEnabled && r.robokassaHashAlgorithm === "SHA256" && !r.robokassaTestMode' \
    || die "сервер не подтвердил рабочий режим."
  trap - EXIT
  rm -f "$backup"
  echo "Рабочие платежи включены."
}

turn_off() {
  # TEST_MODE stays unchanged so that already issued live payments can still be confirmed.
  env_set ROBOKASSA_LIVE_MODE_APPROVED false
  systemctl restart altamo-api
  ready '!r.robokassaLivePaymentsEnabled' || die "не удалось подтвердить отключение; остановите altamo-api."
  echo "Новые платежи выключены."
}

case "${1:-}" in
  prepare) prepare ;;
  on) turn_on ;;
  off) turn_off ;;
  *) die "укажите prepare, on или off." ;;
esac
