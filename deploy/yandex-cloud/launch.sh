#!/usr/bin/env bash
# One owner-run scenario for the ALTAMO Russian server. Run only a root-owned,
# SHA-256-checked copy from /root. Nothing from /opt/altamo (writable by the
# auto-deploy user) is executed unless its checksum is pinned below.
#   (no argument)  finishing setup, backup + test restore, tables, signer, live
#                  passwords from Lockbox. Payments, orders and letters stay off.
#   open           accept real orders and payments (asks for explicit words)
#   close          stop new orders and payments
#   rollback       undo the preparation (only while the shop is closed)
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/altamo}"
ENV_FILE="${ENV_FILE:-${APP_DIR}/.env}"
BUILD_ENV="${BUILD_ENV:-/etc/altamo-deploy/build.env}"
LIVE_CONF="${LIVE_CONF:-/etc/altamo/lockbox-live.conf}"
LIVE_ENV="${LIVE_ENV:-/etc/altamo/robokassa-live.env}"
LIBEXEC="${LIBEXEC:-/usr/local/libexec/altamo}"
WORK="${WORK:-/root/altamo-launch}"
STATUS_DIR="${STATUS_DIR:-/var/lib/altamo-status}"
WEB_INDEX="${WEB_INDEX:-/var/www/altamo.store/index.html}"
SIGNER_SOCKET="${SIGNER_SOCKET:-/run/altamo-pay/signer.sock}"
READY_URL="http://127.0.0.1:8080/api/storefront/readiness"

PINS="9690ad26075ede0a6b2bacf847b50979dcdfd4f1a0662656751fef9fa3c0f239 finish-setup.sh
a89933e9b98e7e6a0f0718b5217d5310521f8d643c56ff5c317aeefee72f9af5 sync-lockbox-robokassa.mjs
c79d05ca38e6a8004f5f05d04d68c64ab7bd1c8ea7c5d0af56d934b96621ca2a robokassa-signer.mjs
aac8d3474c6f025a537a6afffae1ab6c5410dbf334045a9aa77772b4edec5e99 go-live-robokassa.sh
8bef12561c7332bfe8fa41aef864869aa57245b0cc4555f98591e21bfcb1cbf0 payment-schema.sql"

die() { echo "СТОП: $*" >&2; exit 1; }

env_get() { sed -n "s/^$1=//p" "$ENV_FILE" 2>/dev/null | tail -n1 | sed 's/^"\(.*\)"$/\1/'; }

file_set() { # file_set FILE KEY VALUE (non-secret values); keeps owner and mode
  local tmp
  tmp="$(mktemp "$1.XXXXXX")"
  cp -p "$1" "$tmp"
  { awk -v k="$2=" 'index($0, k) != 1' "$1"; printf '%s=%s\n' "$2" "$3"; } > "$tmp"
  mv -f "$tmp" "$1"
}

stage() { # copy the pinned files into a root-only folder and verify them
  local sum name
  install -d -m 0700 "$WORK"
  while read -r sum name; do
    [[ -n "$name" ]] || continue
    cp "${APP_DIR}/deploy/yandex-cloud/${name}" "${WORK}/${name}"
    echo "${sum}  ${WORK}/${name}" | sha256sum -c --quiet - >/dev/null 2>&1 \
      || die "файл ${name} отличается от проверенного; ничего не запущено."
  done <<< "$PINS"
}

signer_health() { # signer_health 'JavaScript condition on r'
  local body
  body="$(curl -fsS --retry 10 --retry-delay 1 --retry-all-errors --max-time 5 --unix-socket "$SIGNER_SOCKET" http://localhost/health)" || return 1
  printf '%s' "$body" | node -e 'const r = JSON.parse(require("node:fs").readFileSync(0, "utf8")); process.exit(new Function("r", "return " + process.argv[1])(r) ? 0 : 1);' "$1"
}

status_has() { grep -Eq "\"$2\":\"[0-9]{4}-" "${STATUS_DIR}/$1" 2>/dev/null; }

apply_schema() {
  (
    eval "$(DB_URL="$(env_get DATABASE_URL)" python3 -I - <<'PY'
import os, shlex
from urllib.parse import urlsplit, unquote
url = urlsplit(os.environ["DB_URL"])
for key, value in (("PGHOST", url.hostname or "127.0.0.1"), ("PGPORT", url.port or 5432),
                   ("PGUSER", unquote(url.username or "")), ("PGPASSWORD", unquote(url.password or "")),
                   ("PGDATABASE", url.path.lstrip("/"))):
    print("export %s=%s" % (key, shlex.quote(str(value))))
PY
)"
    psql -X -q -1 -v ON_ERROR_STOP=1 -f "${WORK}/payment-schema.sql"
  )
}

