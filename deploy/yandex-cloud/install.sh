#!/usr/bin/env bash
# ALTAMO Russian API Server — All-in-one idempotent installer for Yandex Cloud
# Target: Ubuntu 24.04 LTS (altamo-api, 2 vCPU, 4 GB RAM, 30 GB SSD, OS Login, altamo-security)
#
# Guarantees:
# - Safe to re-run without losing data or overwriting existing secrets.
# - Configures Git sparse-checkout so 9.5 GB of storefront photos are NOT stored on the 30 GB API VM.
# - Generates a dedicated READ-ONLY GitHub Deploy Key (Ed25519) for automatic 5-min catalog sync.
# - Generates all cryptographic secrets locally on the Russian VM (never in Replit/GitHub).
# - Keeps ENABLE_PII_COLLECTION=false until you explicitly enable it after verification.
# - Creates pre-upgrade DB backup before schema changes and prints clear recovery info on error.

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/altamo}"
ENV_FILE="${APP_DIR}/.env"
BACKUP_DIR="/var/backups/altamo"
API_DOMAIN="${API_DOMAIN:-api.altamo.store}"
EXPECTED_IP="${EXPECTED_IP:-84.252.135.184}"
GITHUB_REPO="${GITHUB_REPO:-alinatamoyan25-cloud/altmo}"
SYNC_BRANCH="${SYNC_BRANCH:-prod-ru}"
DEPLOY_KEY_DIR="${APP_DIR}/.ssh"
DEPLOY_KEY="${DEPLOY_KEY_DIR}/deploy_key"
STEP="init"

on_error() {
  local exit_code=$?
  echo ""
  echo "============================================================"
  echo "ERROR at step: ${STEP} (exit code: ${exit_code})"
  echo "Existing database and .env (if already created) were NOT wiped."
  echo "Check service logs: sudo journalctl -u altamo-api -n 50 --no-pager"
  echo "You can safely re-run: sudo bash ${APP_DIR}/deploy/yandex-cloud/install.sh"
  echo "============================================================"
  exit "$exit_code"
}
trap on_error ERR

if [[ $EUID -ne 0 ]]; then
  echo "Please run with sudo: sudo bash $0"
  exit 1
fi

# This first-time installer would undo the later isolation (root auto-deploy).
if [[ -f /etc/altamo/.hardening-v2-installed ]]; then
  echo "This server is already hardened; install.sh must not be run again."
  exit 1
fi

if [[ ! -d "$APP_DIR" ]]; then
  echo "ERROR: Repository directory $APP_DIR not found."
  exit 1
fi

echo "=== ALTAMO Russian API Installer (${API_DOMAIN}) ==="

STEP="system-packages"
echo "[1/10] Installing system packages (Node.js 24, PostgreSQL 16, Nginx, Certbot, UFW, fail2ban)..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl gnupg ca-certificates lsb-release git openssl ufw fail2ban nginx certbot python3-certbot-nginx postgresql postgresql-contrib dnsutils

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/^v//' | cut -d. -f1)" -lt 24 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y -qq nodejs
fi

if ! command -v pnpm >/dev/null 2>&1; then
  corepack enable
  corepack prepare pnpm@10 --activate || npm install -g pnpm
fi

if ! command -v aws >/dev/null 2>&1; then
  apt-get install -y -qq awscli || true
fi

STEP="system-user"
echo "[2/10] Ensuring dedicated system user 'altamo' and safe Git directory..."
if ! id -u altamo >/dev/null 2>&1; then
  useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin altamo
fi
git config --system --add safe.directory "$APP_DIR" >/dev/null 2>&1 || true

STEP="git-sparse-and-deploy-key"
echo "[3/10] Configuring Git sparse-checkout (saves ~9.5 GB SSD) & read-only Deploy Key..."
git -C "$APP_DIR" sparse-checkout init --cone >/dev/null 2>&1 || true
git -C "$APP_DIR" sparse-checkout set \
  artifacts/api-server \
  lib/db \
  lib/api-zod \
  deploy/yandex-cloud \
  artifacts/altamo/src/data >/dev/null 2>&1 || true

