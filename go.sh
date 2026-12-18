#!/usr/bin/env bash
set -euo pipefail
git config --system --add safe.directory /opt/altamo >/dev/null 2>&1 || true
git -C /opt/altamo sparse-checkout set deploy/yandex-cloud artifacts/api-server lib/db lib/api-zod artifacts/altamo/src/data >/dev/null 2>&1 || true
exec bash /opt/altamo/deploy/yandex-cloud/install.sh "$@"
