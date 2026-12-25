#!/usr/bin/env bash
# Owner-run final launch, one short command. Run only a root copy from /root.
#   (no argument)  closing receipts, order letters, then orders and live payments
#   mail           only check the mailbox sign-in; enables nothing
#   close          stop new orders and payments
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/altamo}"
DIR="${DIR:-/root/altamo-go}"
MAIL_ENV="${MAIL_ENV:-/etc/altamo-mail.env}"
LIBEXEC="${LIBEXEC:-/usr/local/libexec/altamo}"
VERSION=2026-12-25
PINS="8982b0b9b38578565fd645ef25d0b0f30bd4670d4715e8fd65f053ec2c30966a launch.sh
0e3e5329aa0b0de68d07ed885857c9ce89c03a073a8e11e5f1c8adc1c6ad8fca install-closing-receipt.sh"

stop() { echo "СТОП: $*" >&2; exit 1; }

mail_login() { # signs in to the mailbox once; sends nothing, prints no password
  python3 -I - "$MAIL_ENV" "${STATUS_DIR:-/var/lib/altamo-status}/smtp.json" <<'PY'
import base64, datetime, json, os, smtplib, ssl, sys
HOST, PORT, USER = "mail.hosting.reg.ru", 465, "info@altamo.store"
env = {}
for line in open(sys.argv[1], encoding="utf-8"):
    key, found, value = line.rstrip("\r\n").partition("=")
    if found:
        value = value.strip()
        if len(value) > 1 and value[0] == value[-1] == '"':
            value = json.loads(value)
        elif len(value) > 1 and value[0] == value[-1] == "'":
            value = value[1:-1]
        env[key] = value
def fail(text):
    print("ПОЧТА: " + text)
    sys.exit(1)
for key, expected in (("ALTAMO_SMTP_HOST", HOST), ("ALTAMO_SMTP_PORT", str(PORT)), ("ALTAMO_SMTP_USER", USER)):
    if env.get(key) != expected:
        fail("неверная настройка " + key + ", нужно " + expected)
password = env.get("ALTAMO_SMTP_PASSWORD", "")
if not password:
    fail("на сервере нет пароля; проверьте ALTAMO_SMTP_PASSWORD в Lockbox.")
context = ssl.create_default_context()
context.minimum_version = ssl.TLSVersion.TLSv1_2
stage, code = "connect", None
try:
    with smtplib.SMTP_SSL(HOST, PORT, context=context, timeout=30) as smtp:
        stage = "ehlo"
        smtp.ehlo()
        stage = "login"
        # One attempt only: REG.RU drops the line after a rejected password,
        # which smtplib.login() would report as SMTPServerDisconnected.
        code = smtp.docmd("AUTH", "PLAIN " + base64.b64encode(("\0" + USER + "\0" + password).encode()).decode())[0]
except Exception as error:
    # A failure while closing an answered session must not hide the answer.
    if code is None:
        fail("нет связи с REG.RU на этапе " + stage + ": " + type(error).__name__)
if code == 535:
    if password != password.strip():
        print("В пароле есть пробел или перенос строки в начале или конце.")
    fail("REG.RU отклонил пароль (535). Исправьте ALTAMO_SMTP_PASSWORD в Lockbox.")
if code != 235:
    fail("вход не выполнен, код " + str(int(code)))
os.makedirs(os.path.dirname(sys.argv[2]), mode=0o755, exist_ok=True)
with open(sys.argv[2], "w") as status:
    json.dump({"authenticatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}, status)
os.chmod(sys.argv[2], 0o644)
print("ПОЧТА: вход выполнен, письма не отправлялись.")
PY
}

go() {
  [[ $EUID -eq 0 || -n "${ALTAMO_TEST:-}" ]] || stop "сначала sudo -i"
  local sum name word
  if [[ "${1:-}" == "mail" ]]; then
    mail_login || stop "почта не прошла проверку; ничего не включалось."
    return
  fi
  install -d -m 0700 "$DIR"
  while read -r sum name; do
    cp "${APP_DIR}/deploy/yandex-cloud/${name}" "${DIR}/${name}"
    echo "${sum}  ${DIR}/${name}" | sha256sum -c --quiet - >/dev/null 2>&1 || stop "файл ${name} изменён; ничего не запущено."
  done <<< "$PINS"
  # shellcheck disable=SC1091
  source "${DIR}/launch.sh"
  if [[ "${1:-}" == "close" ]]; then
    bash "${DIR}/launch.sh" close
    return
  fi
  [[ -z "${1:-}" ]] || stop "без параметра, mail или close."
  [[ -x "${LIBEXEC}/sync-catalog-unprivileged.sh" ]] || stop "нет защищённой сборки витрины; пришлите это сообщение в чат."

  echo "Открываются настоящие заказы и платежи. Подтвердите, что:"
  echo " 1) уведомление в Роскомнадзор подано;"
  echo " 2) оферта, политика и согласие от 25.12.2026 утверждены;"
  echo " 3) в Robokassa рабочие пароли заданы, автоматический второй чек выключен."
  read -r -p "Если всё так, введите OPEN: " word
  [[ "$word" == "OPEN" ]] || stop "отменено, ничего не менялось."

  if ! signer_health 'r.liveConfigured'; then
    echo "=== Предзапуск ==="
    bash "${DIR}/launch.sh"
    signer_health 'r.liveConfigured' || stop "нет рабочих паролей Robokassa в Lockbox."
  fi
  echo "=== Почта ==="
  mail_login || stop "вход в почту не удался; заказы не открыты."
  echo "=== Второй чек ==="
  bash "${DIR}/install-closing-receipt.sh"
  echo "=== Письма о заказах ==="
  if [[ "$(env_get ALTAMO_ORDER_EMAILS_ENABLED)" != "true" ]]; then
    # Only letters created from now on are ever sent.
    file_set "$ENV_FILE" ALTAMO_ORDER_EMAILS_SINCE "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    file_set "$ENV_FILE" ALTAMO_ORDER_EMAILS_ENABLED true
  fi
  echo "=== Заказы и платежи ==="
  # The checksum-verified launch script asks these four questions itself.
  printf '%s\n' "$VERSION" "$VERSION" "ОТКРЫТЬ" "ВКЛЮЧИТЬ" | bash "${DIR}/launch.sh" open
  local body
  body="$(curl -fsS --retry 10 --retry-delay 1 --retry-all-errors --max-time 10 "$READY_URL")"
  printf '%s' "$body" | node -e '
    const r = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    const failed = ["orderProcessingEnabled", "robokassaLivePaymentsEnabled", "closingReceiptEnabled",
      "closingReceiptSignerReady", "orderEmailsEnabled"].filter((key) => r[key] !== true);
    console.log(failed.length ? "НЕ ВСЁ ВКЛЮЧЕНО: " + failed.join(", ") : "ГОТОВО: магазин открыт, письма о заказах включены.");
    process.exit(failed.length ? 1 : 0);'
}

go "$@"