mkdir -p "$DEPLOY_KEY_DIR"
chmod 700 "$DEPLOY_KEY_DIR"
if [[ ! -f "$DEPLOY_KEY" ]]; then
  ssh-keygen -t ed25519 -N "" -C "altamo-api-readonly" -f "$DEPLOY_KEY" >/dev/null
fi
chmod 600 "$DEPLOY_KEY"
chmod 644 "${DEPLOY_KEY}.pub"
git -C "$APP_DIR" remote set-url origin "git@github.com:${GITHUB_REPO}.git"
export GIT_SSH_COMMAND="ssh -i ${DEPLOY_KEY} -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o BatchMode=yes"
if [[ -n "$(git -C "$APP_DIR" status --porcelain)" ]]; then
  echo "ERROR: Repository has local changes; refusing to replace code."
  exit 1
fi
if ! git -C "$APP_DIR" fetch --quiet origin "$SYNC_BRANCH"; then
  echo "ERROR: Cannot fetch the authorized Russian branch ${SYNC_BRANCH}."
  echo "Add this read-only deploy key to GitHub, then rerun the installer:"
  printf 'DEPLOY_KEY_PUBLIC='
  cat "${DEPLOY_KEY}.pub"
  exit 1
fi
git -C "$APP_DIR" checkout -B "$SYNC_BRANCH" "origin/$SYNC_BRANCH" --quiet

STEP="firewall"
echo "[4/10] Hardening firewall (UFW) and fail2ban..."
SSH_ALLOWED_CIDR="${ALTAMO_SSH_SOURCE_CIDR:-}"
if [[ "$SSH_ALLOWED_CIDR" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/32$ ]] \
  && python3 -c 'import ipaddress,sys; network=ipaddress.ip_network(sys.argv[1], strict=True); sys.exit(0 if network.version == 4 and network.prefixlen == 32 else 1)' "$SSH_ALLOWED_CIDR"; then
  ufw allow from "$SSH_ALLOWED_CIDR" to any port 22 proto tcp comment "ALTAMO Cloud Shell restricted SSH" >/dev/null || true
  ufw --force delete allow OpenSSH >/dev/null 2>&1 || true
  ufw --force delete allow OpenSSH >/dev/null 2>&1 || true
  ufw --force delete allow 22/tcp >/dev/null 2>&1 || true
  ufw --force delete allow 22/tcp >/dev/null 2>&1 || true
  echo "SSH firewall access restricted to ${SSH_ALLOWED_CIDR}."
else
  echo "No broad SSH firewall rule added; supply an authorized Cloud Shell IPv4 /32 to install."
fi
ufw allow 80/tcp >/dev/null || true
ufw allow 443/tcp >/dev/null || true
ufw deny 5432/tcp >/dev/null || true
ufw --force enable >/dev/null || true
systemctl enable --now fail2ban >/dev/null 2>&1 || true

STEP="postgresql"
echo "[5/10] Configuring PostgreSQL (localhost 127.0.0.1 only)..."
systemctl enable --now postgresql

PG_CONF="$(sudo -u postgres psql -t -A -c 'SHOW config_file;')"
if [[ -f "$PG_CONF" ]]; then
  sed -i "s/^#\?listen_addresses\s*=.*/listen_addresses = 'localhost'/" "$PG_CONF"
  systemctl reload postgresql
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

