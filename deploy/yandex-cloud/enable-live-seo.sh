#!/usr/bin/env bash
# One-time, reversible Nginx change for altamo.store: product pages are served through
# altamo-api, which writes the current stock status into the page's structured data.
# If the API is down, Nginx serves the prebuilt static page as before.
#
# Run:      sudo bash /opt/altamo/deploy/yandex-cloud/enable-live-seo.sh
# Undo:     sudo bash /opt/altamo/deploy/yandex-cloud/enable-live-seo.sh --undo
set -euo pipefail

[[ $EUID -eq 0 || -n "${ALTAMO_NGINX_DIR:-}" ]] || { echo "Run with sudo."; exit 1; }

NGINX_DIR="${ALTAMO_NGINX_DIR:-/etc/nginx}"
SNIPPET="${NGINX_DIR}/snippets/altamo-live-seo.conf"
INCLUDE="include ${SNIPPET};"

SITE=""
for file in "${NGINX_DIR}"/sites-enabled/* "${NGINX_DIR}"/conf.d/*.conf; do
  [[ -f "$file" ]] || continue
  if grep -Eq '^[[:space:]]*root[[:space:]]+/var/www/altamo\.store/?;' "$file"; then
    SITE="$(readlink -f "$file")"
    break
  fi
done
[[ -n "$SITE" ]] || { echo "ERROR: Nginx site with root /var/www/altamo.store not found. Nothing changed."; exit 1; }

BACKUP="$(mktemp)"
cp -p "$SITE" "$BACKUP"
restore() {
  cp -p "$BACKUP" "$SITE"
  nginx -t && systemctl reload nginx
  echo "ERROR: change rolled back."
}

if [[ "${1:-}" == "--undo" ]]; then
  sed -i "\|${INCLUDE}|d" "$SITE"
  nginx -t || { restore; exit 1; }
  systemctl reload nginx
  echo "OK: live SEO disabled."
  exit 0
fi

mkdir -p "${NGINX_DIR}/snippets"
cat > "$SNIPPET" <<'CONF'
location ~ "^/product/([A-Za-z0-9-]+)/$" {
    proxy_pass http://127.0.0.1:8080/api/seo/product/$1;
    proxy_set_header Host $host;
    proxy_connect_timeout 3s;
    proxy_read_timeout 10s;
    proxy_intercept_errors on;
    error_page 500 502 503 504 = @altamo_static_product;
}
location @altamo_static_product {
    try_files ${uri}index.html /index.html;
}
CONF

grep -qF "$INCLUDE" "$SITE" || sed -i -E "s|^([[:space:]]*)root[[:space:]]+/var/www/altamo\.store/?;.*$|&\n\1${INCLUDE}|" "$SITE"
trap restore ERR
nginx -t
systemctl reload nginx

# Verify that the page now comes from the API with a stock status.
sleep 1
PAGE="$(curl -fsSk --max-time 10 --resolve altamo.store:443:127.0.0.1 https://altamo.store/product/233/)"
grep -qE 'schema\.org/(InStock|OutOfStock)' <<<"$PAGE"
trap - ERR
rm -f "$BACKUP"
echo "OK: live stock status is enabled for product pages."
