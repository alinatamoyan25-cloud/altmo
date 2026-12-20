#!/usr/bin/env bash
# Hardens the Russian Yandex Cloud VM (altamo-api) before connecting live Robokassa passwords:
#
# 1. Creates a complete pre-hardening rollback snapshot + one-command recovery script
#    (/usr/local/libexec/altamo/rollback-hardening.sh) AND automatically rolls back on any error.
# 2. Separates auto-deploy, API server, and live payment secrets into 3 isolated system users:
#    - `altamo-deploy` (auto-sync & build): NOT in group `altamo`, NOT in `altamo-pay`, NOT root.
#      Cannot read /opt/altamo/.env, /etc/altamo/robokassa-live.env, signer socket, or 169.254.169.254.
#    - `altamo` (Express API server): runs auto-updated API code, reads /opt/altamo/.env,
#      CANNOT read /etc/altamo/robokassa-live.env, CANNOT reach 169.254.169.254.
#      Calls immutable local Unix socket /run/altamo-pay/signer.sock for live signing/verification only.
#    - `altamo-pay` (isolated immutable signer daemon in /usr/local/libexec/altamo/robokassa-signer.mjs):
#      ONLY user able to read /etc/altamo/robokassa-live.env (root:altamo-pay 0640); cannot reach 169.254.169.254.
# 3. Moves ALL privileged/runner scripts outside Git-synced /opt/altamo into root-owned /usr/local/libexec/altamo/.
# 4. Preserves 100% of Replit Agent's catalog/site/photo/price publishing workflow via GitHub `prod-ru` + Object Storage.
# 5. Does NOT delete any existing keys, does NOT connect live passwords, does NOT enable live payments or PII.

set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash $0"
  exit 1
fi

APP_DIR="${APP_DIR:-/opt/altamo}"
ENV_FILE="${ENV_FILE:-/opt/altamo/.env}"
LIBEXEC_DIR="/usr/local/libexec/altamo"
ETC_ALTAMO="/etc/altamo"
ETC_DEPLOY="/etc/altamo-deploy"
WEB_ROOT="/var/www/altamo.store"
BACKUP_ROOT="/var/backups/altamo"
TS="$(date -u +%Y%m%d-%H%M%S)"
ROLLBACK_DIR="${BACKUP_ROOT}/pre-hardening-${TS}"
MARKER_FILE="${ETC_ALTAMO}/.hardening-v2-installed"

echo "[0/8] Creating pre-hardening rollback snapshot in ${ROLLBACK_DIR}..."
install -d -m 0755 -o root -g root "$LIBEXEC_DIR"
install -d -m 0700 -o root -g root "$BACKUP_ROOT"
install -d -m 0700 -o root -g root "${ROLLBACK_DIR}/systemd"

for unit in altamo-api.service altamo-sync.service altamo-lockbox-sync.service altamo-metadata-guard.service altamo-robokassa-signer.service; do
  if [[ -f "/etc/systemd/system/${unit}" ]]; then
    cp -a "/etc/systemd/system/${unit}" "${ROLLBACK_DIR}/systemd/${unit}"
  fi
done
if [[ -f /etc/sudoers.d/altamo-deploy ]]; then
  cp -a /etc/sudoers.d/altamo-deploy "${ROLLBACK_DIR}/sudoers-altamo-deploy"
fi
if [[ -f "$ENV_FILE" ]]; then
  DATABASE_URL_SNAP="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true)"
  if [[ -n "$DATABASE_URL_SNAP" ]]; then
    pg_dump --format=plain --no-owner --no-privileges "$DATABASE_URL_SNAP" | gzip -9 > "${ROLLBACK_DIR}/db-pre-hardening.sql.gz"
    chmod 600 "${ROLLBACK_DIR}/db-pre-hardening.sql.gz"
  fi
fi

