#!/usr/bin/env bash
# One-time (safe to repeat) finishing setup of the ALTAMO Russian server:
#   1. close write access that let the auto-deploy user swap the settings file;
#   2. daily encrypted database backup with an automatic test restore;
#   3. security headers on every storefront page, automatic OS security updates;
#   4. mail and off-site backup settings delivered through Yandex Lockbox;
#   5. read-only security and readiness audit.
# "--rollback" undoes what this script changed.
# It never enables payments, personal-data collection or customer letters.
# Run a root-owned, checksum-verified COPY of this file: /opt/altamo is writable
# by the auto-deploy user, so nothing from it is executed here without a checksum.
set -uo pipefail
cd /tmp

APP_DIR="/opt/altamo"
ENV_FILE="${APP_DIR}/.env"
LIBEXEC="/usr/local/libexec/altamo"
BACKUPS="/var/backups/altamo"
NGINX_DIR="${ALTAMO_NGINX_DIR:-/etc/nginx}"
MAILBOX="info@altamo.store"
MAILHOST="mail.hosting.reg.ru"
STATE="${BACKUPS}/finish-state"
SYNC_SCRIPT_SHA256="6b12dc28f327117f48e936260aa5d404f2292d01c4b37f3b80aefa2fa577e3fc"
SUMMARY=()

# Reads one value from the settings file without executing it.
env_get() {
  python3 -I - "$ENV_FILE" "$1" <<'PY'
import json, sys
value = ""
for line in open(sys.argv[1], encoding="utf-8"):
    if line.startswith(sys.argv[2] + "="):
        value = line.split("=", 1)[1].strip()
if len(value) > 1 and value[0] == value[-1] == '"':
    try:
        value = json.loads(value)
    except ValueError:
        value = value[1:-1]
elif len(value) > 1 and value[0] == value[-1] == "'":
    value = value[1:-1]
print(value)
PY
}

