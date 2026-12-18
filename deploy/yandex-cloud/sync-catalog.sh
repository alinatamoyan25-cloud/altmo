#!/usr/bin/env bash
# Safe, idempotent catalog & code sync for the Russian Yandex Cloud server.
# Pulls latest code from GitHub, creates a local pre-sync DB backup, rebuilds
# api-server, syncs prices/articles/bundles without overwriting real stock or
# orders, and rolls back automatically if the API health check fails.

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/altamo}"
ENV_FILE="${ENV_FILE:-/opt/altamo/.env}"
BACKUP_DIR="/var/backups/altamo"

if [[ $EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash $0"
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found. Run install.sh first."
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
TS="$(date -u +%Y%m%d-%H%M%S)"
PRE_BACKUP="${BACKUP_DIR}/pre-sync-${TS}.sql.gz"

echo "[1/5] Creating local pre-sync database snapshot: $PRE_BACKUP"
pg_dump --format=plain --no-owner --no-privileges "$DATABASE_URL" | gzip -9 > "$PRE_BACKUP"
chmod 600 "$PRE_BACKUP"

PREV_COMMIT="$(git -C "$APP_DIR" rev-parse HEAD)"

rollback() {
  echo "ERROR detected during sync. Rolling back code to $PREV_COMMIT..."
  git -C "$APP_DIR" reset --hard "$PREV_COMMIT" || true
  pnpm --dir "$APP_DIR" --filter @workspace/api-server run build || true
  systemctl restart altamo-api || true
  echo "Rollback attempted. Pre-sync DB backup is preserved at: $PRE_BACKUP"
  exit 1
}
trap rollback ERR

echo "[2/5] Pulling latest code from GitHub..."
git -C "$APP_DIR" fetch --all --prune
git -C "$APP_DIR" pull --ff-only

echo "[3/5] Installing dependencies & building api-server..."
pnpm --dir "$APP_DIR" install --frozen-lockfile
pnpm --dir "$APP_DIR" --filter @workspace/api-server run build

echo "[4/5] Applying additive schema & syncing prices/bundles (preserving real stock & orders)..."
DATABASE_URL="$DATABASE_URL" pnpm --dir "$APP_DIR" --filter @workspace/db run push
DATABASE_URL="$DATABASE_URL" node "$APP_DIR/deploy/yandex-cloud/seed-warehouse.mjs"

echo "[5/5] Restarting altamo-api and verifying health..."
chown -R altamo:altamo "$APP_DIR"
systemctl restart altamo-api
sleep 2

curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null
curl -fsS http://127.0.0.1:8080/api/storefront/readiness >/dev/null

trap - ERR
echo "OK: Russian server synced cleanly and verified."
