#!/usr/bin/env bash
# Daily encrypted PostgreSQL backup to Yandex Object Storage (ru-central1)
# - Encrypts dump locally with AES-256-CBC + PBKDF2 before upload
# - Verifies non-empty archive before upload
# - Automatically prunes backups older than BACKUP_RETENTION_DAYS (default 30)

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

if [[ ! -s "$ARCHIVE_PATH" ]]; then
  echo "ERROR: Backup archive is empty; aborting upload."
  exit 1
fi

export AWS_ACCESS_KEY_ID="$YC_BACKUP_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$YC_BACKUP_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION="ru-central1"

aws --endpoint-url "$YC_BACKUP_ENDPOINT" s3 cp "$ARCHIVE_PATH" "s3://${YC_BACKUP_BUCKET}/postgres/${ARCHIVE_NAME}" --only-show-errors
echo "Encrypted backup uploaded: s3://${YC_BACKUP_BUCKET}/postgres/${ARCHIVE_NAME}"

# Prune remote backups older than BACKUP_RETENTION_DAYS
CUTOFF_EPOCH="$(date -u -d "-${BACKUP_RETENTION_DAYS} days" +%s)"
aws --endpoint-url "$YC_BACKUP_ENDPOINT" s3 ls "s3://${YC_BACKUP_BUCKET}/postgres/" | while read -r d t sz fname; do
  [[ -z "${fname:-}" || "$fname" != altamo-pg-*.sql.gz.enc ]] && continue
  FILE_EPOCH="$(date -u -d "${d} ${t}" +%s 2>/dev/null || echo 0)"
  if [[ "$FILE_EPOCH" -gt 0 && "$FILE_EPOCH" -lt "$CUTOFF_EPOCH" ]]; then
    aws --endpoint-url "$YC_BACKUP_ENDPOINT" s3 rm "s3://${YC_BACKUP_BUCKET}/postgres/${fname}" --only-show-errors || true
    echo "Pruned expired backup: ${fname}"
  fi
done