cat > "${LIBEXEC_DIR}/rollback-hardening.sh" <<EOF
#!/usr/bin/env bash
# Restores pre-hardening systemd units, removes metadata-guard iptables rules,
# restores /opt/altamo ownership to altamo:altamo, and restarts altamo-api.
set -euo pipefail
if [[ \$EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash \$0"
  exit 1
fi
ROLLBACK_DIR="\${1:-${ROLLBACK_DIR}}"
echo "[rollback] Restoring pre-hardening state from \${ROLLBACK_DIR}..."
systemctl stop altamo-robokassa-signer.service 2>/dev/null || true
systemctl disable altamo-robokassa-signer.service 2>/dev/null || true
systemctl stop altamo-metadata-guard.service 2>/dev/null || true
systemctl disable altamo-metadata-guard.service 2>/dev/null || true
for u in altamo-deploy altamo altamo-pay; do
  if id -u "\$u" >/dev/null 2>&1; then
    while iptables -C OUTPUT -m owner --uid-owner "\$u" -d 169.254.169.254 -j REJECT 2>/dev/null; do
      iptables -D OUTPUT -m owner --uid-owner "\$u" -d 169.254.169.254 -j REJECT || break
    done
  fi
done
rm -f /etc/systemd/system/altamo-metadata-guard.service /etc/systemd/system/altamo-robokassa-signer.service /etc/sudoers.d/altamo-deploy "${MARKER_FILE}"
for unit in altamo-api.service altamo-sync.service altamo-lockbox-sync.service; do
  if [[ -f "\${ROLLBACK_DIR}/systemd/\${unit}" ]]; then
    cp -a "\${ROLLBACK_DIR}/systemd/\${unit}" "/etc/systemd/system/\${unit}"
  fi
done
chown -R altamo:altamo "${APP_DIR}"
[[ -f "${ENV_FILE}" ]] && chmod 600 "${ENV_FILE}"
systemctl daemon-reload
systemctl restart altamo-api.service
for _i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null
echo "[rollback] OK: Pre-hardening configuration restored and altamo-api is healthy."
EOF
chown root:root "${LIBEXEC_DIR}/rollback-hardening.sh"
chmod 0750 "${LIBEXEC_DIR}/rollback-hardening.sh"
cp -a "${LIBEXEC_DIR}/rollback-hardening.sh" "${ROLLBACK_DIR}/rollback-hardening.sh"

rollback_on_error() {
  echo "ERROR during hardening! Automatically restoring pre-hardening state from ${ROLLBACK_DIR}..."
  bash "${LIBEXEC_DIR}/rollback-hardening.sh" "${ROLLBACK_DIR}" || true
  exit 1
}
trap rollback_on_error ERR

echo "[1/8] Creating isolated unprivileged system users altamo-deploy and altamo-pay..."
if ! id -u altamo-deploy >/dev/null 2>&1; then
  useradd --system --create-home --home-dir /var/lib/altamo-deploy --shell /usr/sbin/nologin altamo-deploy
fi
if ! id -u altamo-pay >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin altamo-pay
fi
# Strictly isolate group memberships
gpasswd -d altamo-deploy altamo >/dev/null 2>&1 || true
gpasswd -d altamo-deploy altamo-pay >/dev/null 2>&1 || true
gpasswd -d altamo-deploy sudo >/dev/null 2>&1 || true
gpasswd -d altamo altamo-pay >/dev/null 2>&1 || true
gpasswd -d altamo altamo-deploy >/dev/null 2>&1 || true
gpasswd -d altamo-pay altamo >/dev/null 2>&1 || true
gpasswd -d altamo-pay altamo-deploy >/dev/null 2>&1 || true
gpasswd -d altamo-pay sudo >/dev/null 2>&1 || true

echo "[2/8] Preparing isolated directories and non-secret build config..."
install -d -m 0750 -o root -g altamo-pay "$ETC_ALTAMO"
install -d -m 0750 -o altamo-deploy -g altamo-deploy "$ETC_DEPLOY"
install -d -m 0755 -o altamo-deploy -g www-data /var/www
if [[ -d "$WEB_ROOT" ]]; then
  chown -R altamo-deploy:www-data "$WEB_ROOT"
fi

# Isolate live Robokassa env placeholder (root:altamo-pay 0640 — unreadable by BOTH altamo-deploy AND altamo!)
if [[ ! -f "${ETC_ALTAMO}/robokassa-live.env" ]]; then
  install -m 0640 -o root -g altamo-pay /dev/null "${ETC_ALTAMO}/robokassa-live.env"
else
  chown root:altamo-pay "${ETC_ALTAMO}/robokassa-live.env"
  chmod 0640 "${ETC_ALTAMO}/robokassa-live.env"
fi

# Protect main .env so altamo-deploy and altamo-pay CANNOT read it (root:altamo 0640)
if [[ -f "$ENV_FILE" ]]; then
  chown root:altamo "$ENV_FILE"
  chmod 0640 "$ENV_FILE"
fi

# Copy read-only GitHub deploy key for altamo-deploy
if [[ -f "${APP_DIR}/.ssh/deploy_key" ]]; then
  install -m 0600 -o altamo-deploy -g altamo-deploy "${APP_DIR}/.ssh/deploy_key" "${ETC_DEPLOY}/deploy_key"
fi

# Extract ONLY non-secret public storefront build variables for altamo-deploy
LEGAL_APPROVED="$(grep -E '^ALTAMO_LEGAL_DOCUMENTS_APPROVED=' "$ENV_FILE" 2>/dev/null | tail -n1 | cut -d= -f2- || echo "false")"
LEGAL_APPROVED="${LEGAL_APPROVED:-false}"
cat > "${ETC_DEPLOY}/build.env" <<EOF
# Public storefront build parameters ONLY — ZERO secrets or passwords.
APP_DIR=${APP_DIR}
SYNC_BRANCH=prod-ru
ALTAMO_SYNC_STOREFRONT=true
ALTAMO_YC_ASSETS_BUCKET=altamo-assets-ru-2026
VITE_API_BASE_URL=https://api.altamo.store
VITE_CANONICAL_HOST=altamo.store
ALTAMO_LEGAL_DOCUMENTS_APPROVED=${LEGAL_APPROVED}
EOF
chown root:altamo-deploy "${ETC_DEPLOY}/build.env"
chmod 0640 "${ETC_DEPLOY}/build.env"

echo "[3/8] Installing immutable root-owned runner & signer scripts in ${LIBEXEC_DIR}..."
install -m 0750 -o root -g root "${APP_DIR}/deploy/yandex-cloud/sync-lockbox-robokassa.mjs" "${LIBEXEC_DIR}/sync-lockbox-robokassa.mjs"
install -m 0750 -o root -g altamo-pay "${APP_DIR}/deploy/yandex-cloud/robokassa-signer.mjs" "${LIBEXEC_DIR}/robokassa-signer.mjs"
install -m 0750 -o root -g altamo-deploy "${APP_DIR}/deploy/yandex-cloud/pull-assets-from-yc.mjs" "${LIBEXEC_DIR}/pull-assets-from-yc.mjs"

cat > "${LIBEXEC_DIR}/pre-sync-backup.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
ENV_FILE="/opt/altamo/.env"
BACKUP_DIR="/var/backups/altamo"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
TS="$(date -u +%Y%m%d-%H%M%S)"
PRE_BACKUP="${BACKUP_DIR}/pre-sync-${TS}.sql.gz"
pg_dump --format=plain --no-owner --no-privileges "$DATABASE_URL" | gzip -9 > "$PRE_BACKUP"
chmod 600 "$PRE_BACKUP"
ls -1t "${BACKUP_DIR}"/pre-sync-*.sql.gz 2>/dev/null | tail -n +11 | xargs -r rm -f
echo "[pre-sync-backup] OK: ${PRE_BACKUP}"
EOF
chown root:root "${LIBEXEC_DIR}/pre-sync-backup.sh"
chmod 0750 "${LIBEXEC_DIR}/pre-sync-backup.sh"

cat > "${LIBEXEC_DIR}/reload-altamo-api.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
# Enforce secret file isolation before restarting altamo-api (never touches altamo-robokassa-signer)
chown root:altamo /opt/altamo/.env
chmod 0640 /opt/altamo/.env
if [[ -f /etc/altamo/robokassa-live.env ]]; then
  chown root:altamo-pay /etc/altamo/robokassa-live.env
  chmod 0640 /etc/altamo/robokassa-live.env
fi
if [[ -f /etc/altamo/lockbox-live.conf ]]; then
  chown root:root /etc/altamo/lockbox-live.conf
  chmod 0600 /etc/altamo/lockbox-live.conf
fi
systemctl restart altamo-api
for _i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null
curl -fsS http://127.0.0.1:8080/api/storefront/readiness >/dev/null
echo "[reload-altamo-api] OK: altamo-api restarted and healthy."
EOF
chown root:root "${LIBEXEC_DIR}/reload-altamo-api.sh"
chmod 0750 "${LIBEXEC_DIR}/reload-altamo-api.sh"

cat > "${LIBEXEC_DIR}/sync-catalog-unprivileged.sh" <<'EOF'
#!/usr/bin/env bash
# Unprivileged auto-sync runner (runs as User=altamo-deploy, NEVER as root).
# Cannot read /opt/altamo/.env, /etc/altamo/robokassa-live.env, signer socket, or 169.254.169.254.
set -euo pipefail

if [[ "$(id -un)" != "altamo-deploy" ]]; then
  echo "ERROR: Must run as altamo-deploy."
  exit 1
fi

set -a
# shellcheck disable=SC1091
source /etc/altamo-deploy/build.env
set +a

APP_DIR="${APP_DIR:-/opt/altamo}"
DEPLOY_KEY="/etc/altamo-deploy/deploy_key"
LOCK_FILE="/tmp/altamo-deploy-sync.lock"
SYNC_BRANCH="${SYNC_BRANCH:-prod-ru}"
AUTO_MODE=false
[[ "${1:-}" == "--auto" ]] && AUTO_MODE=true

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "Sync already running; skipping."
  exit 0
fi

export GIT_SSH_COMMAND="ssh -i ${DEPLOY_KEY} -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o BatchMode=yes"

if ! git -C "$APP_DIR" fetch --quiet origin "$SYNC_BRANCH"; then
  if [[ "$AUTO_MODE" == true ]]; then
    echo "WARN: Could not fetch origin/${SYNC_BRANCH}. Will retry on next tick."
    exit 0
  fi
  echo "ERROR: Could not fetch origin/${SYNC_BRANCH}."
  exit 1
fi

PREV_COMMIT="$(git -C "$APP_DIR" rev-parse HEAD)"
REMOTE_COMMIT="$(git -C "$APP_DIR" rev-parse "origin/${SYNC_BRANCH}")"

if [[ "$AUTO_MODE" == true && "$PREV_COMMIT" == "$REMOTE_COMMIT" ]]; then
  exit 0
fi

echo "[1/4] Taking pre-sync PostgreSQL snapshot via isolated root helper..."
sudo -n /usr/local/libexec/altamo/pre-sync-backup.sh

rollback() {
  echo "ERROR during sync. Rolling back code to ${PREV_COMMIT:0:8}..."
  git -C "$APP_DIR" reset --hard "$PREV_COMMIT" || true
  pnpm --dir "$APP_DIR" --filter @workspace/api-server run build || true
  sudo -n /usr/local/libexec/altamo/reload-altamo-api.sh || true
  exit 1
}
trap rollback ERR

echo "[2/4] Updating code to origin/${SYNC_BRANCH} (${REMOTE_COMMIT:0:8})..."
git -C "$APP_DIR" sparse-checkout disable >/dev/null 2>&1 || true
git -C "$APP_DIR" checkout -f -B "$SYNC_BRANCH" "origin/${SYNC_BRANCH}" --quiet

echo "[3/4] Installing dependencies & building api-server and storefront..."
pnpm --dir "$APP_DIR" install --prod=false --frozen-lockfile --filter @workspace/api-server... --filter @workspace/db... --filter @workspace/altamo...
pnpm --dir "$APP_DIR" --filter @workspace/api-server run build

if [[ "${ALTAMO_SYNC_STOREFRONT:-true}" == "true" ]]; then
  APP_DIR="$APP_DIR" node /usr/local/libexec/altamo/pull-assets-from-yc.mjs
  PORT=5000 \
  BASE_PATH=/ \
  NODE_ENV=production \
  VITE_API_BASE_URL="${VITE_API_BASE_URL:-https://api.altamo.store}" \
  VITE_CANONICAL_HOST="${VITE_CANONICAL_HOST:-altamo.store}" \
  VITE_LEGAL_DOCUMENTS_APPROVED="${ALTAMO_LEGAL_DOCUMENTS_APPROVED:-false}" \
  pnpm --dir "$APP_DIR" --filter @workspace/altamo run build

  WEB_ROOT="/var/www/altamo.store"
  WEB_STAGE="/var/www/altamo.store.next"
  rm -rf "$WEB_STAGE"
  mv "$APP_DIR/artifacts/altamo/dist/public" "$WEB_STAGE"
  chmod -R a+rX "$WEB_STAGE"
  rm -rf "${WEB_ROOT}.prev"
  if [[ -d "$WEB_ROOT" ]]; then
    mv "$WEB_ROOT" "${WEB_ROOT}.prev"
  fi
  mv "$WEB_STAGE" "$WEB_ROOT"
  rm -rf "${WEB_ROOT}.prev"
fi

echo "[4/4] Reloading altamo-api via isolated root helper..."
sudo -n /usr/local/libexec/altamo/reload-altamo-api.sh

trap - ERR
echo "OK: Unprivileged sync completed (${REMOTE_COMMIT:0:8})."
EOF
chown root:altamo-deploy "${LIBEXEC_DIR}/sync-catalog-unprivileged.sh"
chmod 0750 "${LIBEXEC_DIR}/sync-catalog-unprivileged.sh"

echo "[4/8] Adjusting /opt/altamo code ownership so altamo-deploy can build while secrets stay isolated..."
chown -R altamo-deploy:altamo "$APP_DIR"
chmod 0750 "$APP_DIR"
chown root:altamo "$ENV_FILE"
chmod 0640 "$ENV_FILE"
if [[ -d "${APP_DIR}/.ssh" ]]; then
  chown -R root:root "${APP_DIR}/.ssh"
  chmod 0700 "${APP_DIR}/.ssh"
fi
git config --system --add safe.directory "$APP_DIR" >/dev/null 2>&1 || true

echo "[5/8] Configuring narrow sudoers rules for altamo-deploy..."
cat > /etc/sudoers.d/altamo-deploy <<'EOF'
Defaults:altamo-deploy !requiretty
altamo-deploy ALL=(root) NOPASSWD: /usr/local/libexec/altamo/pre-sync-backup.sh, /usr/local/libexec/altamo/reload-altamo-api.sh
EOF
chmod 0440 /etc/sudoers.d/altamo-deploy
visudo -cf /etc/sudoers.d/altamo-deploy

echo "[6/8] Installing metadata-guard (blocks altamo-deploy, altamo, and altamo-pay from 169.254.169.254)..."
cat > /etc/systemd/system/altamo-metadata-guard.service <<'EOF'
[Unit]
Description=Block non-root ALTAMO users from VM metadata token endpoint (169.254.169.254)
After=network-pre.target
Before=altamo-sync.service altamo-api.service altamo-robokassa-signer.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'for u in altamo-deploy altamo altamo-pay; do iptables -C OUTPUT -m owner --uid-owner "$u" -d 169.254.169.254 -j REJECT 2>/dev/null || iptables -I OUTPUT -m owner --uid-owner "$u" -d 169.254.169.254 -j REJECT; done'

[Install]
WantedBy=multi-user.target
EOF

echo "[7/8] Installing hardened systemd units (altamo-robokassa-signer, altamo-api, altamo-sync, altamo-lockbox-sync)..."
cat > /etc/systemd/system/altamo-sync.service <<'EOF'
[Unit]
Description=ALTAMO Automatic Unprivileged Catalog & Storefront Sync from GitHub
After=network-online.target postgresql.service altamo-metadata-guard.service
Wants=network-online.target altamo-metadata-guard.service

[Service]
Type=oneshot
User=altamo-deploy
Group=altamo-deploy
ExecStart=/usr/local/libexec/altamo/sync-catalog-unprivileged.sh --auto
Nice=10
IOSchedulingClass=idle
EOF

install -m 0644 -o root -g root "${APP_DIR}/deploy/yandex-cloud/altamo-robokassa-signer.service" /etc/systemd/system/altamo-robokassa-signer.service
install -m 0644 -o root -g root "${APP_DIR}/deploy/yandex-cloud/altamo-api.service" /etc/systemd/system/altamo-api.service
install -m 0644 -o root -g root "${APP_DIR}/deploy/yandex-cloud/altamo-lockbox-sync.service" /etc/systemd/system/altamo-lockbox-sync.service

systemctl daemon-reload
systemctl enable --now altamo-metadata-guard.service
systemctl enable --now altamo-robokassa-signer.service
systemctl restart altamo-robokassa-signer.service
systemctl restart altamo-api.service

for _i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "[8/8] Running 6-point isolation and health self-checks..."
# 1. altamo-deploy CANNOT read /opt/altamo/.env
if su -s /bin/bash altamo-deploy -c 'cat /opt/altamo/.env >/dev/null 2>&1'; then
  echo "FAIL: altamo-deploy can still read /opt/altamo/.env!"
  exit 1
fi
# 2. altamo-deploy CANNOT read /etc/altamo/robokassa-live.env
if su -s /bin/bash altamo-deploy -c 'cat /etc/altamo/robokassa-live.env >/dev/null 2>&1'; then
  echo "FAIL: altamo-deploy can still read /etc/altamo/robokassa-live.env!"
  exit 1
fi
# 3. altamo (the API server!) CANNOT read /etc/altamo/robokassa-live.env
if su -s /bin/bash altamo -c 'cat /etc/altamo/robokassa-live.env >/dev/null 2>&1'; then
  echo "FAIL: altamo API user can still read /etc/altamo/robokassa-live.env!"
  exit 1
fi
# 4. NONE of altamo-deploy, altamo, altamo-pay can reach VM metadata 169.254.169.254
for u in altamo-deploy altamo altamo-pay; do
  if su -s /bin/bash "$u" -c 'curl -fsS --max-time 2 -H "Metadata-Flavor: Google" http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token >/dev/null 2>&1'; then
    echo "FAIL: user ${u} can still reach VM metadata endpoint 169.254.169.254!"
    exit 1
  fi
done
# 5. altamo-deploy CANNOT connect to signer socket, while altamo CAN query /health
if su -s /bin/bash altamo-deploy -c 'curl -fsS --unix-socket /run/altamo-pay/signer.sock http://localhost/health >/dev/null 2>&1'; then
  echo "FAIL: altamo-deploy can connect to /run/altamo-pay/signer.sock!"
  exit 1
fi
su -s /bin/bash altamo -c 'curl -fsS --unix-socket /run/altamo-pay/signer.sock http://localhost/health >/dev/null'
# 6. altamo-deploy runs unprivileged auto-sync cleanly, and altamo-api is healthy with isolated signer
su -s /bin/bash altamo-deploy -c '/usr/local/libexec/altamo/sync-catalog-unprivileged.sh --auto'
curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null
READINESS_JSON="$(curl -fsS http://127.0.0.1:8080/api/storefront/readiness)"
echo "$READINESS_JSON" | grep -q '"robokassaSignerIsolated":true'

trap - ERR
printf 'installed_at=%s\nrollback_dir=%s\n' "$TS" "$ROLLBACK_DIR" > "$MARKER_FILE"
chown root:root "$MARKER_FILE"
chmod 0644 "$MARKER_FILE"

echo "OK: Live-secret isolation v2 verified. Rollback snapshot saved at ${ROLLBACK_DIR}."