# Sets one non-secret or already-local value, keeping the root:altamo 0640 layout.
env_set() {
  local tmp
  [[ ! -L "$ENV_FILE" ]]
  tmp="$(mktemp "${ENV_FILE}.XXXXXX")"
  grep -v "^$1=" "$ENV_FILE" > "$tmp" || true
  printf '%s=%s\n' "$1" "$2" >> "$tmp"
  chown root:altamo "$tmp"
  chmod 0640 "$tmp"
  mv -f "$tmp" "$ENV_FILE"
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

repo_usable() {
  runuser -u altamo-deploy -- sh -c 'cd "$1" && t=$(mktemp .probe.XXXXXX) && rm "$t" \
    && mv package.json .probe.package && mv .probe.package package.json \
    && git status --porcelain >/dev/null' sh "$APP_DIR" \
    && runuser -u altamo -- test -r "${APP_DIR}/artifacts/api-server/dist/index.mjs"
}

# The auto-deploy user owned /opt/altamo and could therefore replace the root-owned
# settings file with a link, which root helpers would then follow. A root-owned
# sticky directory keeps deployment working but forbids touching root's files.
protect_step() {
  id -u altamo-deploy >/dev/null 2>&1 || { echo "Нет пользователя автообновления: изоляция не установлена."; return 1; }
  [[ "$(stat -c %U "$ENV_FILE")" == root ]] || { echo "Файл настроек принадлежит не администратору. Остановлено, ничего не изменено."; return 1; }
  command -v setfacl >/dev/null || DEBIAN_FRONTEND=noninteractive apt-get install -y -qq acl
  [[ -f "${STATE}/app-dir" ]] || stat -c '%U:%G %a' "$APP_DIR" > "${STATE}/app-dir"
  git config --system --get-all safe.directory | grep -qxF "$APP_DIR" || git config --system --add safe.directory "$APP_DIR"
  rm -f "${APP_DIR}"/..env.lockbox.tmp.*
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env*' ! -name .ssh -exec chown -R altamo-deploy:altamo {} +
  chown root:altamo-deploy "$APP_DIR"
  chmod 1770 "$APP_DIR"
  setfacl -m u:altamo:r-x "$APP_DIR"
  if ! repo_usable; then
    restore_app_dir
    echo "Автообновление не смогло бы работать; изменение отменено."
    return 1
  fi
  echo "Файл настроек защищён от подмены, автообновление проверено."
}

restore_app_dir() {
  local owner mode
  [[ -f "${STATE}/app-dir" ]] || return 0
  read -r owner mode < "${STATE}/app-dir"
  setfacl -b "$APP_DIR"
  chown "$owner" "$APP_DIR"
  chmod -t "$APP_DIR"
  chmod "$mode" "$APP_DIR"
}

backup_step() {
  if [[ -z "$(env_get BACKUP_ENCRYPTION_PASSPHRASE)" ]]; then
    printf '\nBACKUP_ENCRYPTION_PASSPHRASE=%s\n' "$(openssl rand -hex 24)" >> "$ENV_FILE"
  fi
  install -d -m 0755 -o root -g root "$LIBEXEC"
  cat > "${LIBEXEC}/backup.sh" <<'BACKUP'
#!/usr/bin/env bash
# Encrypted dump + real restore into a temporary database. Installed by finish-setup.sh.
set -euo pipefail
umask 077
cd /tmp
ENV_FILE=/opt/altamo/.env
__ENV_GET__
# The dump comes from a database the web API controls, so it is restored by the
# same unprivileged database role, never by the postgres superuser.
DB_URL="$(env_get DATABASE_URL)"
eval "$(DB_URL="$DB_URL" python3 -I - <<'PY'
import os, shlex
from urllib.parse import urlsplit, unquote
url = urlsplit(os.environ["DB_URL"])
for key, value in (("PGHOST", url.hostname or "127.0.0.1"), ("PGPORT", url.port or 5432),
                   ("PGUSER", unquote(url.username or "")), ("PGPASSWORD", unquote(url.password or "")),
                   ("PGDATABASE", url.path.lstrip("/"))):
    print("export %s=%s" % (key, shlex.quote(str(value))))
PY
)"
export BACKUP_PASS="$(env_get BACKUP_ENCRYPTION_PASSPHRASE)"
[[ -n "$PGUSER" && -n "$PGDATABASE" && -n "$BACKUP_PASS" ]]
DIR=/var/backups/altamo/daily
STATUS=/var/lib/altamo-status
install -d -m 0700 /var/backups/altamo "$DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
FILE="${DIR}/altamo-${STAMP}.sql.gz.enc"
TEST_DB="altamo_restore_check_$$_$(date +%s)"
WORK="$(mktemp -d)"
cleanup() {
  rm -rf "${FILE}.part" "$WORK"
  runuser -u postgres -- dropdb --if-exists "$TEST_DB" >/dev/null 2>&1 || true
}
trap cleanup EXIT

crypt() { openssl enc -aes-256-cbc -pbkdf2 -iter 200000 "$@"; }
pg_dump --format=plain --no-owner --no-privileges | gzip -9 | crypt -salt -pass env:BACKUP_PASS -out "${FILE}.part"

runuser -u postgres -- createdb -T template0 -O "$PGUSER" "$TEST_DB"
crypt -d -pass env:BACKUP_PASS -in "${FILE}.part" | gunzip \
  | runuser -u nobody -- psql -q -X -v ON_ERROR_STOP=1 -d "$TEST_DB" >/dev/null

TABLES="SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1"
LIVE_TABLES="$(psql -X -tA -c "$TABLES")"
[[ -n "$LIVE_TABLES" && "$LIVE_TABLES" == "$(psql -X -tA -d "$TEST_DB" -c "$TABLES")" ]]
TOTAL=0
for t in $LIVE_TABLES; do
  live="$(psql -X -tA -c "SELECT count(*) FROM public.\"$t\"")"
  copy="$(psql -X -tA -d "$TEST_DB" -c "SELECT count(*) FROM public.\"$t\"")"
  if [[ "$live" != 0 && "$copy" == 0 ]]; then echo "Restore check failed: table $t is empty"; exit 1; fi
  [[ "$live" == "$copy" ]] || echo "Note: $t changed during the check ($copy/$live)"
  TOTAL=$((TOTAL + copy))
done
mv "${FILE}.part" "$FILE"
ls -1t "$DIR"/altamo-*.sql.gz.enc | tail -n +15 | xargs -r rm -f

