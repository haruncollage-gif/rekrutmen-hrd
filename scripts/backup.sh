#!/usr/bin/env bash
set -euo pipefail

if [ ! -f .env ]; then
  echo "[ERROR] File .env tidak ditemukan."
  exit 1
fi

set -a
source .env
set +a

STAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="backups/backup_${STAMP}"
mkdir -p "$BACKUP_DIR"

echo "=== 1. Mengaktifkan maintenance mode Nextcloud ==="
docker exec -u www-data hr-nextcloud php occ maintenance:mode --on
trap 'docker exec -u www-data hr-nextcloud php occ maintenance:mode --off' EXIT

echo "=== 2. Dump database MariaDB ==="
docker exec hr-nextcloud-db mysqldump -u"${MYSQL_USER}" -p"${MYSQL_PASSWORD}" "${MYSQL_DATABASE}" > "${BACKUP_DIR}/nextcloud_db.sql"

echo "=== 3. Menyalin volume data Nextcloud & Portal HR ==="
docker run --rm -v rekrutmen-hrd_nextcloud_html:/src:ro -v "$(pwd)/${BACKUP_DIR}:/dst" alpine \
  tar czf /dst/nextcloud_data.tar.gz -C /src data config

docker run --rm -v rekrutmen-hrd_hr_data:/src:ro -v "$(pwd)/${BACKUP_DIR}:/dst" alpine \
  tar czf /dst/hr_data.tar.gz -C /src .

echo "=== 4. Menonaktifkan maintenance mode ==="
docker exec -u www-data hr-nextcloud php occ maintenance:mode --off
trap - EXIT

echo "[SUKSES] Backup tersimpan di: ${BACKUP_DIR}"
ls -lh "$BACKUP_DIR"