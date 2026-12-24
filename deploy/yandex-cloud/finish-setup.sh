#!/usr/bin/env bash
# One-time (safe to repeat) finishing setup of the ALTAMO Russian server:
#   1. daily encrypted database backup with an automatic test restore;
#   2. security headers on every storefront page, automatic OS security updates;
#   3. REG.RU mailbox connection and a synthetic letter to ourselves;
#   4. read-only security and readiness audit.
# It never enables payments, personal-data collection or customer letters.
# Run a root-owned, checksum-verified COPY of this file: /opt/altamo is writable
# by the auto-deploy user, so nothing from it is ever executed here.
set -uo pipefail
cd /tmp

APP_DIR="/opt/altamo"
ENV_FILE="${APP_DIR}/.env"
LIBEXEC="/usr/local/libexec/altamo"
BACKUPS="/var/backups/altamo"
NGINX_DIR="${ALTAMO_NGINX_DIR:-/etc/nginx}"
MAILBOX="info@altamo.store"
MAILHOST="mail.hosting.reg.ru"
SUMMARY=()

env_get() {
  grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -e "s/^[\"']//" -e "s/[\"']\$//"
}

ok() { echo "  OK        $1"; }
warn() { echo "  ВНИМАНИЕ  $1"; WARNINGS=$((WARNINGS + 1)); }
check() { local text="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$text"; else warn "$text"; fi; }

step() {
  local title="$1" fn="$2" rc
  echo ""
  echo "=== ${title} ==="
  ( set -e; "$fn" )
  rc=$?
  case $rc in
    0) SUMMARY+=("готово        ${title}") ;;
    10) SUMMARY+=("пропущено     ${title}") ;;
    *) SUMMARY+=("НЕ ВЫПОЛНЕНО  ${title}") ;;
  esac
}

backup_step() {
  if [[ -z "$(env_get BACKUP_ENCRYPTION_PASSPHRASE)" ]]; then
    printf '\nBACKUP_ENCRYPTION_PASSPHRASE=%s\n' "$(openssl rand -hex 24)" >> "$ENV_FILE"
  fi
  install -d -m 0755 -o root -g root "$LIBEXEC"
  cat > "${LIBEXEC}/backup.sh" <<'BACKUP'
#!/usr/bin/env bash
# Encrypted local dump + real restore into a temporary database. Installed by finish-setup.sh.
set -euo pipefail
umask 077
cd /tmp
env_get() {
  grep -E "^$1=" /opt/altamo/.env | tail -n1 | cut -d= -f2- | sed -e "s/^[\"']//" -e "s/[\"']\$//"
}
DB="$(env_get DATABASE_URL)"
BACKUP_PASS="$(env_get BACKUP_ENCRYPTION_PASSPHRASE)"
export BACKUP_PASS
[[ -n "$DB" && -n "$BACKUP_PASS" ]]
DIR=/var/backups/altamo/daily
install -d -m 0700 /var/backups/altamo "$DIR"
FILE="${DIR}/altamo-$(date -u +%Y%m%d-%H%M%S).sql.gz.enc"
TEST_DB="altamo_restore_check_$$_$(date +%s)"
cleanup() {
  rm -f "${FILE}.part"
  runuser -u postgres -- dropdb --if-exists "$TEST_DB" >/dev/null 2>&1 || true
}
trap cleanup EXIT

pg_dump --format=plain --no-owner --no-privileges "$DB" | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASS -out "${FILE}.part"

runuser -u postgres -- createdb "$TEST_DB"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASS -in "${FILE}.part" | gunzip \
  | runuser -u postgres -- psql -q -X -v ON_ERROR_STOP=1 -d "$TEST_DB" >/dev/null

TABLES="SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1"
LIVE_TABLES="$(psql "$DB" -X -tA -c "$TABLES")"
[[ -n "$LIVE_TABLES" && "$LIVE_TABLES" == "$(runuser -u postgres -- psql -X -tA -d "$TEST_DB" -c "$TABLES")" ]]
TOTAL=0
for t in $LIVE_TABLES; do
  live="$(psql "$DB" -X -tA -c "SELECT count(*) FROM public.\"$t\"")"
  copy="$(runuser -u postgres -- psql -X -tA -d "$TEST_DB" -c "SELECT count(*) FROM public.\"$t\"")"
  if [[ "$live" != 0 && "$copy" == 0 ]]; then echo "Restore check failed: table $t is empty"; exit 1; fi
  [[ "$live" == "$copy" ]] || echo "Note: $t changed during the check ($copy/$live)"
  TOTAL=$((TOTAL + copy))
