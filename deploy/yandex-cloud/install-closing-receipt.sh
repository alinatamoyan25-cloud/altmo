#!/usr/bin/env bash
# Owner-run, once, as root: installs the signer that can sign the closing fiscal
# receipt and switches closing receipts on. Run only a root-owned, SHA-256-checked
# copy from /root. Does not touch passwords, Lockbox, payments, orders, mail or backups.
#   (no argument)  install          rollback  restore the previous signer
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/altamo}"
ENV_FILE="${ENV_FILE:-${APP_DIR}/.env}"
LIBEXEC="${LIBEXEC:-/usr/local/libexec/altamo}"
WORK="${WORK:-/root/altamo-closing-receipt}"
SIGNER_SOCKET="${SIGNER_SOCKET:-/run/altamo-pay/signer.sock}"
SIGNER_SHA256="c55f0345f4f3cc7c19f152d460e56eef6e9de6532df7032c185e49183bfb7eb7"
FLAG=ROBOKASSA_SECOND_RECEIPT_ENABLED

die() { echo "СТОП: $*" >&2; exit 1; }

set_flag() { # set_flag true|false (not a secret); keeps owner and mode
  local tmp
  tmp="$(mktemp "${ENV_FILE}.XXXXXX")"
  cp -p "$ENV_FILE" "$tmp"
  { awk -v k="${FLAG}=" 'index($0, k) != 1' "$ENV_FILE"; printf '%s=%s\n' "$FLAG" "$1"; } > "$tmp"
  mv -f "$tmp" "$ENV_FILE"
}

health() { # health 'JavaScript condition on r'
  local body
  body="$(curl -fsS --retry 10 --retry-delay 1 --retry-all-errors --max-time 5 --unix-socket "$SIGNER_SOCKET" http://localhost/health)" || return 1
  printf '%s' "$body" | node -e 'const r = JSON.parse(require("node:fs").readFileSync(0, "utf8")); process.exit(new Function("r", "return " + process.argv[1])(r) ? 0 : 1);' "$1"
}

restore_signer() {
  [[ -f "${WORK}/signer.before" ]] || return 1
  install -m 0750 -o root -g altamo-pay "${WORK}/signer.before" "${LIBEXEC}/robokassa-signer.mjs"
  systemctl restart altamo-robokassa-signer
}

main() {
  [[ $EUID -eq 0 ]] || die "запустите от root."
  [[ -f "$ENV_FILE" && ! -L "$ENV_FILE" ]] || die "это не сервер ALTAMO."
  local target="${LIBEXEC}/robokassa-signer.mjs" copy="${WORK}/robokassa-signer-v2.mjs"
  if [[ "${1:-}" == "rollback" ]]; then
    set_flag false
    restore_signer || die "сохранённого прежнего подписанта нет."
    systemctl restart altamo-api
    echo "Прежний подписант восстановлен, итоговые чеки выключены."
    return
  fi
  [[ -z "${1:-}" ]] || die "без параметра или rollback."
  [[ -f "$target" ]] || die "подписант ещё не установлен: сначала предзапуск launch.sh."
  install -d -m 0700 "$WORK"
  cp "${APP_DIR}/deploy/yandex-cloud/robokassa-signer-v2.mjs" "$copy"
  echo "${SIGNER_SHA256}  ${copy}" | sha256sum -c --quiet - >/dev/null 2>&1 \
    || die "файл подписанта отличается от проверенного; ничего не изменено."
  if ! cmp -s "$copy" "$target"; then
    cp -p "$target" "${WORK}/signer.before"
    install -m 0750 -o root -g altamo-pay "$copy" "$target"
  fi
  if ! { systemctl restart altamo-robokassa-signer && health 'r.ok && r.liveConfigured && r.receiptVersion === 2'; }; then
    restore_signer || true
    die "новый подписант не прошёл проверку; прежний восстановлен."
  fi
  set_flag true
  systemctl restart altamo-api
  curl -fsS --retry 10 --retry-delay 1 --retry-all-errors --max-time 10 \
    http://127.0.0.1:8080/api/storefront/readiness; echo ""
  echo "ГОТОВО: подписант обновлён, итоговые чеки включены. Оплата и заказы не менялись."
}

# Tests source the functions without running them.
[[ "${BASH_SOURCE[0]}" != "$0" ]] || main "$@"
