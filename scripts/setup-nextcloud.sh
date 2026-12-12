#!/usr/bin/env bash
set -euo pipefail

if [ ! -f .env ]; then
  echo "[ERROR] File .env tidak ditemukan. Salin dari .env.example terlebih dahulu."
  exit 1
fi

set -a
source .env
set +a

CONTAINER_NC="hr-nextcloud"
NC_LOCAL_URL="http://127.0.0.1:8080"

echo "=== 1. Menunggu Nextcloud siap ==="
until docker exec -u www-data "$CONTAINER_NC" php occ status 2>/dev/null | grep -q "installed: true"; do
  sleep 3
done

echo "=== 2. Konfigurasi trusted_domains via occ ==="
DOMAINS=("localhost" "127.0.0.1" "192.168.1.33" "100.106.94.41" "nusantara-logistik-srv")
if [ -n "${TAILSCALE_MAGICDNS:-}" ] && [ "${TAILSCALE_MAGICDNS}" != "nusantara-logistik-srv" ]; then
  DOMAINS+=("$TAILSCALE_MAGICDNS")
fi

IDX=0
for dom in "${DOMAINS[@]}"; do
  docker exec -u www-data "$CONTAINER_NC" php occ config:system:set trusted_domains "$IDX" --value="$dom" >/dev/null
  IDX=$((IDX + 1))
done
echo "[OK] trusted_domains terdaftar: ${DOMAINS[*]}"

echo "=== 3. Membuat grup & akun uji (idempoten) ==="
for grp in tim-hrd tim-manajer pengguna-umum; do
  docker exec -u www-data "$CONTAINER_NC" php occ group:add "$grp" >/dev/null 2>&1 || true
done

create_or_update_user() {
  local uname="$1"
  local dname="$2"
  local upass="$3"
  local ugroup="$4"

  if docker exec -u www-data "$CONTAINER_NC" php occ user:info "$uname" >/dev/null 2>&1; then
    echo "[SKIP] Akun '$uname' sudah ada."
  else
    docker exec -u www-data -e OC_PASS="$upass" "$CONTAINER_NC" \
      php occ user:add --password-from-env --display-name="$dname" "$uname" >/dev/null
    echo "[CREATED] Akun '$uname' ($dname) berhasil dibuat."
  fi
  docker exec -u www-data "$CONTAINER_NC" php occ group:adduser "$ugroup" "$uname" >/dev/null 2>&1 || true
}

create_or_update_user "hrd" "Staf HRD" "${NC_HRD_PASS}" "tim-hrd"
create_or_update_user "manajer" "Manajer Operasional" "${NC_MANAJER_PASS}" "tim-manajer"
create_or_update_user "user" "Pengguna Biasa" "${NC_USER_PASS}" "pengguna-umum"
create_or_update_user "terbatas" "Akun Terbatas" "${NC_TERBATAS_PASS}" "pengguna-umum"

echo "=== 4. Membuat folder CV-Pelamar & Hasil-Wawancara ==="
docker exec -u www-data "$CONTAINER_NC" mkdir -p \
  "/var/www/html/data/${NEXTCLOUD_ADMIN_USER}/files/CV-Pelamar" \
  "/var/www/html/data/${NEXTCLOUD_ADMIN_USER}/files/Hasil-Wawancara"
docker exec -u www-data "$CONTAINER_NC" php occ files:scan --path="/${NEXTCLOUD_ADMIN_USER}/files" >/dev/null
echo "[OK] Folder CV-Pelamar dan Hasil-Wawancara siap."

echo "=== 5. Mengatur izin akses folder sesuai skenario PT Nusantara Logistik ==="
share_folder() {
  local folder_path="$1"
  local target_user="$2"
  local perms="$3"

  curl -s -o /dev/null -u "${NEXTCLOUD_ADMIN_USER}:${NEXTCLOUD_ADMIN_PASSWORD}" \
    -H "OCS-APIRequest: true" \
    -X POST "${NC_LOCAL_URL}/ocs/v2.php/apps/files_sharing/api/v1/shares" \
    -d "path=${folder_path}" \
    -d "shareType=0" \
    -d "shareWith=${target_user}" \
    -d "permissions=${perms}" || true
}

share_folder "/CV-Pelamar" "hrd" "15"
share_folder "/Hasil-Wawancara" "hrd" "15"
share_folder "/Hasil-Wawancara" "manajer" "1"

echo "[OK] Hak akses selesai dikonfigurasi:"
echo "  - hrd      : Baca-Tulis di CV-Pelamar & Hasil-Wawancara"
echo "  - manajer  : Baca-Saja di Hasil-Wawancara, Tanpa Akses di CV-Pelamar"
echo "  - user     : Tanpa akses ke kedua folder sensitif"
echo "  - terbatas : Tanpa akses ke kedua folder sensitif"