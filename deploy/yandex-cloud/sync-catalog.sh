#!/usr/bin/env bash
# Automatic & manual safe catalog/API sync for the Russian Yandex Cloud server.
#
# - Uses an exclusive file lock (flock) so concurrent runs never overlap.
# - Uses a dedicated READ-ONLY GitHub Deploy Key (/opt/altamo/.ssh/deploy_key).
# - Exits immediately (<0.3s) when no new commit exists on origin/prod-ru (--auto).
# - Takes a pre-sync local PostgreSQL backup (retaining latest 10 snapshots).
# - NEVER overwrites real stock counts or customer orders.
# - Automatically rolls back to the previous commit if build or health check fails.
# - Performs one-time self-hardening (harden-live-secrets.sh) if still running as root
#   and /etc/altamo/.hardening-v2-installed is not yet present, permanently dropping root.

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/altamo}"
ENV_FILE="${ENV_FILE:-/opt/altamo/.env}"
BACKUP_DIR="/var/backups/altamo"
DEPLOY_KEY="${APP_DIR}/.ssh/deploy_key"
LOCK_FILE="/var/lock/altamo-sync.lock"
SYNC_BRANCH="${SYNC_BRANCH:-prod-ru}"
AUTO_MODE=false
[[ "${1:-}" == "--auto" ]] && AUTO_MODE=true

if [[ $EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash $0"
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found. Run install.sh first."
  exit 1
fi

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "Sync already running; skipping."
  exit 0
fi

# One-time self-hardening bootstrap: executes ONLY while still running as root and
# before /etc/altamo/.hardening-v2-installed exists. Permanently switches altamo-sync
# to unprivileged User=altamo-deploy and installs isolated altamo-robokassa-signer.
if [[ ! -f /etc/altamo/.hardening-v2-installed && -x "${APP_DIR}/deploy/yandex-cloud/harden-live-secrets.sh" ]]; then
  echo "[hardening] Applying one-time live-secret isolation (with automatic rollback on error)..."
  bash "${APP_DIR}/deploy/yandex-cloud/harden-live-secrets.sh"
  exit 0
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

if [[ -f "$DEPLOY_KEY" ]]; then
  export GIT_SSH_COMMAND="ssh -i ${DEPLOY_KEY} -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o BatchMode=yes"
fi

git config --system --add safe.directory "$APP_DIR" >/dev/null 2>&1 || true

# Fast check: fetch origin/${SYNC_BRANCH} using read-only deploy key
if ! git -C "$APP_DIR" fetch --quiet origin "$SYNC_BRANCH"; then
  if [[ "$AUTO_MODE" == true ]]; then
    echo "WARN: Could not fetch origin/${SYNC_BRANCH} (check GitHub Deploy Key). Will retry on next timer tick."
    exit 0
  fi
  echo "ERROR: Could not fetch origin/${SYNC_BRANCH}. Make sure the read-only Deploy Key is added in GitHub."
  exit 1
fi

PREV_COMMIT="$(git -C "$APP_DIR" rev-parse HEAD)"
REMOTE_COMMIT="$(git -C "$APP_DIR" rev-parse "origin/${SYNC_BRANCH}")"

if [[ "$AUTO_MODE" == true && "$PREV_COMMIT" == "$REMOTE_COMMIT" ]]; then
  exit 0
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
TS="$(date -u +%Y%m%d-%H%M%S)"
PRE_BACKUP="${BACKUP_DIR}/pre-sync-${TS}.sql.gz"

echo "[1/5] Creating local pre-sync database snapshot: $PRE_BACKUP"
pg_dump --format=plain --no-owner --no-privileges "$DATABASE_URL" | gzip -9 > "$PRE_BACKUP"
chmod 600 "$PRE_BACKUP"
# Keep only the 10 most recent local pre-sync snapshots to protect 30 GB SSD space
ls -1t "${BACKUP_DIR}"/pre-sync-*.sql.gz 2>/dev/null | tail -n +11 | xargs -r rm -f

rollback() {
  echo "ERROR detected during sync. Rolling back code to $PREV_COMMIT..."
  git -C "$APP_DIR" reset --hard "$PREV_COMMIT" || true
  pnpm --dir "$APP_DIR" --filter @workspace/api-server run build || true
  chown -R altamo:altamo "$APP_DIR" || true
  [[ -f "$ENV_FILE" ]] && chmod 600 "$ENV_FILE" || true
  [[ -f "$DEPLOY_KEY" ]] && chmod 600 "$DEPLOY_KEY" || true
  systemctl restart altamo-api || true
  echo "Rollback complete. Pre-sync DB backup preserved at: $PRE_BACKUP"
  exit 1
}
trap rollback ERR

echo "[2/5] Updating code to origin/${SYNC_BRANCH} (${REMOTE_COMMIT:0:8})..."
git -C "$APP_DIR" sparse-checkout disable >/dev/null 2>&1 || true
git -C "$APP_DIR" checkout -f -B "$SYNC_BRANCH" "origin/${SYNC_BRANCH}" --quiet

echo "[3/5] Installing dependencies & building api-server and storefront..."
pnpm --dir "$APP_DIR" install --prod=false --frozen-lockfile --filter @workspace/api-server... --filter @workspace/db... --filter @workspace/altamo...
pnpm --dir "$APP_DIR" --filter @workspace/api-server run build

if [[ "${ALTAMO_SYNC_STOREFRONT:-true}" == "true" ]]; then
  echo "[3a/5] Syncing product photos from private Yandex Object Storage (RF)..."
  APP_DIR="$APP_DIR" node "$APP_DIR/deploy/yandex-cloud/pull-assets-from-yc.mjs"

  echo "[3b/5] Building static storefront for Russian Nginx (/var/www/altamo.store)..."
  PORT=5000 \
  BASE_PATH=/ \
  NODE_ENV=production \
  VITE_API_BASE_URL="${VITE_API_BASE_URL:-https://api.altamo.store}" \
  VITE_CANONICAL_HOST="${VITE_CANONICAL_HOST:-altamo.store}" \
  VITE_LEGAL_DOCUMENTS_APPROVED="${ALTAMO_LEGAL_DOCUMENTS_APPROVED:-false}" \
  pnpm --dir "$APP_DIR" --filter @workspace/altamo run build

  WEB_ROOT="/var/www/altamo.store"
  WEB_STAGE="/var/www/altamo.store.next"
  mkdir -p /var/www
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

echo "[4/5] Keeping warehouse data unchanged during automatic code synchronization..."
if [[ "$AUTO_MODE" != true && "${ALTAMO_ALLOW_WAREHOUSE_SYNC:-false}" == "true" ]]; then
  DATABASE_URL="$DATABASE_URL" node "$APP_DIR/deploy/yandex-cloud/seed-warehouse.mjs" --approved-inventory-sync
else
  echo "Warehouse rows, prices, article links, and bundle links were not changed."
fi

echo "[5/5] Restarting altamo-api and verifying health..."
chown -R altamo:altamo "$APP_DIR"
chmod 600 "$ENV_FILE"
[[ -f "$DEPLOY_KEY" ]] && chmod 600 "$DEPLOY_KEY"
systemctl restart altamo-api
for _i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null
curl -fsS http://127.0.0.1:8080/api/storefront/readiness >/dev/null

trap - ERR
echo "OK: Russian server synced to ${REMOTE_COMMIT:0:8} and verified."