done
mv "${FILE}.part" "$FILE"
ls -1t "$DIR"/altamo-*.sql.gz.enc | tail -n +15 | xargs -r rm -f

# Off-site copy only if object storage was already configured by the owner.
OFFSITE=false
BUCKET="$(env_get YC_BACKUP_BUCKET || true)"
if [[ -n "$BUCKET" ]] && command -v aws >/dev/null; then
  AWS_ACCESS_KEY_ID="$(env_get YC_BACKUP_ACCESS_KEY_ID)" \
  AWS_SECRET_ACCESS_KEY="$(env_get YC_BACKUP_SECRET_ACCESS_KEY)" \
  AWS_DEFAULT_REGION=ru-central1 \
    aws --endpoint-url https://storage.yandexcloud.net s3 cp "$FILE" "s3://${BUCKET}/postgres/" --only-show-errors
  OFFSITE=true
fi
install -d -m 0755 /var/lib/altamo-status
printf '{"verifiedAt":"%s","offsite":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$OFFSITE" > /var/lib/altamo-status/backup.json
chmod 0644 /var/lib/altamo-status/backup.json
echo "Backup restored and verified: $FILE (rows: $TOTAL, off-site: $OFFSITE)"
BACKUP
  chmod 0750 "${LIBEXEC}/backup.sh"
  cat > /etc/systemd/system/altamo-backup.service <<'UNIT'
[Unit]
Description=ALTAMO database backup with test restore
After=postgresql.service

[Service]
Type=oneshot
ExecStart=/usr/local/libexec/altamo/backup.sh
UNIT
  cat > /etc/systemd/system/altamo-backup.timer <<'UNIT'
[Unit]
Description=ALTAMO daily backup (03:00 Moscow)

[Timer]
OnCalendar=*-*-* 00:00:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now altamo-backup.timer
  if ! systemctl start altamo-backup.service; then
    journalctl -u altamo-backup.service -n 15 --no-pager
    return 1
  fi
  journalctl -u altamo-backup.service -n 5 --no-pager -o cat
  # The former cron job ran a script from the auto-deployed folder as root.
  if [[ -f /etc/cron.d/altamo-pg-backup ]]; then
    mv /etc/cron.d/altamo-pg-backup "${BACKUPS}/old-cron-altamo-pg-backup"
    echo "Старое расписание копий заменено новым."
  fi
}

