#!/usr/bin/env bash
# Publishes verified catalog/price/article/bundle updates to the dedicated
# `prod-ru` branch in GitHub so the Russian Yandex Cloud server syncs them
# automatically within 5 minutes — without pushing draft server code from main.

set -euo pipefail

echo "[1/4] Checking workspace typecheck..."
pnpm run typecheck

echo "[2/4] Scanning for accidental secrets or backup files..."
if git ls-files | grep -iEq '(^\.env|/\.env|\.sql\.gz|\.enc$|deploy_key|id_ed25519|id_rsa)'; then
  if git ls-files | grep -iE '(^\.env|/\.env|\.sql\.gz|\.enc$|deploy_key|id_ed25519|id_rsa)' | grep -vq '\.env\.example$'; then
    echo "ERROR: Forbidden secret/backup file tracked in Git!"
    exit 1
  fi
fi

echo "[3/4] Syncing imported @assets product photos to Yandex Object Storage (RF)..."
if [[ -z "${YANDEX_CLOUD_SERVICE_ACCOUNT_KEY:-}" ]]; then
  echo "ERROR: YANDEX_CLOUD_SERVICE_ACCOUNT_KEY is not set; cannot sync new @assets photos to Yandex Object Storage."
  exit 1
fi
node scripts/sync-assets-to-yc.mjs

echo "[4/4] Pushing verified release to origin/prod-ru..."
git push origin HEAD:refs/heads/prod-ru
echo "OK: prod-ru updated. Russian server (altamo-api) will auto-sync within 5 minutes."
