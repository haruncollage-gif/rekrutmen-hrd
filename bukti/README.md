# Bukti Pengujian & Verifikasi Sistem

Direktori ini menyimpan tangkapan layar resolusi penuh sebagai bukti verifikasi arsitektur tiga lapisan, keamanan Zero-Trust (Tailscale & UFW), otomasi CLI `occ`, serta pengendalian akses berbasis peran (RBAC) pada **Portal Rekrutmen HRD PT Nusantara Logistik**.

## Daftar Indeks Bukti Pengujian

| No. | Nama Berkas | Kategori Pengujian | Deskripsi Verifikasi |
| :--- | :--- | :--- | :--- |
| 02 | `02-idempotensi-dan-ip.png` | Otomasi & Jaringan | Pengujian idempotensi skrip `setup-nextcloud.sh`, verifikasi IP statis `192.168.1.33/24` (`enp0s3`) dan IP VPN `100.106.94.41` (`tailscale0`), serta daftar `trusted_domains`. |
| 03 | `03-ufw-status-ketat.png` | Keamanan Firewall | Status firewall UFW dengan kebijakan `default deny (incoming)` dan izin akses eksklusif hanya melalui antarmuka `tailscale0` (`:5003`, `:8080`, `:22`). |
| 04 | `04-backup-dan-restore.png` | Backup & Pemulihan | Eksekusi skrip pencadangan konsisten basis data MariaDB (`--single-transaction`), pengarsipan volume bersama, dan validasi pemulihan data. |
| 05 | `05-restart-bertingkat.png` | Ketahanan Layanan | Pengujian siklus penghentian dan pembuatan ulang seluruh kontainer (`docker compose down` & `up -d`) tanpa kehilangan persistensi data. |
| 06 | `06-pasca-reboot-netplan.png` | Ketahanan Pasca-Reboot | Verifikasi konfigurasi IP statis Netplan, koneksi otomatis `tailscale0`, dan status `healthy` seluruh kontainer setelah server VM dimulai ulang. |
| 07 | `07-blokir-akses-luar-tailnet.png` | Isolasi Zero-Trust | Bukti penolakan koneksi saat klien pada jaringan lokal (`192.168.1.0/24`) mencoba mengakses layanan tanpa autentikasi Tailscale VPN. |
| 08 | `08-akses-perangkat-kedua-portal.png` | Akses Multi-Perangkat | Bukti akses berhasil dari perangkat klien kedua ke Portal Rekrutmen HRD (`:5003`) melalui jaringan terenkripsi Tailscale. |
| 09 | `09-domain-terdaftar-nextcloud.png` | Validasi Domain | Bukti halaman Nextcloud (`:8080`) termuat normal melalui alamat IP dan hostname yang terdaftar pada `trusted_domains`. |
| 10 | `10-domain-tidak-terdaftar.png` | Validasi Domain | Bukti perlindungan Nextcloud menolak permintaan HTTP yang menggunakan host atau domain tidak terdaftar. |
| 11 | `11-konfigurasi-external-sharing.png` | Konfigurasi OCC | Hasil eksekusi `occ files_external:list` dan aktivasi opsi `enable_sharing` pada mount point `/CV-Pelamar` dan `/Hasil-Wawancara`. |
| 12 | `12-izin-hrd-baca-tulis.png` | Kontrol Akses (RBAC) | Validasi hak akses penuh bagi akun grup `HRD-Staff` pada direktori `/CV-Pelamar`. |
| 13 | `13-izin-manajer-baca-saja.png` | Kontrol Akses (RBAC) | Validasi pembatasan hak akses Baca-Saja (`readonly: true`) bagi akun grup `HRD-Manager` pada direktori `/Hasil-Wawancara`. |
| 14 | `14-blokir-cv-manajer-daftar.png` | Kontrol Akses (RBAC) | Bukti isolasi direktori sensitif: folder `/CV-Pelamar` tidak tampil pada daftar berkas akun `HRD-Manager`. |
| 15 | `15-blokir-cv-manajer-tautan.png` | Kontrol Akses (RBAC) | Bukti penolakan akses langsung menuju berkas di dalam `/CV-Pelamar` saat dibuka menggunakan akun `HRD-Manager`. |
| 16 | `16-tailscale-share-asisten.png` | Verifikasi Asisten | Bukti pembagian akses node Tailscale (`nusantara-logistik-srv`) kepada akun asisten praktikum untuk keperluan pengujian langsung. |
