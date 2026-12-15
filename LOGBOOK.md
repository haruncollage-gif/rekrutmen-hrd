# Logbook Pengerjaan Proyek — Portal Rekrutmen HRD PT Nusantara Logistik

## Informasi Umum & Tim Pengembang

* **Nama Sistem:** Portal Rekrutmen HRD Terintegrasi Nextcloud & MariaDB
* **Infrastruktur Server:** Ubuntu Server VM (`nusantara-logistik-srv`), IP Statis LAN `192.168.1.33/24`, IP Privat Tailscale `100.106.94.41/32`
* **Layanan & Port:** Portal HR Node.js (`:5003`), Nextcloud (`:8080`), MariaDB 10.11 (`:3306` internal)

| No | Nama Anggota | Email GitHub | Peran & Fokus Kontribusi | Target Commit |
| :--- | :--- | :--- | :--- | :---: |
| 1 | harunuin | `60200123030@uin-alauddin.ac.id` | Lead Infrastruktur, Docker Compose, Keamanan Jaringan (UFW & Tailscale), dan Skrip Otomasi | 5 Commit |
| 2 | Muh Farhan Nazwarul Fadil | `lekocaddicoto@gmail.com` | Pengembangan Backend Express, Modul Autentikasi (`lib/auth.js`), Dataset, dan Build Image Docker | 5 Commit |
| 3 | Dzulhijjah Ikbal | `hijjahijja63@gmail.com` | Antarmuka Web Portal (`public/`), Dokumentasi Runbook (`README.md`), dan Pengujian Fungsional | 5 Commit |

## Catatan Aktivitas & Progres Pengerjaan

| Tanggal | Anggota | Aktivitas Utama | Artefak / Hasil | Status |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-08 | harunuin | Inisialisasi struktur repository, aturan `.gitignore`, dan standardisasi line-ending LF lintas OS. | `.gitignore`, `.gitattributes` | Selesai |
| 2026-12-08 | Muh Farhan Nazwarul Fadil | Menyiapkan konfigurasi dependensi Node.js serta struktur awal proyek backend. | `package.json`, `package-lock.json` | Selesai |
| 2026-12-09 | Muh Farhan Nazwarul Fadil | Membuat `Dockerfile` berbasis `node:20-alpine` non-root dan mengecualikan berkas sensitif via `.dockerignore`. | `Dockerfile`, `.dockerignore` | Selesai |
| 2026-12-09 | harunuin | Menyusun orkestrasi multi-container (`db`, `nextcloud`, `hr-portal`) beserta healthcheck dan persistent volume. | `docker-compose.yml` | Selesai |
| 2026-12-10 | Muh Farhan Nazwarul Fadil | Mengembangkan server Express dan endpoint utama portal rekrutmen serta integrasi folder dokumen. | `server.js` | Selesai |
| 2026-12-10 | Muh Farhan Nazwarul Fadil | Memindahkan kredensial awal portal dari kode sumber ke variabel environment agar aman di repository publik. | `lib/auth.js` | Selesai |
| 2026-12-11 | Muh Farhan Nazwarul Fadil | Menambahkan data referensi lowongan dan struktur awal penyimpanan data operasional portal. | `data/` | Selesai |
| 2026-12-11 | Dzulhijjah Ikbal | Membangun antarmuka pengguna Portal Rekrutmen HRD PT Nusantara Logistik dan navigasi dokumen. | `public/` | Selesai |
| 2026-12-12 | Dzulhijjah Ikbal | Melengkapi template variabel konfigurasi `.env.example` untuk mempermudah deployment ulang dari nol. | `.env.example` | Selesai |
| 2026-12-12 | harunuin | Membuat skrip idempoten `setup-nextcloud.sh` untuk konfigurasi `trusted_domains`, akun uji, dan folder target. | `scripts/setup-nextcloud.sh` | Selesai |
| 2026-12-13 | harunuin | Mengimplementasikan skrip `backup.sh` dan `restore.sh` dengan *maintenance mode*, dump MariaDB, dan arsip volume. | `scripts/backup.sh`, `scripts/restore.sh` | Selesai |
| 2026-12-13 | Dzulhijjah Ikbal | Menyusun arsitektur jaringan dan panduan operasional lengkap (runbook) pada `README.md`. | `README.md` | Selesai |
| 2026-12-14 | Dzulhijjah Ikbal | Mengumpulkan tangkapan layar bukti pengujian UFW, Tailscale, backup/restore, dan kontrol akses peran Nextcloud. | `bukti/` | Selesai |
| 2026-12-15 | harunuin | Menyusun logbook kolaborasi tim dan merapikan riwayat commit sesuai kontribusi masing-masing anggota. | `LOGBOOK.md` | Selesai |

## Ringkasan Penyelesaian Kendala Teknis (Troubleshooting)

1. **Line Ending CRLF pada Skrip Bash:** File `.sh` yang dibuat di Windows gagal dieksekusi di Ubuntu; diatasi dengan `.gitattributes` (`eol=lf`) dan konversi UTF-8 tanpa BOM.
2. **Spasi pada `NEXTCLOUD_TRUSTED_DOMAINS`:** Pembacaan `.env` di Bash gagal akibat nilai domain dipisahkan spasi tanpa tanda kutip; diatasi dengan membungkus nilai variabel memakai tanda kutip ganda.
3. **PXE-E06 Boot Loop Pasca-Reboot VM:** BIOS VirtualBox melewati hard disk virtual setelah `sudo reboot`; diatasi dengan *cold boot* dan memprioritaskan Hard Disk pada urutan *boot*.
4. **Tombol Berbagi External Storage Tersembunyi:** Folder `CV-Pelamar` dan `Hasil-Wawancara` tidak menampilkan opsi berbagi; diatasi dengan mengaktifkan `enable_sharing: true` via `occ files_external:option`.
5. **Bypass Akses Folder pada Akun Manajer:** Pengaturan bawaan `Applicable Users = All` membuat folder `CV-Pelamar` muncul di semua akun; diatasi dengan membatasi mount khusus untuk `admin` via `occ files_external:applicable`.
## Verifikasi Akhir Kelengkapan Pengumpulan

* **Riwayat Git:** Terbagi menjadi 15 commit bermakna (5 commit per anggota) dengan format pesan konvensional.
* **Isolasi & Keamanan:** UFW aktif (default deny incoming), layanan hanya dapat diakses melalui jaringan privat Tailscale.
* **Ketahanan & Pemulihan:** Pengujian docker compose down/up, eboot VM, serta ackup.sh/estore.sh berjalan sukses tanpa kehilangan data.