find_site() {
  local file
  for file in "${NGINX_DIR}"/sites-enabled/* "${NGINX_DIR}"/conf.d/*.conf; do
    [[ -f "$file" ]] || continue
    if grep -Eq '^[[:space:]]*root[[:space:]]+/var/www/altamo\.store/?;' "$file"; then
      readlink -f "$file"
      return 0
    fi
  done
  return 1
}

headers_step() {
  local site copy snippet="${NGINX_DIR}/snippets/altamo-security.conf"
  site="$(find_site)" || { echo "Конфигурация витрины не найдена; ничего не изменено."; return 1; }
  mkdir -p "${NGINX_DIR}/snippets"
  cat > "$snippet" <<'CONF'
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "SAMEORIGIN" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
CONF
  if grep -qF "include ${snippet};" "$site"; then
    echo "Заголовки уже подключены."
    return 0
  fi
  copy="$(mktemp)"
  cp -p "$site" "$copy"
  # A location with its own add_header loses the server-wide headers, so repeat them there.
  sed -i -E "s|add_header[[:space:]]+Cache-Control[^;]*;|& include ${snippet};|g" "$site"
  if ! nginx -t; then
    cp -p "$copy" "$site"
    echo "Изменение отменено."
    return 1
  fi
  systemctl reload nginx
  sleep 1
  if ! curl -fsSkI --max-time 10 --resolve altamo.store:443:127.0.0.1 https://altamo.store/ | grep -qi '^x-content-type-options'; then
    cp -p "$copy" "$site"
    nginx -t && systemctl reload nginx
    echo "Заголовки не появились на главной странице; изменение отменено."
    return 1
  fi
  install -m 0600 "$copy" "${BACKUPS}/nginx-site-before-headers"
  echo "Защитные заголовки включены на главной странице."
}

updates_step() {
  if ! dpkg -s unattended-upgrades >/dev/null 2>&1; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq unattended-upgrades
  fi
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' \
    > /etc/apt/apt.conf.d/20auto-upgrades
  systemctl enable --now unattended-upgrades
  echo "Автоматические обновления безопасности включены."
}

mail_python() {
  SMTP_PW="$1" MODE="$2" MAILBOX="$MAILBOX" MAILHOST="$MAILHOST" python3 -I - <<'PY'
import email, imaplib, os, smtplib, ssl, sys, time, uuid
from email.message import EmailMessage
user, host, password = os.environ["MAILBOX"], os.environ["MAILHOST"], os.environ["SMTP_PW"]
context = ssl.create_default_context()
context.minimum_version = ssl.TLSVersion.TLSv1_2
try:
    with smtplib.SMTP_SSL(host, 465, context=context, timeout=30) as smtp:
        smtp.login(user, password)
        if os.environ["MODE"] == "login":
            print("Вход в почтовый ящик по защищённому соединению выполнен.")
            sys.exit(0)
        token = uuid.uuid4().hex
        message = EmailMessage()
        message["From"] = message["To"] = user
        message["Subject"] = "ALTAMO: проверка почты сервера " + token
        message["Date"] = email.utils.formatdate()
        message["Message-ID"] = email.utils.make_msgid(domain="altamo.store")
        message.set_content("Синтетическое тестовое письмо. Реального заказа нет.")
        smtp.send_message(message)
        print("Тестовое письмо на " + user + " принято почтовым сервером.")
except Exception as error:
    print("Почта не прошла проверку: " + type(error).__name__)
    sys.exit(1)
try:
    imap = imaplib.IMAP4_SSL(host, 993, ssl_context=context, timeout=30)
    imap.login(user, password)
    for _ in range(12):
        time.sleep(5)
        imap.select("INBOX", readonly=True)
        _, found = imap.search(None, "HEADER", "Subject", token)
        if found[0]:
            _, data = imap.fetch(found[0].split()[-1], "(BODY.PEEK[HEADER])")
            received = email.message_from_bytes(data[0][1])
            results = " ".join(received.get_all("Authentication-Results", [])).lower()
            print("Письмо доставлено во входящие.")
            print("Подпись DKIM в письме: " + ("есть" if received.get("DKIM-Signature") else "нет"))
            if not received.get("DKIM-Signature"):
                print("  (внутри REG.RU подпись может не добавляться; проверяется письмом на внешний ящик)")
            for name in ("dkim", "spf", "dmarc"):
                value = next((w for w in results.replace(";", " ").split() if w.startswith(name + "=")), name + "=не указано")
                print("  " + value)
            break
    else:
        print("Письмо не появилось во входящих за минуту: проверьте папку «Спам».")
    imap.logout()
except Exception as error:
    print("Письмо отправлено, но прочитать ящик не удалось: " + type(error).__name__)
PY
}

mail_step() {
  local pw tmp
  pw="$(env_get ALTAMO_SMTP_PASSWORD || true)"
  if [[ -n "$pw" ]] && ! mail_python "$pw" login; then
    echo "Сохранённый пароль не подошёл."
    pw=""
  fi
  if [[ -z "$pw" ]]; then
    echo "Вставьте пароль ящика ${MAILBOX} и нажмите Enter (символы не отображаются)."
    echo "Чтобы пропустить, просто нажмите Enter."
    IFS= read -r -s -p "Пароль: " pw < /dev/tty || pw=""
    echo ""
    [[ -n "$pw" ]] || return 10
    if [[ "$pw" == *"'"* ]]; then
      echo "Пароль содержит одинарную кавычку: смените его в REG.RU и запустите команду снова."
      return 1
    fi
    mail_python "$pw" login
  fi
  [[ ! -L "$ENV_FILE" ]]
  tmp="$(mktemp "${ENV_FILE}.XXXXXX")"
  grep -Ev '^(ALTAMO_SMTP_(HOST|PORT|USER|PASSWORD)|ALTAMO_ORDER_EMAILS_ENABLED)=' "$ENV_FILE" > "$tmp"
  {
    echo "ALTAMO_SMTP_HOST=${MAILHOST}"
    echo "ALTAMO_SMTP_PORT=465"
    echo "ALTAMO_SMTP_USER=${MAILBOX}"
    printf "ALTAMO_SMTP_PASSWORD='%s'\n" "$pw"
    echo "ALTAMO_ORDER_EMAILS_ENABLED=false"
  } >> "$tmp"
  chown root:altamo "$tmp"
  chmod 0640 "$tmp"
  mv -f "$tmp" "$ENV_FILE"
  systemctl restart altamo-api
  for _i in $(seq 1 15); do
    curl -fsS --max-time 3 http://127.0.0.1:8080/api/healthz >/dev/null 2>&1 && break
    sleep 1
  done
  curl -fsS --max-time 5 http://127.0.0.1:8080/api/healthz >/dev/null
  echo "Настройки почты сохранены на сервере. Письма покупателям выключены."
  mail_python "$pw" send
}

not() { ! "$@"; }
cannot_read() { not runuser -u "$1" -- test -r "$2"; }
flag_off() { [[ "$(env_get "$1")" != "true" ]]; }

audit_step() {
  WARNINGS=0
  local unit user rules sshd_config
  for unit in altamo-api nginx postgresql altamo-robokassa-signer altamo-metadata-guard fail2ban altamo-sync.timer altamo-backup.timer certbot.timer; do
    check "служба ${unit} работает" systemctl is-active --quiet "$unit"
    check "служба ${unit} запускается после перезагрузки" systemctl is-enabled --quiet "$unit"
  done
  check "последнее автообновление сайта прошло без ошибок" \
    test "$(systemctl show -p Result --value altamo-sync.service)" = success
  rules="$(ufw status verbose)"
  check "сетевой экран включён и закрывает входящие по умолчанию" \
    grep -Eqz 'Status: active.*deny \(incoming\)' <<<"$rules"
  check "вход по SSH не открыт всему интернету" \
    not grep -Eq '^(22(/tcp)?|OpenSSH)( \(v6\))?[[:space:]]+ALLOW( IN)?[[:space:]]+Anywhere' <<<"$rules"
  check "порты базы и API не открыты наружу" \
    not grep -Eq '^(5432|8080)(/tcp)?.*ALLOW' <<<"$rules"
  sshd_config="$(sshd -T)"
  check "вход по паролю на сервер запрещён" grep -qx 'passwordauthentication no' <<<"$sshd_config"
  check "прямой вход root по паролю запрещён" not grep -qx 'permitrootlogin yes' <<<"$sshd_config"
  check "настройки с секретами недоступны посторонним" test "$(( $(stat -c %a "$ENV_FILE") % 10 ))" = 0
  check "автообновление не читает секреты сайта" cannot_read altamo-deploy "$ENV_FILE"
  check "автообновление не читает ключи Робокассы" cannot_read altamo-deploy /etc/altamo/robokassa-live.env
  check "API не читает рабочие ключи Робокассы" cannot_read altamo /etc/altamo/robokassa-live.env
  for user in altamo-deploy altamo altamo-pay; do
    check "${user} не имеет доступа к служебному токену сервера" \
      iptables -C OUTPUT -m owner --uid-owner "$user" -d 169.254.169.254 -j REJECT
  done
  check "привилегированные скрипты изменяет только администратор" \
    test -z "$(find "$LIBEXEC" \( ! -user root -o -perm /022 \) -print)"
  check "нет задач root из папки автообновления" not grep -rqs "$APP_DIR" /etc/cron.d
  for user in ENABLE_PII_COLLECTION ALTAMO_PII_PROCESSING_APPROVED ALTAMO_ORDER_PROCESSING_APPROVED \
    ALTAMO_ORDER_EMAILS_ENABLED ROBOKASSA_LIVE_MODE_APPROVED; do
    check "${user} выключено" flag_off "$user"
  done
  check "на диске достаточно места" test "$(df --output=pcent / | tail -n1 | tr -dc 0-9)" -lt 85
  check "перезагрузка сервера не требуется" test ! -f /var/run/reboot-required
  echo "Замечаний: ${WARNINGS}"
  [[ $WARNINGS -eq 0 ]]
}

main() {
  [[ $EUID -eq 0 ]] || { echo "Запустите через sudo."; exit 1; }
  [[ -f "$ENV_FILE" && ! -L "$ENV_FILE" ]] || { echo "Это не сервер ALTAMO: нет ${ENV_FILE}."; exit 1; }
  install -d -m 0700 "$BACKUPS"
  local report="${BACKUPS}/finish-report-$(date -u +%Y%m%d-%H%M%S).txt"
  {
    step "Резервная копия и пробное восстановление" backup_step
    step "Защитные заголовки сайта" headers_step
    step "Автоматические обновления безопасности" updates_step
    step "Почта REG.RU" mail_step
    step "Проверка безопасности и готовности" audit_step
    echo ""
    echo "=============== ИТОГ ==============="
    printf '%s\n' "${SUMMARY[@]}"
    echo "Пришлите в чат снимок экрана с этим итогом."
  } 2>&1 | tee "$report"
}

# Tests source the functions without running them.
[[ "${BASH_SOURCE[0]}" != "$0" ]] || main "$@"
