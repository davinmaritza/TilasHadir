# Absensi Wajah SMKN 13 Bandung (v2 · PostgreSQL)

Absensi siswa berbasis pengenalan wajah (face-api.js) dengan kiosk kamera, dashboard laporan, dan panel admin.
Versi 2 memindahkan data dari **Firebase** ke **PostgreSQL** dengan backend sendiri (Bun + Express).

## Arsitektur

```
Browser (React + face-api) ──HTTPS──> cloudflared ──> absensi-wajah :3000 (Bun/Express)
                                                         ├─ REST API  /api/*
                                                         ├─ Realtime  /api/events (SSE)
                                                         └─ File statis (dist)
                                                      absensi-db (PostgreSQL 16, tidak diekspos)
                                                      absensi-backup (pg_dump harian -> ./backups)
```

| Service          | Port host | Keterangan                                  |
|------------------|-----------|---------------------------------------------|
| `absensi-wajah`  | **8019**  | Aplikasi web + API (ubah via `APP_PORT`)     |
| `absensi-db`     | –         | PostgreSQL, hanya di jaringan internal docker |
| `absensi-backup` | –         | Backup otomatis ke `./backups`               |

## Deploy

```bash
cp .env.example .env
nano .env                       # isi POSTGRES_PASSWORD & ADMIN_PASSWORD
docker compose up -d --build
curl localhost:8019/api/health
```

Login pertama: username `admin` + `ADMIN_PASSWORD` dari `.env`. **Segera ganti password** lewat tombol "Ganti Password".

> Kamera browser hanya jalan di **HTTPS** (atau localhost). Arahkan domain cloudflared ke `http://<ip-server>:8019`.

## Migrasi data dari Firebase (sekali jalan)

Isi `FIREBASE_USERNAME` / `FIREBASE_PASSWORD` (akun admin di aplikasi lama) di `.env`, lalu:

```bash
docker compose --profile migrate run --rm absensi-migrate
```

Yang dipindah: siswa (+ vektor & foto wajah), absensi, pengaturan, berita, galeri. Dump mentah tersimpan di
`backups/firebase-dump-*.json`. Akun login **tidak** bisa dipindah (password Firebase terenkripsi) → buat ulang akun guru.
Import ulang dari file dump: `FROM_JSON=/backups/firebase-dump-xxx.json`.

## Backup & restore

```bash
ls backups/                                             # absensi-YYYYmmdd-HHMMSS.sql.gz
gunzip -c backups/absensi-XXXX.sql.gz | docker exec -i absensi-db psql -U absensi -d absensi
```

## Keamanan

- Password di-hash **argon2id**; minimal 8 karakter berisi huruf + angka.
- Sesi berbasis cookie `HttpOnly` + `SameSite=Lax` (+ `Secure` otomatis di HTTPS). Token disimpan sebagai hash SHA-256.
- Proteksi brute force: rate limit per IP & per akun, akun terkunci 15 menit setelah 5x salah password.
- Proteksi CSRF (header wajib + cek Origin), security header (CSP, X-Frame-Options, HSTS, dll).
- RBAC di server: **Administrator Utama** (kelola akun) › **Admin** (kelola data) › **Guru** (kiosk & laporan).
- Jam & status absen ditentukan **server** (zona Asia/Jakarta), vektor wajah **diverifikasi ulang di server**.
- Validasi input + verifikasi magic bytes gambar, constraint di database, anti CSV-injection pada ekspor.
- Ganti/reset password & nonaktifkan guru langsung memutus sesi lama. Semua perubahan tercatat di `audit_logs`.
- Container app read-only, non-root, `no-new-privileges`; port database tidak diekspos.

## Performa

- Vektor wajah disimpan `bytea` Float32 (512 byte) dan dikirim base64 (~3x lebih kecil dari JSON).
- Foto siswa/galeri dilayani lewat `/api/media/...` dengan cache browser 1 tahun (URL berversi), tidak ikut di JSON.
- Realtime SSE mengirim **delta** (1 baris berubah), bukan seluruh data. Reload otomatis saat koneksi pulih.
- Absensi dimuat per jendela tanggal (default 62 hari), diperluas otomatis saat memilih tanggal lama.
- Index database untuk query harian/kelas, unique index anti absen ganda, insert batch saat impor.
- Gzip, code splitting (face-api hanya dimuat di halaman kamera), pool koneksi DB, cache sesi in-memory.

## Fitur baru

- Rekap bulanan per siswa (CSV H/T/I/S/A) di Dashboard.
- Tombol "Tandai Alpa" untuk siswa yang belum absen.
- Ganti password sendiri, reset password & hapus akun (Administrator Utama).
- Catatan otomatis "Pulang sebelum jam pulang"; scan masuk otomatis memperbarui status Alpa → Hadir/Terlambat.
- Indikator status sinkron realtime.

## Development

```bash
bun install
docker run -d --name pg -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:16-alpine
DATABASE_URL=postgres://postgres:dev@localhost:5432/postgres ADMIN_PASSWORD=Admin12345 bun run dev:server
bun run dev        # http://localhost:5173 (proxy /api -> :3000)
bun run typecheck
```

## Ringkasan API

| Method | Endpoint | Akses |
|---|---|---|
| POST | `/api/auth/login`, `/api/auth/logout`, `/api/auth/change-password` | publik / login |
| GET | `/api/students`, `/api/attendance?from=&to=`, `/api/settings`, `/api/news`, `/api/gallery` | login |
| POST | `/api/attendance/scan` | login (kiosk) |
| POST/PUT/DELETE | `/api/students*`, `/api/attendance*`, `/api/news*`, `/api/gallery*`, `PUT /api/settings` | admin |
| GET/POST/PATCH/DELETE | `/api/users*` | Administrator Utama |
| GET | `/api/reports/monthly.csv?month=YYYY-MM`, `/api/reports/summary` | login |
| GET | `/api/events` (SSE), `/api/health` | login / publik |
