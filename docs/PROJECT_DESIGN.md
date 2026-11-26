# Project Design — TilasHadir

## 1. Struktur Direktori

```
absensi-tilas/
├── public/models/             # 8 file model bobot @vladmandic/face-api
├── server/
│   ├── index.ts               # Server Express, CSP, compression, static SPA
│   ├── db.ts                  # Koneksi PostgreSQL 16 + runner migrasi
│   ├── auth.ts                # scrypt, session cookie, csrfGuard, requireAuth/Admin
│   ├── events.ts              # SSE client registry & broadcast perubahan
│   ├── util.ts                # Validator, codec Float32, magic-byte image, csvCell/safeCell, RateLimiter
│   ├── reports.ts             # Builder model laporan dari PostgreSQL
│   ├── reportUtils.ts         # Helper tanggal, query, ringkasan (tanpa DB)
│   ├── reportRenderers.ts     # Renderer CSV, XLSX (ExcelJS), PDF (PDFKit)
│   ├── routes/                # auth.ts, students.ts, attendance.ts, content.ts
│   └── migrations/            # 001_init.sql .. 005_tv_board_enabled.sql
├── src/
│   ├── App.tsx                # Root state & routing tampilan
│   ├── hooks/                 # useCameraStream.ts, useSchoolData.ts
│   ├── lib/                   # api.ts, auth.ts, dataService.ts, faceMatcher.ts, faceRecognition.ts, tvKioskLogic.ts
│   └── components/
│       ├── layout/            # LoginView.tsx, AppShell.tsx
│       ├── kiosk/             # KioskGalleryPanel.tsx, KioskTodayList.tsx
│       └── admin/             # AdminStudentsTab, AdminAttendanceTab, AdminUsersTab, AdminNewsTab, AdminGalleryTab, AdminSettingsTab
├── scripts/qa/                # 6 suite pengujian otomatis (`bun test`)
└── docs/                      # Dokumentasi proyek & konteks AI
```

## 2. Aliran Data Utama

### Alur Presensi Wajah (Kiosk)
1. `useCameraStream` menangkap frame webcam dan menjalankan `face-api` untuk mengekstrak descriptor `Float32Array(128)`.
2. `faceMatcher.ts` melakukan pencocokan awal di klien untuk respons cepat UI dan logika antrean (`tvKioskLogic.ts`).
3. Klien mengirim descriptor ke `POST /api/attendance/scan` (disertai header CSRF `X-Requested-With: absensi`).
4. Server memverifikasi ulang jarak Euclidean terhadap `face_front`/`face_right`/`face_left` di PostgreSQL, menghitung jam `Asia/Jakarta`, menentukan `Hadir`/`Terlambat`, menyimpan baris `attendance`, lalu memancarkan event SSE ke seluruh klien aktif.

### Alur Ekspor Laporan
1. Pengguna memilih tipe (`daily`, `monthly`, `period`), rentang/tanggal, kelas, dan format (`xlsx`, `pdf`, `csv`) di `ExportReportDialog`.
2. Backend memvalidasi parameter via `parseReportQuery`, memuat data di `buildModel` (`server/reports.ts`), lalu merender buffer lewat `renderCsvBuffer` / `renderXlsxBuffer` / `renderPdfBuffer`.

## 3. Keamanan & Operasional

- **Cookie Sesi**: `HttpOnly`, `SameSite=Lax`, token acak di-hash SHA-256 sebelum disimpan di tabel `sessions`.
- **Proteksi CSRF**: Kombinasi custom header `X-Requested-With: absensi` dan verifikasi host `Origin`/`Referer` (mendukung multi-hop proxy `X-Forwarded-Host`).
- **Deployment**: Docker Compose (`absensi-wajah` pada port host `8019` -> container `3000`, `absensi-db` PostgreSQL 16 internal, `absensi-backup` `pg_dump` harian ke `./backups`).