install_signer() {
  local target="${LIBEXEC}/robokassa-signer.mjs"
  cmp -s "${WORK}/robokassa-signer.mjs" "$target" && return 0
  [[ -f "${WORK}/signer.prev" || ! -f "$target" ]] || cp -p "$target" "${WORK}/signer.prev"
  install -m 0750 -o root -g altamo-pay "${WORK}/robokassa-signer.mjs" "$target"
  if ! { systemctl restart altamo-robokassa-signer && signer_health 'r.ok'; }; then
    [[ -f "${WORK}/signer.prev" ]] && cp -p "${WORK}/signer.prev" "$target"
    systemctl restart altamo-robokassa-signer || true
    die "новый подписант не запустился; прежний восстановлен."
  fi
}

prepare() {
  stage
  bash "${WORK}/finish-setup.sh"
  status_has backup.json verifiedAt || die "нет проверенной резервной копии; дальше ничего не менялось."
  echo "=== Таблицы заказов и платежей ==="
  apply_schema || die "таблицы не готовы; изменения схемы отменены целиком."
  echo "=== Подписант и рабочие пароли ==="
  install_signer
  [[ -f "${WORK}/live.prev" || ! -f "$LIVE_ENV" ]] || cp -p "$LIVE_ENV" "${WORK}/live.prev"
  bash "${WORK}/go-live-robokassa.sh" prepare
  systemctl restart altamo-api
  signer_health 'r.liveConfigured' || die "подписант не получил рабочие пароли №1/№2 из Lockbox."
  echo ""
  echo "=============== ПРЕДЗАПУСК ==============="
  curl -fsS --retry 10 --retry-delay 1 --retry-all-errors --max-time 10 "$READY_URL"; echo ""
  status_has backup.json offsiteVerifiedAt || echo "НЕ ГОТОВО: нет проверенной внешней копии базы."
  status_has smtp.json authenticatedAt || status_has mail.json verifiedAt || echo "Проверьте строку о почте выше: вход в ящик не отмечен."
  echo "Заказы, платежи и письма покупателям НЕ включались."
}

rebuild_storefront() {
  local before i=0
  before="$(stat -c '%i:%Y' "$WEB_INDEX" 2>/dev/null || true)"
  systemctl stop altamo-sync.timer
  while systemctl is-active --quiet altamo-sync.service; do
    (( ++i < 120 )) || { systemctl start altamo-sync.timer; return 1; }
    sleep 5
  done
  (cd /tmp && runuser -u altamo-deploy -- env HOME=/var/lib/altamo-deploy PATH="$PATH" \
    npm_config_strict_dep_builds=false pnpm_config_strict_dep_builds=false \
    "${LIBEXEC}/sync-catalog-unprivileged.sh") || { systemctl start altamo-sync.timer; return 1; }
  systemctl start altamo-sync.timer
  [[ "$(stat -c '%i:%Y' "$WEB_INDEX")" != "$before" ]]
}

storefront_flags() { # storefront_flags true|false
  file_set "$BUILD_ENV" VITE_ORDER_PROCESSING_ENABLED "$1"
}

abort_open() {
  echo "Открытие отменено, возвращаю закрытое состояние." >&2
  file_set "$ENV_FILE" ALTAMO_ORDER_PROCESSING_APPROVED false
  bash "${WORK}/go-live-robokassa.sh" off || true
  cp -p "${WORK}/build.env.closed" "$BUILD_ENV"
  if [[ "${HAD_ORDERS}" == "0" ]]; then cp -p "${WORK}/env.closed" "$ENV_FILE"; fi
  systemctl restart altamo-api || true
  rebuild_storefront || echo "ВНИМАНИЕ: витрина не пересобрана, повторите: bash /root/launch.sh close" >&2
}

