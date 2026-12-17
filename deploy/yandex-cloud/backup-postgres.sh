#!/usr/bin/env bash
# Daily encrypted PostgreSQL backup to Yandex Object Storage (ru-central1)
# Requires: pg_dump, openssl, awscli (configured for Yandex Object Storage S3 endpoint)
# Schedule via root/altamo cron: 0 3 * * * /opt/altamo/deploy/yandex-cloud/backup-postgres.sh

set -euo pipefail

ENV_FILE="${ENV_FILE:-/opt/altamo/.env}"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${YC_BACKUP_BUCKET:?YC_BACKUP_BUCKET is required}"
: "${YC_BACKUP_ENDPOINT:=https://storage.yandexcloud.net}"
: "${YC_BACKUP_ACCESS_KEY_ID:?YC_BACKUP_ACCESS_KEY_ID is required}"
: "${YC_BACKUP_SECRET_ACCESS_KEY:?YC_BACKUP_SECRET_ACCESS_KEY is required}"
: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE is required}"
: "${BACKUP_RETENTION_DAYS:=30}"

TIMESTAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

ARCHIVE_NAME="altamo-pg-${TIMESTAMP}.sql.gz.enc"
ARCHIVE_PATH="${TMP_DIR}/${ARCHIVE_NAME}"

pg_dump --format=plain --no-owner --no-privileges "$DATABASE_URL" \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_ENCRYPTION_PASSPHRASE -out "$ARCHIVE_PATH"

AWS_ACCESS_KEY_ID="$YC_BACKUP_ACCESS_KEY_ID" \
AWS_SECRET_ACCESS_KEY="$YC_BACKUP_SECRET_ACCESS_KEY" \
AWS_DEFAULT_REGION="ru-central1" \
aws --endpoint-url "$YC_BACKUP_ENDPOINT" s3 cp "$ARCHIVE_PATH" "s3://${YC_BACKUP_BUCKET}/postgres/${ARCHIVE_NAME}" --only-show-errors

echo "Encrypted backup uploaded: s3://${YC_BACKUP_BUCKET}/postgres/${ARCHIVE_NAME}"