install -d -m 0755 "$STATUS"
status() {
  printf '{"verifiedAt":"%s","offsiteVerifiedAt":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" > "${STATUS}/backup.json"
  chmod 0644 "${STATUS}/backup.json"
}
status null
echo "Backup restored and verified: $FILE (rows: $TOTAL)"

# Off-site copy: only when both the bucket and its recovery key came from Lockbox,
# so the copy stays readable even if this server is lost. No static cloud keys:
# the server's own short-lived token is used.
BUCKET="$(env_get ALTAMO_BACKUP_BUCKET)"
export OFF_PASS="$(env_get ALTAMO_OFFSITE_BACKUP_PASSPHRASE)"
[[ -n "$BUCKET" && -n "$OFF_PASS" ]] || { echo "Off-site copy is not configured."; exit 0; }
[[ "$BUCKET" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || { echo "Invalid bucket name."; exit 1; }
[[ ${#OFF_PASS} -ge 20 ]] || { echo "Off-site passphrase is shorter than 20 characters."; exit 1; }
crypt -d -pass env:BACKUP_PASS -in "$FILE" | crypt -salt -pass env:OFF_PASS -out "${WORK}/offsite"
TOKEN="$(curl -fsS --max-time 10 -H 'Metadata-Flavor: Google' \
  http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token \
  | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')"
URL="https://storage.yandexcloud.net/${BUCKET}/postgres/altamo-${STAMP}.sql.gz.enc"
printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" > "${WORK}/auth"
curl -fsS --max-time 300 -K "${WORK}/auth" --upload-file "${WORK}/offsite" "$URL"
curl -fsS --max-time 300 -K "${WORK}/auth" -o "${WORK}/downloaded" "$URL"
cmp "${WORK}/offsite" "${WORK}/downloaded"
status "\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\""
echo "Off-site copy uploaded and read back."
BACKUP
  # Same value parser as this script, so passwords are read identically.
  python3 -I - "${LIBEXEC}/backup.sh" "$(declare -f env_get)" <<'PY'
import sys
path, function = sys.argv[1], sys.argv[2]
text = open(path).read().replace("__ENV_GET__\n", function + "\n", 1)
open(path, "w").write(text)
PY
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
  if [[ -f /etc/apt/apt.conf.d/20auto-upgrades && ! -f "${STATE}/auto-upgrades" ]]; then
    cp -p /etc/apt/apt.conf.d/20auto-upgrades "${STATE}/auto-upgrades"
  fi
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' \
    > /etc/apt/apt.conf.d/20auto-upgrades
  systemctl enable --now unattended-upgrades
  echo "Автоматические обновления безопасности включены."
}

lockbox_step() {
  local secret src copy
  id -u altamo >/dev/null
  secret="$(env_get ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID)"
  if [[ -z "$secret" ]]; then
    echo "Вставьте идентификатор секрета Lockbox с тестовыми паролями Робокассы (это не пароль)."
    echo "Чтобы пропустить, просто нажмите Enter."
    IFS= read -r -p "Идентификатор: " secret < /dev/tty || secret=""
    [[ -n "$secret" ]] || return 10
    [[ "$secret" =~ ^[a-z0-9]{16,40}$ ]] || { echo "Это не похоже на идентификатор секрета."; return 1; }
  fi
  # Install the newer sync program only if it is byte-for-byte the reviewed one.
  src="${APP_DIR}/deploy/yandex-cloud/sync-lockbox-robokassa.mjs"
  copy="$(mktemp /root/.sync.XXXXXX.mjs)"
  cp "$src" "$copy"
  if [[ "$(sha256sum "$copy" | cut -d' ' -f1)" != "$SYNC_SCRIPT_SHA256" ]]; then
    rm -f "$copy"
    echo "Файл синхронизации отличается от проверенного; не установлен. Возьмите новую команду в чате."
    return 1
  fi
  install -d -m 0755 -o root -g root "$LIBEXEC"
  if [[ -f "${LIBEXEC}/sync-lockbox-robokassa.mjs" && ! -f "${STATE}/sync-lockbox.mjs" ]]; then
    cp -p "${LIBEXEC}/sync-lockbox-robokassa.mjs" "${STATE}/sync-lockbox.mjs"
  fi
  install -m 0750 -o root -g root "$copy" "${LIBEXEC}/sync-lockbox-robokassa.mjs"
  rm -f "$copy"
  env_set ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID "$secret"
  env_set ALTAMO_SMTP_HOST "$MAILHOST"
  env_set ALTAMO_SMTP_PORT 465
  env_set ALTAMO_SMTP_USER "$MAILBOX"
  env_set ALTAMO_ORDER_EMAILS_ENABLED false
  write_after_sync
  for unit in service timer; do
    [[ -f "/etc/systemd/system/altamo-lockbox-sync.${unit}" ]] || touch "${STATE}/created-lockbox-${unit}"
  done
  cat > /etc/systemd/system/altamo-lockbox-sync.service <<'UNIT'
[Unit]
Description=ALTAMO Lockbox settings sync
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=root
ExecStart=/usr/bin/node /usr/local/libexec/altamo/sync-lockbox-robokassa.mjs
ExecStartPost=/usr/local/libexec/altamo/after-sync.sh
UNIT
  cat > /etc/systemd/system/altamo-lockbox-sync.timer <<'UNIT'
[Unit]
Description=Check Yandex Lockbox for new ALTAMO settings every 5 minutes

[Timer]
OnBootSec=45s
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now altamo-lockbox-sync.timer
  if ! systemctl start altamo-lockbox-sync.service; then
    journalctl -u altamo-lockbox-sync.service -n 10 --no-pager -o cat
    echo "Сервер пока не читает этот секрет; настройка повторится сама после исправления доступа в Lockbox."
    return 1
  fi
  journalctl -u altamo-lockbox-sync.service -n 10 --no-pager -o cat
  [[ -n "$(env_get ALTAMO_SMTP_PASSWORD)" ]] || echo "Пароля почты в Lockbox пока нет: добавьте его там, сервер подхватит сам."
}

write_after_sync() {
  cat > "${LIBEXEC}/after-sync.sh" <<'AFTER'
#!/usr/bin/env bash
# Runs after each Lockbox sync; checks mail or backup only when their settings changed.
set -euo pipefail
umask 077
ENV_FILE=/opt/altamo/.env
__ENV_GET__
MARKS=/var/backups/altamo/finish-state
install -d -m 0700 "$MARKS"
changed() {
  local name="$1" sum
  shift
  sum="$(for key in "$@"; do env_get "$key"; done | sha256sum | cut -d' ' -f1)"
  [[ "$(cat "${MARKS}/${name}.sum" 2>/dev/null)" != "$sum" ]] || return 1
  # Recorded before the attempt: a wrong password is not retried every 5 minutes.
  echo "$sum" > "${MARKS}/${name}.sum"
}
PASSWORD="$(env_get ALTAMO_SMTP_PASSWORD)"
if [[ -n "$PASSWORD" ]] && changed mail ALTAMO_SMTP_PASSWORD; then
  systemctl restart altamo-api
  rm -f /var/lib/altamo-status/mail.json
  SMTP_PW="$PASSWORD" python3 -I /usr/local/libexec/altamo/mail-check.py || true
fi
if [[ -n "$(env_get ALTAMO_BACKUP_BUCKET)" ]] && changed backup ALTAMO_BACKUP_BUCKET ALTAMO_OFFSITE_BACKUP_PASSPHRASE; then
  systemctl start altamo-backup.service || echo "Проверка копии не прошла: journalctl -u altamo-backup"
fi
AFTER
  python3 -I - "${LIBEXEC}/after-sync.sh" "$(declare -f env_get)" <<'PY'
import sys
path, function = sys.argv[1], sys.argv[2]
text = open(path).read().replace("__ENV_GET__\n", function + "\n", 1)
open(path, "w").write(text)
PY
  chmod 0750 "${LIBEXEC}/after-sync.sh"
  cat > "${LIBEXEC}/mail-check.py" <<'PY'
import datetime, json, os, smtplib, ssl, sys, uuid
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
user, host, password = "__MAILBOX__", "__MAILHOST__", os.environ["SMTP_PW"]
context = ssl.create_default_context()
context.minimum_version = ssl.TLSVersion.TLSv1_2
try:
    with smtplib.SMTP_SSL(host, 465, context=context, timeout=30) as smtp:
        smtp.login(user, password)
        message = EmailMessage()
        message["From"] = message["To"] = user
        message["Subject"] = "ALTAMO: проверка почты сервера " + uuid.uuid4().hex[:8]
        message["Date"] = formatdate()
        message["Message-ID"] = make_msgid(domain="altamo.store")
        message.set_content("Синтетическое тестовое письмо. Реального заказа нет.")
        smtp.send_message(message)
except Exception as error:
    print("Почта не прошла проверку: " + type(error).__name__)
    sys.exit(1)
os.makedirs("/var/lib/altamo-status", mode=0o755, exist_ok=True)
os.chmod("/var/lib/altamo-status", 0o755)
with open("/var/lib/altamo-status/mail.json", "w") as status:
    json.dump({"verifiedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}, status)
os.chmod("/var/lib/altamo-status/mail.json", 0o644)
print("Тестовое письмо на " + user + " принято почтовым сервером.")
PY
  sed -i "s/__MAILBOX__/${MAILBOX}/; s/__MAILHOST__/${MAILHOST}/" "${LIBEXEC}/mail-check.py"
  chmod 0640 "${LIBEXEC}/mail-check.py"
}

rollback() {
  local site unit
  systemctl disable --now altamo-backup.timer 2>/dev/null
  rm -f /etc/systemd/system/altamo-backup.{service,timer} "${LIBEXEC}/backup.sh"
  if [[ -f "${STATE}/sync-lockbox.mjs" ]]; then
    cp -p "${STATE}/sync-lockbox.mjs" "${LIBEXEC}/sync-lockbox-robokassa.mjs"
  fi
  sed -i '/^ExecStartPost=.*after-sync/d' /etc/systemd/system/altamo-lockbox-sync.service 2>/dev/null
  for unit in timer service; do
    if [[ -f "${STATE}/created-lockbox-${unit}" ]]; then
      systemctl disable --now "altamo-lockbox-sync.${unit}" 2>/dev/null
      rm -f "/etc/systemd/system/altamo-lockbox-sync.${unit}"
    fi
  done
  rm -f "${LIBEXEC}/after-sync.sh" "${LIBEXEC}/mail-check.py"
  if site="$(find_site)"; then
    sed -i "s| include ${NGINX_DIR}/snippets/altamo-security.conf;||g" "$site"
    nginx -t && systemctl reload nginx
  fi
  if [[ -f "${STATE}/auto-upgrades" ]]; then
    cp -p "${STATE}/auto-upgrades" /etc/apt/apt.conf.d/20auto-upgrades
  fi
  restore_app_dir
  systemctl daemon-reload
  echo "Откат выполнен. Копии базы и значения в настройках сохранены."
  echo "Старое расписание копий не возвращается: оно запускало изменяемый файл от администратора."
}

not() { ! "$@"; }
cannot_read() { not runuser -u "$1" -- test -r "$2"; }
flag_off() { [[ "$(env_get "$1")" != "true" ]]; }

audit_step() {
  WARNINGS=0
  local unit user rules sshd_config
  for unit in altamo-api nginx postgresql altamo-robokassa-signer altamo-metadata-guard fail2ban altamo-sync.timer altamo-backup.timer altamo-lockbox-sync.timer certbot.timer; do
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
  check "файл настроек защищён от подмены" test "$(stat -c '%U %a' "$APP_DIR")" = "root 1770"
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
  install -d -m 0700 "$BACKUPS" "$STATE"
  if [[ "${1:-}" == "--rollback" ]]; then
    rollback
    return
  fi
  local report="${BACKUPS}/finish-report-$(date -u +%Y%m%d-%H%M%S).txt"
  {
    step "Защита файла настроек" protect_step
    step "Резервная копия и пробное восстановление" backup_step
    step "Защитные заголовки сайта" headers_step
    step "Автоматические обновления безопасности" updates_step
    step "Почта и внешние копии через Lockbox" lockbox_step
    step "Проверка безопасности и готовности" audit_step
    echo ""
    echo "=============== ИТОГ ==============="
    printf '%s\n' "${SUMMARY[@]}"
    echo "Пришлите в чат снимок экрана с этим итогом."
  } 2>&1 | tee "$report"
}

# Tests source the functions without running them.
[[ "${BASH_SOURCE[0]}" != "$0" ]] || main "$@"