if [[ -f "$ENV_FILE" ]]; then
  echo "Existing $ENV_FILE found — preserving secrets and database credentials."
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a

  if [[ -n "${DATABASE_URL:-}" ]]; then
    TS="$(date -u +%Y%m%d-%H%M%S)"
    PRE_BACKUP="${BACKUP_DIR}/pre-install-${TS}.sql.gz"
    echo "Taking pre-upgrade safety backup: $PRE_BACKUP"
    pg_dump --format=plain --no-owner --no-privileges "$DATABASE_URL" 2>/dev/null | gzip -9 > "$PRE_BACKUP" || rm -f "$PRE_BACKUP"
    [[ -f "$PRE_BACKUP" ]] && chmod 600 "$PRE_BACKUP"
    ls -1t "${BACKUP_DIR}"/pre-install-*.sql.gz 2>/dev/null | tail -n +11 | xargs -r rm -f
  fi
else
  STEP="generate-env"
  echo "[6/10] Generating Russian server secrets locally in $ENV_FILE..."
  DB_PASS="$(openssl rand -hex 24)"
  SESSION_SEC="$(openssl rand -hex 32)"
  BACKUP_PASS="$(openssl rand -hex 24)"

  sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname = 'altamo_app'" | grep -q 1 || \
    sudo -u postgres psql -c "CREATE ROLE altamo_app WITH LOGIN PASSWORD '${DB_PASS}';"
  sudo -u postgres psql -c "ALTER ROLE altamo_app WITH PASSWORD '${DB_PASS}';" >/dev/null
  sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname = 'altamo'" | grep -q 1 || \
    sudo -u postgres psql -c "CREATE DATABASE altamo OWNER altamo_app;"
  sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE altamo TO altamo_app;" >/dev/null

  ADMIN_PASS=""
  if [[ -t 0 ]]; then
    echo ""
    read -r -s -p "Enter password for ALTAMO admin panel (or press Enter to auto-generate): " ADMIN_PASS
    echo ""
  fi
  if [[ -z "$ADMIN_PASS" ]]; then
    ADMIN_PASS="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 16)"
    echo "Generated admin password is stored only in the protected server environment file."
  fi

  YC_BUCKET=""
  YC_KEY_ID=""
  YC_SECRET=""
  if [[ -t 0 ]]; then
    echo ""
    read -r -p "Yandex Object Storage backup bucket name (Enter to skip for now): " YC_BUCKET
    if [[ -n "$YC_BUCKET" ]]; then
      read -r -p "Yandex Object Storage Access Key ID: " YC_KEY_ID
      read -r -s -p "Yandex Object Storage Secret Access Key: " YC_SECRET
      echo ""
    fi
  fi

  cat > "$ENV_FILE" <<EOF
NODE_ENV=production
PORT=8080
LOG_LEVEL=info
DATABASE_URL=postgresql://altamo_app:${DB_PASS}@127.0.0.1:5432/altamo
CORS_ALLOWED_ORIGINS=https://altamo.store,https://www.altamo.store
COOKIE_SAMESITE=none
SESSION_SECRET=${SESSION_SEC}
ALTAMO_ADMIN_PASSWORD=${ADMIN_PASS}
ENABLE_PII_COLLECTION=false
BACKUP_ENCRYPTION_PASSPHRASE=${BACKUP_PASS}
BACKUP_RETENTION_DAYS=30
YC_BACKUP_ENDPOINT=https://storage.yandexcloud.net
YC_BACKUP_BUCKET=${YC_BUCKET}
YC_BACKUP_ACCESS_KEY_ID=${YC_KEY_ID}
YC_BACKUP_SECRET_ACCESS_KEY=${YC_SECRET}
EOF

  chmod 600 "$ENV_FILE"
  chown altamo:altamo "$ENV_FILE"

  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

