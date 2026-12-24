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
MAIL_ENV_FILE="/etc/altamo-mail.env"
BACKUP_ENV_FILE="/etc/altamo-backup.env"
API_MAIL_DROPIN="/etc/systemd/system/altamo-api.service.d/10-altamo-mail.conf"
LIBEXEC="/usr/local/libexec/altamo"
BACKUPS="/var/backups/altamo"
NGINX_DIR="${ALTAMO_NGINX_DIR:-/etc/nginx}"
MAILBOX="info@altamo.store"
MAILHOST="mail.hosting.reg.ru"
STATE="${BACKUPS}/finish-state"
SYNC_SCRIPT_SHA256="a89933e9b98e7e6a0f0718b5217d5310521f8d643c56ff5c317aeefee72f9af5"
SUMMARY=()

# Reads one value from a settings file without executing it.
env_get_file() {
  [[ -f "$1" ]] || { printf '\n'; return 0; }
  python3 -I - "$1" "$2" <<'PY'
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

env_get() { env_get_file "$ENV_FILE" "$1"; }

# Atomically sets a single key while enforcing the requested owner and mode.
env_set_file() {
  local file="$1" owner="$2" mode="$3" key="$4" value="$5" tmp encoded
  [[ ! -L "$file" ]]
  install -d -m 0755 "$(dirname "$file")"
  tmp="$(mktemp "$(dirname "$file")/.$(basename "$file").XXXXXX")"
  if [[ -f "$file" ]]; then grep -v "^${key}=" "$file" > "$tmp" || true; fi
  encoded="$(printf '%s' "$value" | python3 -I -c 'import json,sys; print(json.dumps(sys.stdin.read()))')"
  printf '%s=%s\n' "$key" "$encoded" >> "$tmp"
  chown "$owner" "$tmp"
  chmod "$mode" "$tmp"
  mv -f "$tmp" "$file"
}

# Sets one non-secret or already-local value, keeping the root:altamo 0640 layout.
env_set() {
  env_set_file "$ENV_FILE" root:altamo 0640 "$1" "$2"
}

env_remove_key() {
  local file="$1" key="$2" owner="$3" mode="$4" tmp
  [[ -f "$file" && ! -L "$file" ]] || return 0
  grep -q "^${key}=" "$file" || return 0
  tmp="$(mktemp "$(dirname "$file")/.$(basename "$file").XXXXXX")"
  grep -v "^${key}=" "$file" > "$tmp" || true
  chown "$owner" "$tmp"
  chmod "$mode" "$tmp"
  mv -f "$tmp" "$file"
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

record_unit_state() {
  local unit="$1" state_dir="$2" enabled=disabled active=inactive
  systemctl is-enabled --quiet "$unit" 2>/dev/null && enabled=enabled
  systemctl is-active --quiet "$unit" 2>/dev/null && active=active
  printf '%s %s\n' "$enabled" "$active" > "${state_dir}/${unit}.state"
}

restore_unit_state() {
  local unit="$1" state_dir="$2" enabled active
  [[ -f "${state_dir}/${unit}.state" ]] || return 0
  read -r enabled active < "${state_dir}/${unit}.state"
  if [[ "$enabled" == enabled ]]; then
    systemctl enable "$unit" >/dev/null 2>&1 || true
  else
    systemctl disable "$unit" >/dev/null 2>&1 || true
  fi
  if [[ "$active" == active ]]; then
    systemctl restart "$unit" >/dev/null 2>&1 || systemctl start "$unit" >/dev/null 2>&1 || true
  else
    systemctl stop "$unit" >/dev/null 2>&1 || true
  fi
}

repo_usable() {
  runuser -u altamo-deploy -- sh -c 'cd "$1" && t=$(mktemp .probe.package.XXXXXX) && rm "$t" \
    && mv package.json "$t" && mv "$t" package.json \
    && git status --porcelain >/dev/null' sh "$APP_DIR" \
    && runuser -u altamo -- test -r "${APP_DIR}/artifacts/api-server/dist/index.mjs"
}

# The auto-deploy user owned /opt/altamo and could therefore replace the root-owned
# settings file with a link, which root helpers would then follow. A root-owned
# sticky directory keeps deployment working but forbids touching root's files.
protect_step() {
  id -u altamo-deploy >/dev/null 2>&1 || { echo "Нет пользователя автообновления: изоляция не установлена."; return 1; }
  [[ "$(stat -c %U "$ENV_FILE")" == root ]] || { echo "Файл настроек принадлежит не администратору. Остановлено, ничего не изменено."; return 1; }
  [[ -f "${STATE}/app-dir" ]] || stat -c '%U:%G %a' "$APP_DIR" > "${STATE}/app-dir"
  git config --system --get-all safe.directory | grep -qxF "$APP_DIR" || git config --system --add safe.directory "$APP_DIR"
  rm -f "${APP_DIR}"/..env.lockbox.tmp.*
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env*' ! -name .ssh -exec chown -R altamo-deploy:altamo {} +
  chown root:altamo-deploy "$APP_DIR"
  # Other users get search-only access: the API can reach its readable code,
  # while root-owned names remain protected by the sticky bit.
  chmod 1771 "$APP_DIR"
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
  chown "$owner" "$APP_DIR"
  chmod -t "$APP_DIR"
  chmod "$mode" "$APP_DIR"
}

backup_step() {
  local backup_pass
  [[ ! -L "$BACKUP_ENV_FILE" ]] || { echo "Файл ключей копирования оказался ссылкой; остановлено."; return 1; }
  backup_pass="$(env_get_file "$BACKUP_ENV_FILE" BACKUP_ENCRYPTION_PASSPHRASE)"
  if [[ -z "$backup_pass" ]]; then
    backup_pass="$(env_get BACKUP_ENCRYPTION_PASSPHRASE)"
    [[ -n "$backup_pass" ]] || backup_pass="$(openssl rand -hex 24)"
    env_set_file "$BACKUP_ENV_FILE" root:root 0600 BACKUP_ENCRYPTION_PASSPHRASE "$backup_pass"
  fi
  env_remove_key "$ENV_FILE" BACKUP_ENCRYPTION_PASSPHRASE root:altamo 0640
  chown root:root "$BACKUP_ENV_FILE"
  chmod 0600 "$BACKUP_ENV_FILE"
  install -d -m 0755 -o root -g root "$LIBEXEC"
  for unit in service timer; do
    if [[ -f "/etc/systemd/system/altamo-backup.${unit}" && ! -f "${STATE}/backup-${unit}" ]]; then
      cp -a "/etc/systemd/system/altamo-backup.${unit}" "${STATE}/backup-${unit}"
      record_unit_state "altamo-backup.${unit}" "$STATE"
    fi
  done
  if [[ -f "${LIBEXEC}/backup.sh" && ! -f "${STATE}/backup-script" ]]; then
    cp -p "${LIBEXEC}/backup.sh" "${STATE}/backup-script"
  fi
  cat > "${LIBEXEC}/backup.sh" <<'BACKUP'
#!/usr/bin/env bash
# Encrypted dump + real restore into a temporary database. Installed by finish-setup.sh.
set -euo pipefail
umask 077
cd /tmp
ENV_FILE=/opt/altamo/.env
BACKUP_ENV_FILE=/etc/altamo-backup.env
__ENV_GET_FILE__
# The dump comes from a database the web API controls, so it is restored by the
# same unprivileged database role, never by the postgres superuser.
DB_URL="$(env_get_file "$ENV_FILE" DATABASE_URL)"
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
export BACKUP_PASS="$(env_get_file "$BACKUP_ENV_FILE" BACKUP_ENCRYPTION_PASSPHRASE)"
[[ -n "$PGUSER" && -n "$PGDATABASE" && -n "$BACKUP_PASS" ]]
DIR=/var/backups/altamo/daily
STATUS=/var/lib/altamo-status
install -d -m 0700 /var/backups/altamo "$DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
FILE="${DIR}/altamo-${STAMP}.sql.gz.enc"
TEST_DB="altamo_restore_check_$$_$(date +%s)"
WORK="$(mktemp -d)"
cleanup() {
  rm -rf "${FILE}.part" "${FILE}.part.hmac" "$WORK"
  runuser -u postgres -- env -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGHOST -u PGPORT \
    dropdb --if-exists "$TEST_DB" >/dev/null 2>&1 || true
}
trap cleanup EXIT

crypt() { openssl enc -aes-256-cbc -pbkdf2 -iter 200000 "$@"; }
pg_dump --format=plain --no-owner --no-privileges | gzip -9 | crypt -salt -pass env:BACKUP_PASS -out "${FILE}.part"
openssl dgst -sha256 -hmac "$BACKUP_PASS" "${FILE}.part" | awk '{print $NF}' > "${FILE}.part.hmac"
EXPECTED_MAC="$(openssl dgst -sha256 -hmac "$BACKUP_PASS" "${FILE}.part" | awk '{print $NF}')"
[[ "$EXPECTED_MAC" == "$(cat "${FILE}.part.hmac")" ]]

runuser -u postgres -- env -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGHOST -u PGPORT \
  createdb -T template0 -O "$PGUSER" "$TEST_DB"
crypt -d -pass env:BACKUP_PASS -in "${FILE}.part" | gunzip \
  | psql -q -X -v ON_ERROR_STOP=1 -d "$TEST_DB" >/dev/null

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
mv "${FILE}.part.hmac" "${FILE}.hmac"
while IFS= read -r old; do
  rm -f "$old" "${old}.hmac"
done < <(ls -1t "$DIR"/altamo-*.sql.gz.enc | tail -n +15)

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
BUCKET="$(env_get_file "$BACKUP_ENV_FILE" ALTAMO_BACKUP_BUCKET)"
export OFF_PASS="$(env_get_file "$BACKUP_ENV_FILE" ALTAMO_OFFSITE_BACKUP_PASSPHRASE)"
[[ -n "$BUCKET" && -n "$OFF_PASS" ]] || { echo "Off-site copy is not configured."; exit 0; }
[[ "$BUCKET" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || { echo "Invalid bucket name."; exit 1; }
[[ ${#OFF_PASS} -ge 20 ]] || { echo "Off-site passphrase is shorter than 20 characters."; exit 1; }
# Verify local integrity before re-encrypting the compressed dump with the
# Lockbox recovery key. Plaintext stays in a pipe, never on persistent disk.
EXPECTED_MAC="$(openssl dgst -sha256 -hmac "$BACKUP_PASS" "$FILE" | awk '{print $NF}')"
[[ "$EXPECTED_MAC" == "$(cat "${FILE}.hmac")" ]] || { echo "Local backup integrity check failed."; exit 1; }
crypt -d -pass env:BACKUP_PASS -in "$FILE" \
  | crypt -salt -pass env:OFF_PASS -out "${WORK}/offsite.enc"
openssl dgst -sha256 -hmac "$OFF_PASS" "${WORK}/offsite.enc" | awk '{print $NF}' > "${WORK}/offsite.hmac"
TOKEN="$(curl -fsS --max-time 10 -H 'Metadata-Flavor: Google' \
  http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token \
  | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')"
URL="https://storage.yandexcloud.net/${BUCKET}/postgres/altamo-${STAMP}.sql.gz.enc"
MAC_URL="${URL}.hmac"
printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" > "${WORK}/auth"
curl -fsS --max-time 300 -K "${WORK}/auth" --upload-file "${WORK}/offsite.enc" "$URL"
curl -fsS --max-time 300 -K "${WORK}/auth" --upload-file "${WORK}/offsite.hmac" "$MAC_URL"
curl -fsS --max-time 300 -K "${WORK}/auth" -o "${WORK}/downloaded" "$URL"
curl -fsS --max-time 300 -K "${WORK}/auth" -o "${WORK}/downloaded.hmac" "$MAC_URL"
cmp "${WORK}/offsite.enc" "${WORK}/downloaded"
cmp "${WORK}/offsite.hmac" "${WORK}/downloaded.hmac"
EXPECTED_MAC="$(openssl dgst -sha256 -hmac "$OFF_PASS" "${WORK}/downloaded" | awk '{print $NF}')"
[[ "$EXPECTED_MAC" == "$(cat "${WORK}/downloaded.hmac")" ]] || { echo "Downloaded backup integrity check failed."; exit 1; }
crypt -d -pass env:OFF_PASS -in "${WORK}/downloaded" | gunzip -t
status "\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\""
echo "Off-site copy uploaded and read back."
BACKUP
  # Same value parser as this script, so passwords are read identically.
  python3 -I - "${LIBEXEC}/backup.sh" "$(declare -f env_get_file)" <<'PY'
import sys
path, function = sys.argv[1], sys.argv[2]
text = open(path).read().replace("__ENV_GET_FILE__\n", function + "\n", 1)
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
  if [[ ! -f "${STATE}/nginx-site" ]]; then
    printf '%s\n' "$site" > "${STATE}/nginx-site-path"
    cp -p "$site" "${STATE}/nginx-site"
    [[ -f "$snippet" ]] && cp -p "$snippet" "${STATE}/nginx-snippet" || touch "${STATE}/nginx-snippet-absent"
  fi
  cat > "$snippet" <<'CONF'
add_header Strict-Transport-Security "max-age=31536000" always;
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
  # Install at the storefront root and repeat for cache locations which define
  # their own add_header (Nginx otherwise drops inherited security headers).
  sed -i -E "s|(^[[:space:]]*root[[:space:]]+/var/www/altamo\\.store/?;)|\\1\\n    include ${snippet};|g" "$site"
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
    record_unit_state unattended-upgrades "$STATE"
  elif [[ ! -f /etc/apt/apt.conf.d/20auto-upgrades && ! -f "${STATE}/auto-upgrades-absent" ]]; then
    touch "${STATE}/auto-upgrades-absent"
    record_unit_state unattended-upgrades "$STATE"
  fi
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' \
    > /etc/apt/apt.conf.d/20auto-upgrades
  systemctl enable --now unattended-upgrades
  echo "Автоматические обновления безопасности включены."
}

lockbox_step() {
  local secret mail_secret src copy
  id -u altamo >/dev/null
  [[ ! -L "$MAIL_ENV_FILE" ]] || { echo "Файл настроек почты оказался ссылкой; остановлено."; return 1; }
  secret="$(env_get ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID)"
  if [[ -z "$secret" ]]; then
    echo "Вставьте идентификатор секрета Lockbox с тестовыми паролями Робокассы (это не пароль)."
    echo "Чтобы пропустить, просто нажмите Enter."
    IFS= read -r -p "Идентификатор: " secret < /dev/tty || secret=""
    [[ -n "$secret" ]] || return 10
    [[ "$secret" =~ ^[a-z0-9]{16,40}$ ]] || { echo "Это не похоже на идентификатор секрета."; return 1; }
  fi
  mail_secret="$(env_get ALTAMO_LOCKBOX_MAIL_BACKUP_SECRET_ID)"
  if [[ -z "$mail_secret" ]]; then
    echo "Вставьте идентификатор Lockbox-секрета с разными ключами почты и резервных копий."
    echo "Не используйте секрет с паролями Robokassa."
    echo "Чтобы пока пропустить настройку Lockbox, просто нажмите Enter."
    IFS= read -r -p "Идентификатор: " mail_secret < /dev/tty || mail_secret=""
    [[ -n "$mail_secret" ]] || return 10
    [[ "$mail_secret" =~ ^[a-z0-9]{16,40}$ ]] || { echo "Это не похоже на идентификатор секрета."; return 1; }
  fi
  [[ "$mail_secret" != "$secret" ]] || { echo "Для настроек почты и копий нужен отдельный от Robokassa секрет."; return 1; }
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
  elif [[ ! -f "${LIBEXEC}/sync-lockbox-robokassa.mjs" ]]; then
    touch "${STATE}/sync-lockbox-absent"
  fi
  install -m 0750 -o root -g root "$copy" "${LIBEXEC}/sync-lockbox-robokassa.mjs"
  rm -f "$copy"
  env_set ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID "$secret"
  env_set ALTAMO_LOCKBOX_MAIL_BACKUP_SECRET_ID "$mail_secret"
  env_set ALTAMO_SMTP_HOST "$MAILHOST"
  env_set ALTAMO_SMTP_PORT 465
  env_set ALTAMO_SMTP_USER "$MAILBOX"
  env_set ALTAMO_ORDER_EMAILS_ENABLED false
  # Keep SMTP authentication available only to the API process. The backup
  # recovery key is written separately to a root-only file.
  env_set_file "$MAIL_ENV_FILE" root:altamo 0640 ALTAMO_SMTP_HOST "$MAILHOST"
  env_set_file "$MAIL_ENV_FILE" root:altamo 0640 ALTAMO_SMTP_PORT 465
  env_set_file "$MAIL_ENV_FILE" root:altamo 0640 ALTAMO_SMTP_USER "$MAILBOX"
  if [[ -e "$API_MAIL_DROPIN" && ! -f "${STATE}/api-mail-dropin" ]]; then
    cp -p "$API_MAIL_DROPIN" "${STATE}/api-mail-dropin"
  elif [[ ! -e "$API_MAIL_DROPIN" && ! -f "${STATE}/api-mail-dropin-absent" ]]; then
    touch "${STATE}/api-mail-dropin-absent"
  fi
  install -d -m 0755 "$(dirname "$API_MAIL_DROPIN")"
  cat > "$API_MAIL_DROPIN" <<'UNIT'
[Service]
EnvironmentFile=/etc/altamo-mail.env
UNIT
  chown root:root "$API_MAIL_DROPIN"
  chmod 0644 "$API_MAIL_DROPIN"
  for file in after-sync.sh mail-check.py; do
    if [[ -f "${LIBEXEC}/${file}" && ! -f "${STATE}/${file}" ]]; then
      cp -p "${LIBEXEC}/${file}" "${STATE}/${file}"
    fi
  done
  write_after_sync
  for unit in service timer; do
    if [[ -f "/etc/systemd/system/altamo-lockbox-sync.${unit}" ]]; then
      if [[ ! -f "${STATE}/lockbox-${unit}" ]]; then
        cp -a "/etc/systemd/system/altamo-lockbox-sync.${unit}" "${STATE}/lockbox-${unit}"
        record_unit_state "altamo-lockbox-sync.${unit}" "$STATE"
      fi
    else
      touch "${STATE}/created-lockbox-${unit}"
    fi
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
  systemctl restart altamo-api
  systemctl enable --now altamo-lockbox-sync.timer
  if ! systemctl start altamo-lockbox-sync.service; then
    journalctl -u altamo-lockbox-sync.service -n 10 --no-pager -o cat
    echo "Сервер пока не читает этот секрет; настройка повторится сама после исправления доступа в Lockbox."
    return 1
  fi
  journalctl -u altamo-lockbox-sync.service -n 10 --no-pager -o cat
  [[ -n "$(env_get_file "$MAIL_ENV_FILE" ALTAMO_SMTP_PASSWORD)" ]] || echo "Пароля почты в Lockbox пока нет: добавьте его там, сервер подхватит сам."
}

write_after_sync() {
  cat > "${LIBEXEC}/after-sync.sh" <<'AFTER'
#!/usr/bin/env bash
# Runs after each Lockbox sync; checks mail or backup only when their settings changed.
set -euo pipefail
umask 077
ENV_FILE=/opt/altamo/.env
MAIL_ENV_FILE=/etc/altamo-mail.env
BACKUP_ENV_FILE=/etc/altamo-backup.env
__ENV_GET__
MARKS=/var/backups/altamo/finish-state
install -d -m 0700 "$MARKS"
changed_file() {
  local name="$1" file="$2" sum
  shift
  shift
  sum="$(for key in "$@"; do env_get_file "$file" "$key"; done | sha256sum | cut -d' ' -f1)"
  [[ "$(cat "${MARKS}/${name}.sum" 2>/dev/null)" != "$sum" ]] || return 1
  # Recorded before the attempt: a wrong password is not retried every 5 minutes.
  echo "$sum" > "${MARKS}/${name}.sum"
}
PASSWORD="$(env_get_file "$MAIL_ENV_FILE" ALTAMO_SMTP_PASSWORD)"
if [[ -n "$PASSWORD" ]] && changed_file mail "$MAIL_ENV_FILE" ALTAMO_SMTP_PASSWORD; then
  rm -f /var/lib/altamo-status/mail.json
  SMTP_PW="$PASSWORD" python3 -I /usr/local/libexec/altamo/mail-check.py || true
fi
if [[ -n "$(env_get_file "$BACKUP_ENV_FILE" ALTAMO_BACKUP_BUCKET)" ]] && \
   changed_file backup "$BACKUP_ENV_FILE" ALTAMO_BACKUP_BUCKET ALTAMO_OFFSITE_BACKUP_PASSPHRASE; then
  systemctl start altamo-backup.service || echo "Проверка копии не прошла: journalctl -u altamo-backup"
fi
AFTER
  python3 -I - "${LIBEXEC}/after-sync.sh" "$(declare -f env_get_file)" <<'PY'
import sys
path, function = sys.argv[1], sys.argv[2]
text = open(path).read().replace("__ENV_GET__\n", function + "\n", 1)
open(path, "w").write(text)
PY
  chmod 0750 "${LIBEXEC}/after-sync.sh"
  cat > "${LIBEXEC}/mail-check.py" <<'PY'
import datetime, json, os, smtplib, ssl, sys, uuid
import email, imaplib, time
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
        token = uuid.uuid4().hex[:8]
        message["Subject"] = "ALTAMO: проверка почты сервера " + token
        message["Date"] = formatdate()
        message["Message-ID"] = make_msgid(domain="altamo.store")
        message.set_content("Синтетическое тестовое письмо. Реального заказа нет.")
        smtp.send_message(message)
except Exception as error:
    print("Почта не прошла проверку: " + type(error).__name__)
    sys.exit(1)
try:
    with imaplib.IMAP4_SSL(host, 993, ssl_context=context, timeout=30) as imap:
        imap.login(user, password)
        for _ in range(12):
            time.sleep(5)
            imap.select("INBOX", readonly=True)
            _, found = imap.search(None, "HEADER", "Subject", token)
            if found[0]:
                break
        else:
            raise RuntimeError("not_delivered")
except Exception as error:
    print("Письмо не подтвердилось во входящих: " + type(error).__name__)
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
  for unit in service timer; do
    if [[ -f "${STATE}/backup-${unit}" ]]; then
      cp -a "${STATE}/backup-${unit}" "/etc/systemd/system/altamo-backup.${unit}"
    else
      rm -f "/etc/systemd/system/altamo-backup.${unit}"
    fi
  done
  [[ -f "${STATE}/backup-script" ]] && cp -p "${STATE}/backup-script" "${LIBEXEC}/backup.sh" || rm -f "${LIBEXEC}/backup.sh"
  if [[ -f "${STATE}/api-mail-dropin" ]]; then
    install -d -m 0755 "$(dirname "$API_MAIL_DROPIN")"
    cp -p "${STATE}/api-mail-dropin" "$API_MAIL_DROPIN"
  elif [[ -f "${STATE}/api-mail-dropin-absent" ]]; then
    rm -f "$API_MAIL_DROPIN"
  fi
  if [[ -f "${STATE}/sync-lockbox.mjs" ]]; then
    cp -p "${STATE}/sync-lockbox.mjs" "${LIBEXEC}/sync-lockbox-robokassa.mjs"
  elif [[ -f "${STATE}/sync-lockbox-absent" ]]; then
    rm -f "${LIBEXEC}/sync-lockbox-robokassa.mjs"
  fi
  for unit in timer service; do
    if [[ -f "${STATE}/created-lockbox-${unit}" ]]; then
      systemctl disable --now "altamo-lockbox-sync.${unit}" 2>/dev/null
      rm -f "/etc/systemd/system/altamo-lockbox-sync.${unit}"
    elif [[ -f "${STATE}/lockbox-${unit}" ]]; then
      cp -a "${STATE}/lockbox-${unit}" "/etc/systemd/system/altamo-lockbox-sync.${unit}"
    fi
  done
  for file in after-sync.sh mail-check.py; do
    [[ -f "${STATE}/${file}" ]] && cp -p "${STATE}/${file}" "${LIBEXEC}/${file}" || rm -f "${LIBEXEC}/${file}"
  done
  if [[ -f "${STATE}/nginx-site" && -f "${STATE}/nginx-site-path" ]]; then
    site="$(cat "${STATE}/nginx-site-path")"
    cp -p "${STATE}/nginx-site" "$site"
    if [[ -f "${STATE}/nginx-snippet" ]]; then
      cp -p "${STATE}/nginx-snippet" "${NGINX_DIR}/snippets/altamo-security.conf"
    else
      rm -f "${NGINX_DIR}/snippets/altamo-security.conf"
    fi
    nginx -t && systemctl reload nginx
  fi
  if [[ -f "${STATE}/auto-upgrades" ]]; then
    cp -p "${STATE}/auto-upgrades" /etc/apt/apt.conf.d/20auto-upgrades
  elif [[ -f "${STATE}/auto-upgrades-absent" ]]; then
    rm -f /etc/apt/apt.conf.d/20auto-upgrades
  fi
  restore_app_dir
  systemctl daemon-reload
  for unit in altamo-api.service altamo-backup.service altamo-backup.timer altamo-lockbox-sync.service altamo-lockbox-sync.timer unattended-upgrades; do
    restore_unit_state "$unit" "$STATE"
  done
  systemctl restart altamo-api >/dev/null 2>&1 || true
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
  if [[ -n "$(env_get ALTAMO_LOCKBOX_MAIL_BACKUP_SECRET_ID)" ]]; then
    check "последнее чтение Lockbox прошло" \
      test "$(systemctl show -p Result --value altamo-lockbox-sync.service)" = success
  fi
  check "почта и восстановление хранятся отдельно" \
    not grep -Eq '^(ALTAMO_SMTP_PASSWORD|ALTAMO_OFFSITE_BACKUP_PASSPHRASE|BACKUP_ENCRYPTION_PASSPHRASE|ALTAMO_BACKUP_BUCKET)=' "$ENV_FILE"
  check "SMTP-секрет доступен API-группе" \
    test "$(stat -c '%U:%G:%a' "$MAIL_ENV_FILE" 2>/dev/null || true)" = "root:altamo:640"
  check "API может читать SMTP-секрет" runuser -u altamo -- test -r "$MAIL_ENV_FILE"
  check "автообновление не читает SMTP-секрет" cannot_read altamo-deploy "$MAIL_ENV_FILE"
  check "API не читает ключи резервных копий" cannot_read altamo "$BACKUP_ENV_FILE"
  check "автообновление не читает ключи резервных копий" cannot_read altamo-deploy "$BACKUP_ENV_FILE"
  check "подписант не читает ключи резервных копий" cannot_read altamo-pay "$BACKUP_ENV_FILE"
  if [[ -n "$(env_get_file "$MAIL_ENV_FILE" ALTAMO_SMTP_PASSWORD)" ]]; then
    check "почта проверена с доставкой во входящие" \
      test -n "$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get("verifiedAt",""))' /var/lib/altamo-status/mail.json 2>/dev/null || true)"
  else
    warn "в Lockbox пока нет пароля info@"
  fi
  if [[ -n "$(env_get_file "$BACKUP_ENV_FILE" ALTAMO_BACKUP_BUCKET)" ]]; then
    check "внешняя резервная копия проверена" \
      test -n "$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get("offsiteVerifiedAt") or "")' /var/lib/altamo-status/backup.json 2>/dev/null || true)"
  else
    warn "бакет для внешних копий пока не задан"
  fi
  check "ключи резервных копий доступны только root" \
    test "$(stat -c '%U:%G:%a' "$BACKUP_ENV_FILE" 2>/dev/null || true)" = "root:root:600"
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
  check "файл настроек защищён от подмены" test "$(stat -c '%U %a' "$APP_DIR")" = "root 1771"
  check "настройки принадлежат root:altamo с режимом 0640" \
    test "$(stat -c '%U:%G:%a' "$ENV_FILE")" = "root:altamo:640"
  check "автообновление не читает секреты сайта" cannot_read altamo-deploy "$ENV_FILE"
  check "подписант не читает тестовые секреты сайта" cannot_read altamo-pay "$ENV_FILE"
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
