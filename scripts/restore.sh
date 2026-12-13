#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Penggunaan: bash scripts/restore.sh backups/backup_YYYYMMDD_HHMMSS"
  exit 1
fi

BACKUP_DIR="$1"
if [ ! -d "$BACKUP_DIR" ]; then
  echo "[ERROR] Direktori backup '$BACKUP_DIR' tidak ditemukan."
  exit 1
fi

set -a
source .env
set +a

echo "=== 1. Mengaktifkan maintenance mode Nextcloud ==="
docker exec -u www-data hr-nextcloud php occ maintenance:mode --on

echo "=== 2. Memulihkan database MariaDB ==="
docker exec -i hr-nextcloud-db mysql -u"${MYSQL_USER}" -p"${MYSQL_PASSWORD}" "${MYSQL_DATABASE}" < "${BACKUP_DIR}/nextcloud_db.sql"

echo "=== 3. Memulihkan volume data Nextcloud & Portal HR ==="
docker run --rm -v rekrutmen-hrd_nextcloud_html:/dst -v "$(pwd)/${BACKUP_DIR}:/src:ro" alpine \
  sh -c "rm -rf /dst/data/* /dst/config/* && tar xzf /src/nextcloud_data.tar.gz -C /dst"

docker run --rm -v rekrutmen-hrd_hr_data:/dst -v "$(pwd)/${BACKUP_DIR}:/src:ro" alpine \
  sh -c "rm -rf /dst/* && tar xzf /src/hr_data.tar.gz -C /dst"

docker exec hr-nextcloud chown -R www-data:www-data /var/www/html/data /var/www/html/config

echo "=== 4. Menonaktifkan maintenance mode & scan ulang berkas ==="
docker exec -u www-data hr-nextcloud php occ maintenance:mode --off
docker exec -u www-data hr-nextcloud php occ files:scan --all

echo "[SUKSES] Pemulihan sistem dari '${BACKUP_DIR}' selesai."