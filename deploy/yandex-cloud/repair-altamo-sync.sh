#!/usr/bin/env bash
# One-time safe repair for altamo-sync.service on altamo-api (153.51.190.6).
# Root cause fixed: /opt/altamo/node_modules was previously linked against root's pnpm store,
# causing unprivileged `altamo-deploy` to fail with pnpm store mismatch.
# Preserves ALL live-secret isolation barriers (altamo-deploy / altamo / altamo-pay / 169.254.169.254).

set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash $0"
  exit 1
fi

APP_DIR="/opt/altamo"
LIBEXEC_DIR="/usr/local/libexec/altamo"
BACKUP_DIR="/var/backups/altamo/repair-sync-$(date -u +%Y%m%d-%H%M%S)"

echo "=== [1/6] Waiting for PostgreSQL and network to be ready after boot ==="
for _i in $(seq 1 40); do
  if systemctl is-active --quiet postgresql.service && pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
pg_isready -h 127.0.0.1 -p 5432

echo "=== [2/6] Taking pre-repair backup in ${BACKUP_DIR} ==="
install -d -m 0700 -o root -g root "$BACKUP_DIR"
cp -a "${LIBEXEC_DIR}/sync-catalog-unprivileged.sh" "${BACKUP_DIR}/" 2>/dev/null || true
cp -a /etc/systemd/system/altamo-sync.service "${BACKUP_DIR}/" 2>/dev/null || true
if [[ -d /etc/systemd/system/altamo-sync.service.d ]]; then
  cp -a /etc/systemd/system/altamo-sync.service.d "${BACKUP_DIR}/"
fi
if [[ -f "${LIBEXEC_DIR}/pre-sync-backup.sh" ]]; then
  bash "${LIBEXEC_DIR}/pre-sync-backup.sh"
fi

echo "=== [3/6] Fixing pnpm store ownership & runtime environment for altamo-deploy ==="
NODE_BIN="$(command -v node || echo /usr/bin/node)"
PNPM_BIN="$(command -v pnpm || true)"
if [[ -z "$PNPM_BIN" ]]; then
  echo "ERROR: pnpm binary not found on VM."
  exit 1
fi
SYNC_PATH="$(dirname "$NODE_BIN"):$(dirname "$PNPM_BIN"):/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
echo "Resolved node=${NODE_BIN} pnpm=${PNPM_BIN}"

install -d -m 0750 -o altamo-deploy -g altamo-deploy /var/lib/altamo-deploy

# Reassert secret boundaries before touching node_modules
chown root:altamo "${APP_DIR}/.env"
chmod 0640 "${APP_DIR}/.env"
if [[ -d "${APP_DIR}/.ssh" ]]; then
  chown root:root "${APP_DIR}/.ssh"
  chmod 0700 "${APP_DIR}/.ssh"
fi

# Add clean systemd drop-in with explicit HOME, PATH, and non-interactive pnpm build approval for altamo-deploy
install -d -m 0755 -o root -g root /etc/systemd/system/altamo-sync.service.d
cat > /etc/systemd/system/altamo-sync.service.d/10-runtime-environment.conf <<EOF
[Service]
Environment=HOME=/var/lib/altamo-deploy
Environment=PATH=${SYNC_PATH}
Environment=npm_config_strict_dep_builds=false
Environment=pnpm_config_strict_dep_builds=false
EOF

systemctl daemon-reload
systemctl enable --now altamo-sync.timer

# Remove stale root-linked node_modules so altamo-deploy links cleanly to its own pnpm store
echo "Removing stale root-linked node_modules..."
rm -rf "${APP_DIR}/node_modules" "${APP_DIR}"/artifacts/*/node_modules "${APP_DIR}"/lib/*/node_modules
rm -f /tmp/altamo-deploy-sync.lock

echo "Reinstalling workspace dependencies cleanly as altamo-deploy..."
su -s /bin/bash altamo-deploy -c "HOME=/var/lib/altamo-deploy PATH='${SYNC_PATH}' npm_config_strict_dep_builds=false pnpm_config_strict_dep_builds=false pnpm --dir '${APP_DIR}' install --prod=false --frozen-lockfile --filter @workspace/api-server... --filter @workspace/db... --filter @workspace/altamo..."

echo "=== [4/6] Running altamo-sync.service (1st pass: deploy latest origin/prod-ru) ==="
systemctl start altamo-sync.service
journalctl -u altamo-sync.service -n 25 --no-pager

echo "=== [5/6] Running altamo-sync.service (2nd pass: confirm repeatable auto-sync) ==="
systemctl start altamo-sync.service
systemctl is-active --quiet altamo-sync.timer

echo "=== [6/6] Verifying secret isolation & deployed storefront ==="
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
if su -s /bin/bash altamo-deploy -c 'curl -fsS --unix-socket /run/altamo-pay/signer.sock http://localhost/health >/dev/null 2>&1'; then
  echo "FAIL: altamo-deploy can reach signer socket"; exit 1
fi
curl -fsS http://127.0.0.1:8080/api/storefront/readiness | grep -q '"robokassaSignerIsolated":true'
DEPLOYED_COMMIT="$(git -C "$APP_DIR" rev-parse --short HEAD)"
DEPLOYED_BUNDLE="$(grep -o 'assets/index-[^"]*' /var/www/altamo.store/index.html | head -n1)"
echo "Deployed commit: ${DEPLOYED_COMMIT}"
echo "Deployed bundle: ${DEPLOYED_BUNDLE}"
echo "$DEPLOYED_COMMIT" | grep -q '^32c2869$'
echo "OK: Auto-sync repaired, latest prod-ru (${DEPLOYED_COMMIT}) deployed, and all isolation checks passed."