open_shop() {
  local privacy offer word
  stage
  status_has backup.json offsiteVerifiedAt || die "нет проверенной внешней копии базы."
  signer_health 'r.liveConfigured' || die "сначала выполните предзапуск без параметров."
  echo "Открытие означает: вы утвердили оферту, политику и согласие, подали уведомление"
  echo "в Роскомнадзор и знаете, как выдаётся второй чек при передаче товара."
  read -r -p "Версия политики (дата редакции, ГГГГ-ММ-ДД): " privacy
  read -r -p "Версия оферты (ГГГГ-ММ-ДД): " offer
  [[ "$privacy" =~ ^20[0-9]{2}-[0-9]{2}-[0-9]{2}$ && "$offer" =~ ^20[0-9]{2}-[0-9]{2}-[0-9]{2}$ ]] || die "нужны даты в формате ГГГГ-ММ-ДД."
  read -r -p "Введите ОТКРЫТЬ: " word
  [[ "$word" == "ОТКРЫТЬ" ]] || die "отменено."
  HAD_ORDERS="$(runuser -u postgres -- psql -d altamo -tAc 'SELECT count(*) FROM order_customer_details')"
  cp -p "$ENV_FILE" "${WORK}/env.closed"
  cp -p "$BUILD_ENV" "${WORK}/build.env.closed"
  trap abort_open EXIT
  file_set "$ENV_FILE" ALTAMO_PRIVACY_POLICY_VERSION "$privacy"
  file_set "$ENV_FILE" ALTAMO_OFFER_VERSION "$offer"
  file_set "$ENV_FILE" ENABLE_PII_COLLECTION true
  file_set "$ENV_FILE" ALTAMO_PII_PROCESSING_APPROVED true
  file_set "$ENV_FILE" ALTAMO_ORDER_PROCESSING_APPROVED true
  systemctl restart altamo-api
  # Payments first: the checkout form appears only when they are confirmed.
  bash "${WORK}/go-live-robokassa.sh" on
  file_set "$BUILD_ENV" VITE_PRIVACY_POLICY_VERSION "$privacy"
  file_set "$BUILD_ENV" VITE_OFFER_VERSION "$offer"
  file_set "$BUILD_ENV" VITE_PII_COLLECTION_ENABLED true
  file_set "$BUILD_ENV" VITE_RUSSIAN_API_READY true
  file_set "$BUILD_ENV" ALTAMO_LEGAL_DOCUMENTS_APPROVED true
  storefront_flags true
  rebuild_storefront || die "витрина не пересобралась."
  trap - EXIT
  echo "Магазин открыт: заказы и рабочие платежи включены. Письма покупателям выключены."
}

close_shop() {
  stage
  file_set "$ENV_FILE" ALTAMO_ORDER_PROCESSING_APPROVED false
  bash "${WORK}/go-live-robokassa.sh" off
  # Personal-data handling stays on so that late payment notifications are recorded.
  storefront_flags false
  rebuild_storefront || die "сервер уже не принимает заказы, но витрина не пересобрана; повторите close."
  echo "Новые заказы и платежи выключены."
}

rollback() {
  [[ "$(env_get ALTAMO_ORDER_PROCESSING_APPROVED)" != "true" && "$(env_get ROBOKASSA_LIVE_MODE_APPROVED)" != "true" ]] \
    || die "сначала закройте магазин: bash /root/launch.sh close"
  [[ -f "${WORK}/finish-setup.sh" ]] || die "предзапуск ещё не выполнялся."
  rm -f "$LIVE_CONF"
  if [[ -f "${WORK}/live.prev" ]]; then cp -p "${WORK}/live.prev" "$LIVE_ENV"; elif [[ -f "$LIVE_ENV" ]]; then : > "$LIVE_ENV"; fi
  [[ -f "${WORK}/signer.prev" ]] && cp -p "${WORK}/signer.prev" "${LIBEXEC}/robokassa-signer.mjs"
  systemctl restart altamo-robokassa-signer
  bash "${WORK}/finish-setup.sh" --rollback
  echo "Предзапуск отменён. Добавленные пустые таблицы и резервные копии сохранены."
}

main() {
  [[ $EUID -eq 0 ]] || die "запустите через sudo."
  [[ -f "$ENV_FILE" && ! -L "$ENV_FILE" ]] || die "это не сервер ALTAMO."
  case "${1:-prepare}" in
    prepare) prepare ;;
    open) open_shop ;;
    close) close_shop ;;
    rollback) rollback ;;
    *) die "без параметра, open, close или rollback." ;;
  esac
}

# Tests source the functions without running them.
[[ "${BASH_SOURCE[0]}" != "$0" ]] || main "$@"
