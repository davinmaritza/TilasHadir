# Arsitektur Sistem — TilasHadir (v2)

> Sistem Presensi Wajah SMKN 13 Bandung · Lab Rekayasa Perangkat Lunak (RPL)

## 1. Gambaran Umum

TilasHadir v2 adalah aplikasi web **single-service full-stack** yang menyajikan frontend SPA React, REST API, realtime Server-Sent Events (SSE), dan PostgreSQL 16 dalam satu unit deployment Docker Compose.

```
[Browser / Kiosk / TV]
   │  HTTPS / HTTP (port 8019 -> 3000)
   ▼
[Bun + Express Server (server/index.ts)]
   ├── Static SPA + Model face-api (/models, /assets)
   ├── REST API (/api/*) + CSRF & Rate Limiter
   ├── SSE Stream (/api/events)
   ├── Report Engine (server/reports.ts -> ExcelJS / PDFKit / CSV)
   └── PostgreSQL 16 (server/db.ts, container absensi-db)
```

## 2. Lapisan Sistem

### A. Frontend (`src/`)
- **Runtime & UI**: React 19, Vite 8, Tailwind CSS v4.
- **Biometrik Klien**: `@vladmandic/face-api` dijalankan lokal di browser menggunakan model di `public/models/` untuk menghasilkan vektor wajah 128-dimensi (`Float32Array`, 512 byte).
- **Lapisan Data**: `src/lib/api.ts` (fetch wrapper dengan header `X-Requested-With: absensi`) + `src/lib/dataService.ts` + `src/hooks/useSchoolData.ts` (sinkronisasi state via SSE `/api/events`).
- **Tampilan Utama**:
  - `LoginView` (`src/components/layout/LoginView.tsx`): Login username/password dan aktivasi Admin Utama pertama kali.
  - `AppShell` (`src/components/layout/AppShell.tsx`): Sidebar navigasi responsif & header status realtime.
  - `CameraAttendanceView`: Kiosk webcam/foto dengan panduan oval & `FaceEnrollModal` (3 sudut: depan, kanan, kiri).
  - `TvKioskView`: Layar TV pasif dengan rotasi kartu absensi, `KioskGalleryPanel`, dan `TvInfoBoard`.
  - `DashboardView`: Statistik kehadiran harian, breakdown per kelas, filter status, dan ekspor laporan (`ExportReportDialog`).
  - `AdminView`: 7 tab manajemen (Siswa, Kehadiran, Pengguna, Konten Layar, Berita, Galeri, Pengaturan).

### B. Backend (`server/`)
- **Entrypoint**: `server/index.ts` — CSP headers, gzip compression (kecuali `/api/events`), rate limiting, `csrfGuard`, `attachUser`, static SPA fallback.
- **Autentikasi & Sesi**: `server/auth.ts` + `server/routes/auth.ts` — password hash `scrypt`, token sesi acak disimpan sebagai hash SHA-256 di tabel `sessions`, cookie `HttpOnly` + `SameSite=Lax`.
- **Otorisasi Role**:
  - `Administrator Utama` (`is_super_admin = true`, username `admin`): akses penuh termasuk mengelola admin lain.
  - `admin` (`role = 'admin'`): manajemen siswa, guru, absensi manual, konten TV, berita, galeri, pengaturan.
  - `teacher` (`role = 'teacher'`): akses Kiosk, TV, dan Dashboard laporan.
- **Realtime (`server/events.ts`)**: Klien terautentikasi menerima event perubahan data melalui `/api/events`. Mendukung `disconnectUser(userId, exceptSessionId)` saat ganti password/demote dan `updateSseUserRole` saat role berubah.
- **Laporan (`server/reports.ts`, `server/reportUtils.ts`, `server/reportRenderers.ts`)**: Ekspor Harian, Rekap Bulanan (matriks tanggal), dan Rekap Periode dalam format `xlsx`, `pdf`, dan `csv`.

### C. Database (`server/migrations/001_init.sql` .. `005_tv_board_enabled.sql`)
- **PostgreSQL 16** (migrasi otomatis berurutan saat server start):
  - `users`, `sessions`, `settings` (singleton `id = 1`), `students` (vektor `face_front`, `face_right`, `face_left` masing-masing 512 byte + `photo` <= 300 KB), `attendance` (unique index `(student_id, date)`), `news`, `gallery`, dan `display_items`.

## 3. Keputusan Arsitektur Utama

1. **Server-Authoritative Time & Biometric Verification**: Jam masuk/pulang dan status (`Hadir` / `Terlambat`) dihitung di server menggunakan zona waktu `Asia/Jakarta`; kecocokan vektor wajah diverifikasi di server sebelum pencatatan.
2. **Pure Report Pipeline Separation**: `server/reportUtils.ts` dan `server/reportRenderers.ts` dipisahkan dari koneksi DB (`server/db.ts`) agar pembuatan Excel/PDF/CSV dapat diuji secara unit tanpa database aktif.
3. **Append-Only Migrations**: Perubahan skema hanya melalui file baru `server/migrations/NNN_*.sql`; `001_init.sql` tidak diubah.

## 4. Referensi Terkait
- [PROJECT_DESIGN.md](./PROJECT_DESIGN.md)
- [TDD.md](./TDD.md)
- [AI_CONTEXT.md](./ai/AI_CONTEXT.md)
