#!/usr/bin/env bash
# One-time safe repair for altamo-sync.service on altamo-api (153.51.190.6).
# Preserves ALL live-secret isolation barriers (altamo-deploy / altamo / altamo-pay / 169.254.169.254).
# Run once by a sysadmin/developer with sudo over OS Login SSH:
#   sudo bash repair-altamo-sync.sh

set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash $0"
  exit 1
fi

APP_DIR="/opt/altamo"
LIBEXEC_DIR="/usr/local/libexec/altamo"
BACKUP_DIR="/var/backups/altamo/repair-sync-$(date -u +%Y%m%d-%H%M%S)"

echo "=== [1/6] Previous altamo-sync.service journal (last 25 lines) ==="
journalctl -u altamo-sync.service -n 25 --no-pager || true

echo "=== [2/6] Taking pre-repair backup in ${BACKUP_DIR} ==="
install -d -m 0700 -o root -g root "$BACKUP_DIR"
cp -a "${LIBEXEC_DIR}/sync-catalog-unprivileged.sh" "${BACKUP_DIR}/" 2>/dev/null || true
cp -a /etc/systemd/system/altamo-sync.service "${BACKUP_DIR}/" 2>/dev/null || true
if [[ -f "${LIBEXEC_DIR}/pre-sync-backup.sh" ]]; then
  bash "${LIBEXEC_DIR}/pre-sync-backup.sh"
fi

echo "=== [3/6] Fixing runtime environment for unprivileged user altamo-deploy ==="
# Resolve exact binary directories for node and pnpm so systemd finds them cleanly
NODE_BIN="$(command -v node || echo /usr/bin/node)"
PNPM_BIN="$(command -v pnpm || find /usr/local/bin /usr/bin /root/.local/share/pnpm -maxdepth 2 -name pnpm 2>/dev/null | head -n1 || true)"
if [[ -z "$PNPM_BIN" ]]; then
  echo "ERROR: pnpm binary not found on VM."
  exit 1
fi
# If pnpm was installed under /root (inaccessible to altamo-deploy), expose a global copy in /usr/local/bin/pnpm
if [[ "$PNPM_BIN" == /root/* ]]; then
  install -m 0755 -o root -g root "$PNPM_BIN" /usr/local/bin/pnpm
  PNPM_BIN="/usr/local/bin/pnpm"
fi
SYNC_PATH="$(dirname "$NODE_BIN"):$(dirname "$PNPM_BIN"):/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
echo "Resolved node=${NODE_BIN} pnpm=${PNPM_BIN}"

# Ensure altamo-deploy home, .ssh/known_hosts, pnpm cache, and /opt/altamo ownership are clean
install -d -m 0750 -o altamo-deploy -g altamo-deploy /var/lib/altamo-deploy
install -d -m 0700 -o altamo-deploy -g altamo-deploy /var/lib/altamo-deploy/.ssh
ssh-keyscan -t ed25519,rsa github.com > /var/lib/altamo-deploy/.ssh/known_hosts 2>/dev/null || true
chown altamo-deploy:altamo-deploy /var/lib/altamo-deploy/.ssh/known_hosts
chmod 0644 /var/lib/altamo-deploy/.ssh/known_hosts

# Remove any stale lock file from a previous user/run
rm -f /tmp/altamo-deploy-sync.lock

# Fix /opt/altamo ownership while preserving secret isolation (.env and .ssh stay root-owned)
chown -R altamo-deploy:altamo "$APP_DIR"
chmod 0750 "$APP_DIR"
chown root:altamo "${APP_DIR}/.env"
chmod 0640 "${APP_DIR}/.env"
if [[ -d "${APP_DIR}/.ssh" ]]; then
  chown -R root:root "${APP_DIR}/.ssh"
  chmod 0700 "${APP_DIR}/.ssh"
fi
install -d -m 0755 -o altamo-deploy -g www-data /var/www
[[ -d /var/www/altamo.store ]] && chown -R altamo-deploy:www-data /var/www/altamo.store

# Ensure systemd unit sets explicit HOME and PATH for altamo-deploy
cat > /etc/systemd/system/altamo-sync.service <<EOF
[Unit]
Description=ALTAMO Automatic Unprivileged Catalog & Storefront Sync from GitHub
After=network-online.target postgresql.service altamo-metadata-guard.service
Wants=network-online.target altamo-metadata-guard.service

[Service]
Type=oneshot
User=altamo-deploy
Group=altamo-deploy
Environment=HOME=/var/lib/altamo-deploy
Environment=PATH=${SYNC_PATH}
ExecStart=/usr/local/libexec/altamo/sync-catalog-unprivileged.sh --auto
Nice=10
IOSchedulingClass=idle
EOF

systemctl daemon-reload
systemctl enable --now altamo-sync.timer

echo "=== [4/6] Running altamo-sync.service to deploy latest origin/prod-ru ==="
systemctl start altamo-sync.service
journalctl -u altamo-sync.service -n 20 --no-pager

echo "=== [5/6] Running second pass of altamo-sync.service to confirm repeatable auto-sync ==="
systemctl start altamo-sync.service
systemctl is-active altamo-sync.timer

echo "=== [6/6] Verifying secret isolation & live storefront ==="
if su -s /bin/bash altamo-deploy -c 'cat /opt/altamo/.env >/dev/null 2>&1'; then
  echo "FAIL: altamo-deploy can read /opt/altamo/.env"; exit 1
fi
if su -s /bin/bash altamo-deploy -c 'cat /etc/altamo/robokassa-live.env >/dev/null 2>&1'; then
  echo "FAIL: altamo-deploy can read robokassa-live.env"; exit 1
fi
if su -s /bin/bash altamo -c 'cat /etc/altamo/robokassa-live.env >/dev/null 2>&1'; then
  echo "FAIL: altamo can read robokassa-live.env"; exit 1
fi
if su -s /bin/bash altamo-deploy -c 'curl -fsS --max-time 2 -H "Metadata-Flavor: Google" http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token >/dev/null 2>&1'; then
  echo "FAIL: altamo-deploy can reach metadata"; exit 1
fi
curl -fsS http://127.0.0.1:8080/api/storefront/readiness | grep -q '"robokassaSignerIsolated":true'
echo "Deployed commit: $(git -C "$APP_DIR" rev-parse --short HEAD)"
echo "Deployed bundle: $(grep -o 'assets/index-[^"]*' /var/www/altamo.store/index.html | head -n1)"
echo "OK: Auto-sync repaired, latest prod-ru deployed, and all isolation checks passed."
