# Portal Rekrutmen HRD - PT Nusantara Logistik

Sistem portal rekrutmen berbasis Node.js (Express) yang terintegrasi dengan Nextcloud dan MariaDB menggunakan Docker Compose di atas jaringan privat Tailscale.

## Arsitektur Jaringan & Layanan

    [Klien Laptop / iPhone]
            |  (Tailscale VPN: tailscale0 / IP 100.106.94.41)
            v
    [Ubuntu Server: nusantara-logistik-srv | IP Statis: 192.168.1.33]
       |-- UFW Firewall (Default Deny Incoming; Allow 5003 & 8080 via tailscale0)
       +-- Docker Network (rekrutmen-hrd_default)
            |-- rekrutmen-hrd-portal (:5003) --> WebDAV / HTTP --> hr-nextcloud (:8080)
            +-- hr-nextcloud (:8080) ----------> TCP :3306 -----> hr-nextcloud-db (MariaDB 10.11)

## Runbook: Menjalankan Sistem dari Server Kosong

1. Kloning repository dan masuk ke direktori proyek:

       git clone https://github.com/haruncollage-gif/rekrutmen-hrd.git
       cd rekrutmen-hrd

2. Siapkan konfigurasi .env (isi seluruh password dan SESSION_SECRET tanpa tanda kutip):

       cp .env.example .env
       nano .env

3. Bangun dan jalankan seluruh container:

       docker compose up -d --build
       docker compose ps

4. Jalankan skrip inisialisasi folder dan akun Nextcloud (occ):

       bash scripts/setup-nextcloud.sh

5. Kunci firewall agar hanya menerima akses melalui antarmuka Tailscale:

       sudo ufw default deny incoming
       sudo ufw default allow outgoing
       sudo ufw allow in on tailscale0 to any port 5003 proto tcp
       sudo ufw allow in on tailscale0 to any port 8080 proto tcp
       sudo ufw --force enable
       sudo ufw status verbose

## Runbook: Menghentikan, Backup & Memulihkan Layanan

- Menghentikan sementara tanpa menghapus volume:

      docker compose stop

- Menghentikan dan menghapus container (data volume tetap aman):

      docker compose down

- Membuat cadangan database dan volume data (otomatis mengaktifkan maintenance mode):

      bash scripts/backup.sh

- Memulihkan data dari folder cadangan:

      bash scripts/restore.sh backups/backup_YYYYMMDD_HHMMSS