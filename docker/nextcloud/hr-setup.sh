#!/bin/sh
set -eu

OCC="php /var/www/html/occ"
F1="${FOLDER_1:-CV-Pelamar}"
F2="${FOLDER_2:-Hasil-Wawancara}"
DOCS_BASE="/mnt/hr-docs"

if [ ! -f /var/www/html/config/config.php ]; then
  exit 0
fi

INSTALLED=$($OCC config:system:get installed 2>/dev/null || echo "false")
if [ "$INSTALLED" != "true" ]; then
  exit 0
fi

# Pastikan domain/IP pada NEXTCLOUD_TRUSTED_DOMAINS serta hostname internal "nextcloud" terdaftar
php -r '
  $raw = shell_exec("php /var/www/html/occ config:system:get trusted_domains --output=json 2>/dev/null");
  $current = json_decode($raw ?: "[]", true);
  if (!is_array($current)) $current = [];
  $domains = preg_split("/\s+/", trim((string)getenv("NEXTCLOUD_TRUSTED_DOMAINS")));
  $domains[] = "nextcloud";
  $domains = array_values(array_unique(array_filter($domains)));
  $nextIdx = empty($current) ? 0 : (max(array_map("intval", array_keys($current))) + 1);
  foreach ($domains as $d) {
    if (!in_array($d, $current, true)) {
      $current[$nextIdx] = $d;
      passthru("php /var/www/html/occ config:system:set trusted_domains " . $nextIdx . " --value=" . escapeshellarg($d));
      $nextIdx++;
    }
  }
'

$OCC app:enable files_external >/dev/null 2>&1 || true

ensure_mount() {
  MOUNT_NAME="$1"
  TARGET_DIR="$DOCS_BASE/$MOUNT_NAME"
  LIST_JSON=$($OCC files_external:list --output=json 2>/dev/null || echo "[]")
  EXISTS=$(printf '%s' "$LIST_JSON" | php -r '
    $data = json_decode(stream_get_contents(STDIN), true);
    $target = "/" . ltrim((string)$argv[1], "/");
    if (is_array($data)) {
      foreach ($data as $m) {
        if (("/" . ltrim((string)($m["mount_point"] ?? ""), "/")) === $target) {
          echo "yes";
          exit(0);
        }
      }
    }
  ' "$MOUNT_NAME")

  if [ "$EXISTS" != "yes" ]; then
    $OCC files_external:create "$MOUNT_NAME" local null::null -c datadir="$TARGET_DIR" >/dev/null
    echo "[hr-setup] External storage dibuat: $MOUNT_NAME -> $TARGET_DIR"
  fi
}

ensure_mount "$F1"
ensure_mount "$F2"

if [ -n "${NEXTCLOUD_ADMIN_USER:-}" ]; then
  $OCC files:scan --path="/${NEXTCLOUD_ADMIN_USER}/files/${F1}" >/dev/null 2>&1 || true
  $OCC files:scan --path="/${NEXTCLOUD_ADMIN_USER}/files/${F2}" >/dev/null 2>&1 || true
fi
