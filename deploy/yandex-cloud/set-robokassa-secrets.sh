#!/usr/bin/env bash
# Interactive, iPhone-friendly helper for setting Robokassa passwords directly
# on the Russian Yandex Cloud VM (/opt/altamo/.env).
#
# - Passwords are read silently (never echoed, never stored in shell history).
# - Non-secret defaults for ALTAMO (altamo / SHA256 / usn_income / none) are set automatically.
# - Live payments (ROBOKASSA_LIVE_MODE_APPROVED) and PII collection (ENABLE_PII_COLLECTION)
#   are NEVER enabled by this script.

set -euo pipefail

ENV_FILE="${ENV_FILE:-/opt/altamo/.env}"

if [[ $EUID -ne 0 && "$ENV_FILE" == "/opt/altamo/.env" ]]; then
  echo "Запустите с sudo: sudo bash $0"
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Файл настроек не найден: $ENV_FILE"
  exit 1
fi

trim() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

upsert_env() {
  local key="$1"
  local val="$2"
  local tmp_file
  tmp_file="$(mktemp "${ENV_FILE}.tmp.XXXXXX")"
  node -e '
    const fs = require("node:fs");
    const [envPath, tmpPath, key, val] = process.argv.slice(1);
    const raw = fs.readFileSync(envPath, "utf8");
    const lines = raw.split(/\r?\n/);
    const safeVal = /^[A-Za-z0-9._:/,@+-]*$/.test(val)
      ? val
      : JSON.stringify(val);
    let found = false;
    const out = lines.map((line) => {
      if (line.startsWith(key + "=")) {
        found = true;
        return `${key}=${safeVal}`;
      }
      return line;
    });
    if (!found) {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      out.push(`${key}=${safeVal}`);
    }
    fs.writeFileSync(tmpPath, out.join("\n").replace(/\n*$/, "\n"), { mode: 0o600 });
  ' "$ENV_FILE" "$tmp_file" "$key" "$val"
  mv "$tmp_file" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  if id -u altamo >/dev/null 2>&1 && [[ "$ENV_FILE" == "/opt/altamo/.env" ]]; then
    chown altamo:altamo "$ENV_FILE"
  fi
}

prompt_secret() {
  local label="$1"
  local key="$2"
  local input=""
  echo ""
  echo "→ ${label}"
  echo "  Вставьте пароль и нажмите Ввод (или просто Ввод, чтобы оставить без изменений):"
  IFS= read -r -s -p "  Пароль: " input
  echo ""
  input="$(trim "$input")"
  if [[ -n "$input" ]]; then
    upsert_env "$key" "$input"
    echo "  ✓ Сохранено (${#input} симв.)"
  else
    echo "  • Пропущено (без изменений)"
  fi
}

echo "=========================================="
echo " Настройка паролей Робокассы ALTAMO (РФ)"
echo "=========================================="
echo "Пароли вводятся скрыто и сохраняются только в ${ENV_FILE}."

# Set confirmed non-secret ALTAMO defaults while keeping live payments & PII OFF
upsert_env "ROBOKASSA_MERCHANT_LOGIN" "altamo"
upsert_env "ROBOKASSA_TEST_MERCHANT_LOGIN" "altamo"
upsert_env "ROBOKASSA_HASH_ALGORITHM" "SHA256"
upsert_env "ROBOKASSA_RECEIPT_SNO" "usn_income"
upsert_env "ROBOKASSA_RECEIPT_TAX" "none"
upsert_env "ROBOKASSA_TEST_MODE" "true"
upsert_env "ROBOKASSA_LIVE_MODE_APPROVED" "false"
upsert_env "ENABLE_PII_COLLECTION" "false"

prompt_secret "1/5 Тестовый Пароль #1 (ROBOKASSA_TEST_PASSWORD_1)" "ROBOKASSA_TEST_PASSWORD_1"
prompt_secret "2/5 Тестовый Пароль #2 (ROBOKASSA_TEST_PASSWORD_2)" "ROBOKASSA_TEST_PASSWORD_2"
prompt_secret "3/5 Рабочий Пароль #1 (ROBOKASSA_PASSWORD_1)" "ROBOKASSA_PASSWORD_1"
prompt_secret "4/5 Рабочий Пароль #2 (ROBOKASSA_PASSWORD_2)" "ROBOKASSA_PASSWORD_2"
prompt_secret "5/5 Рабочий Пароль #3 для возвратов (ROBOKASSA_PASSWORD_3, необязательно)" "ROBOKASSA_PASSWORD_3"

echo ""
echo "Перезапуск altamo-api и проверка..."
if command -v systemctl >/dev/null 2>&1 && [[ "$ENV_FILE" == "/opt/altamo/.env" ]]; then
  systemctl restart altamo-api
  for _i in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS http://127.0.0.1:8080/api/healthz >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
  HEALTH="$(curl -fsS http://127.0.0.1:8080/api/healthz || echo FAIL)"
  echo "Статус API: ${HEALTH}"
fi

echo ""
echo "Итог (значения паролей скрыты):"
node -e '
  const fs = require("node:fs");
  const raw = fs.readFileSync(process.argv[1], "utf8");
  const map = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx > 0 && !line.trimStart().startsWith("#")) {
      const k = line.slice(0, idx).trim();
      let v = line.slice(idx + 1).trim();
      if (v.startsWith("\"") && v.endsWith("\"")) {
        try { v = JSON.parse(v); } catch {}
      }
      map.set(k, v);
    }
  }
  const secretKeys = [
    "ROBOKASSA_TEST_PASSWORD_1",
    "ROBOKASSA_TEST_PASSWORD_2",
    "ROBOKASSA_PASSWORD_1",
    "ROBOKASSA_PASSWORD_2",
    "ROBOKASSA_PASSWORD_3",
  ];
  for (const k of secretKeys) {
    const v = map.get(k) || "";
    console.log(`  ${k}: ${v ? "установлен (" + v.length + " симв.)" : "не задан"}`);
  }
  console.log(`  ROBOKASSA_MERCHANT_LOGIN: ${map.get("ROBOKASSA_MERCHANT_LOGIN") || ""}`);
  console.log(`  ROBOKASSA_HASH_ALGORITHM: ${map.get("ROBOKASSA_HASH_ALGORITHM") || ""}`);
  console.log(`  ROBOKASSA_TEST_MODE: ${map.get("ROBOKASSA_TEST_MODE") || ""}`);
  console.log(`  ROBOKASSA_LIVE_MODE_APPROVED: ${map.get("ROBOKASSA_LIVE_MODE_APPROVED") || ""}`);
  console.log(`  ENABLE_PII_COLLECTION: ${map.get("ENABLE_PII_COLLECTION") || ""}`);
' "$ENV_FILE"
echo "Готово. Реальные платежи и сбор персональных данных остаются выключены."