STEP="privacy-gate"
echo "Enforcing disabled personal-data collection before starting the API..."
ENV_TMP="$(mktemp "${ENV_FILE}.XXXXXX")"
awk -F= '$1 !~ /^[[:space:]]*(ENABLE_PII_COLLECTION|ALTAMO_PII_PROCESSING_APPROVED|ALTAMO_ORDER_PROCESSING_APPROVED|ALTAMO_INITIALIZE_WAREHOUSE|ALTAMO_ALLOW_WAREHOUSE_SYNC)[[:space:]]*$/ { print }' "$ENV_FILE" > "$ENV_TMP"
printf 'ENABLE_PII_COLLECTION=false\n' >> "$ENV_TMP"
printf 'ALTAMO_PII_PROCESSING_APPROVED=false\n' >> "$ENV_TMP"
printf 'ALTAMO_ORDER_PROCESSING_APPROVED=false\n' >> "$ENV_TMP"
printf 'ALTAMO_INITIALIZE_WAREHOUSE=false\n' >> "$ENV_TMP"
printf 'ALTAMO_ALLOW_WAREHOUSE_SYNC=false\n' >> "$ENV_TMP"
chmod 600 "$ENV_TMP"
chown altamo:altamo "$ENV_TMP"
mv -f "$ENV_TMP" "$ENV_FILE"
ENABLE_PII_COLLECTION=false
ALTAMO_PII_PROCESSING_APPROVED=false
ALTAMO_ORDER_PROCESSING_APPROVED=false
ALTAMO_INITIALIZE_WAREHOUSE=false
ALTAMO_ALLOW_WAREHOUSE_SYNC=false

STEP="build-api"
echo "[7/10] Installing API/DB dependencies & building @workspace/api-server..."
pnpm --dir "$APP_DIR" install --frozen-lockfile --filter @workspace/api-server... --filter @workspace/db...
pnpm --dir "$APP_DIR" --filter @workspace/api-server run build

STEP="db-schema-and-seed"
echo "[8/10] Applying PostgreSQL schema; warehouse import remains disabled by default..."
PUBLIC_TABLE_COUNT="$(psql "$DATABASE_URL" -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")"
if [[ "$PUBLIC_TABLE_COUNT" == "0" ]]; then
  DATABASE_URL="$DATABASE_URL" pnpm --dir "$APP_DIR" --filter @workspace/db run push
else
  echo "Existing database tables found; automatic schema changes skipped to preserve existing data."
fi
if [[ "${ALTAMO_INITIALIZE_WAREHOUSE:-false}" == "true" ]]; then
  WAREHOUSE_ROWS="$(psql "$DATABASE_URL" -t -A -c "
    SELECT
      (SELECT count(*) FROM product_inventory) +
      (SELECT count(*) FROM product_prices) +
      (SELECT count(*) FROM product_bundle_components) +
      (SELECT count(*) FROM product_bundle_limits) +
      (SELECT count(*) FROM product_articles) +
      (SELECT count(*) FROM product_copy) +
      (SELECT count(*) FROM product_filter_colors)
  ")"
  if [[ "$WAREHOUSE_ROWS" != "0" ]]; then
    echo "Warehouse initialization skipped: existing catalog or stock data was found."
  else
    DATABASE_URL="$DATABASE_URL" node "$APP_DIR/deploy/yandex-cloud/seed-warehouse.mjs" --approved-inventory-sync --dry-run
    DATABASE_URL="$DATABASE_URL" node "$APP_DIR/deploy/yandex-cloud/seed-warehouse.mjs" --approved-inventory-sync
  fi
else
  echo "Warehouse seeding skipped; prices, catalog fields, and stock will not be imported or overwritten."
fi

chown -R altamo:altamo "$APP_DIR"
chmod 600 "$ENV_FILE"
chmod 700 "$DEPLOY_KEY_DIR"
chmod 600 "$DEPLOY_KEY"
chmod 644 "${DEPLOY_KEY}.pub"
chmod +x "$APP_DIR/deploy/yandex-cloud/backup-postgres.sh" "$APP_DIR/deploy/yandex-cloud/sync-catalog.sh" "$APP_DIR/deploy/yandex-cloud/install.sh"

STEP="systemd-nginx-and-autosync"
echo "[9/10] Configuring systemd service, auto-sync timer (5 min), Nginx, HTTPS, and backups..."
cp "$APP_DIR/deploy/yandex-cloud/altamo-api.service" /etc/systemd/system/altamo-api.service
cp "$APP_DIR/deploy/yandex-cloud/altamo-sync.service" /etc/systemd/system/altamo-sync.service
cp "$APP_DIR/deploy/yandex-cloud/altamo-sync.timer" /etc/systemd/system/altamo-sync.timer
systemctl daemon-reload
systemctl enable altamo-api
systemctl restart altamo-api
systemctl enable --now altamo-sync.timer

cp "$APP_DIR/deploy/yandex-cloud/nginx-api.altamo.store.conf" /etc/nginx/sites-available/api.altamo.store
ln -sf /etc/nginx/sites-available/api.altamo.store /etc/nginx/sites-enabled/api.altamo.store
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx
systemctl reload nginx

RESOLVED_IP="$(dig +short "$API_DOMAIN" A | tail -n1 || true)"
if [[ "$RESOLVED_IP" == "$EXPECTED_IP" ]]; then
  echo "DNS verified ($API_DOMAIN -> $RESOLVED_IP). Issuing/renewing HTTPS certificate..."
  certbot --nginx -d "$API_DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect || \
    echo "NOTE: Certbot could not issue certificate yet. Re-run later: sudo certbot --nginx -d $API_DOMAIN"
else
  echo "NOTE: DNS for $API_DOMAIN currently resolves to '${RESOLVED_IP:-none}' (expected $EXPECTED_IP)."
  echo "After adding A-record $API_DOMAIN -> $EXPECTED_IP, enable HTTPS with:"
  echo "  sudo certbot --nginx -d $API_DOMAIN"
fi

if [[ -n "${YC_BACKUP_BUCKET:-}" && -n "${YC_BACKUP_ACCESS_KEY_ID:-}" && -n "${YC_BACKUP_SECRET_ACCESS_KEY:-}" ]]; then
  cat > /etc/cron.d/altamo-pg-backup <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
0 0 * * * root /opt/altamo/deploy/yandex-cloud/backup-postgres.sh >> /var/log/altamo-backup.log 2>&1
EOF
  chmod 644 /etc/cron.d/altamo-pg-backup
  echo "Daily encrypted backup scheduled (03:00 MSK -> s3://${YC_BACKUP_BUCKET}/postgres/)."
else
  echo "NOTE: Backup bucket not set yet. Add YC_BACKUP_* in $ENV_FILE later to enable Object Storage backups."
fi

STEP="self-test"
echo "[10/10] Running local API self-tests..."
sleep 2
curl -fsS http://127.0.0.1:8080/api/healthz
echo ""
curl -fsS http://127.0.0.1:8080/api/storefront/readiness
echo ""
curl -fsS -X POST http://127.0.0.1:8080/api/storefront/quote \
  -H "Content-Type: application/json" \
  -d '{"items":[{"productId":"68","quantity":1}]}'
echo ""
PII_STATUS="$(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:8080/api/storefront/photo-requests -H 'Content-Type: application/json' -d '{}')"
echo "PII collection gate HTTP status (expected 503): ${PII_STATUS}"

trap - ERR
echo ""
echo "============================================================"
echo "SUCCESS: ALTAMO Russian API is running + auto-sync enabled!"
echo "  PII collection: DISABLED (ENABLE_PII_COLLECTION=false)"
echo "  Auto-sync: every 5 minutes via read-only GitHub Deploy Key"
echo ""
echo "ONE-TIME ACTION FOR AUTOMATIC SYNC:"
echo "Add this PUBLIC key in GitHub -> alinatamoyan25-cloud/altmo -> Settings -> Deploy keys"
echo "(leave 'Allow write access' UNCHECKED = read-only):"
echo ""
printf 'DEPLOY_KEY_PUBLIC='
cat "${DEPLOY_KEY}.pub"
echo "============================================================"
