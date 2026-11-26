# Daftar Tugas & Backlog — TilasHadir

> Status per `2026-11-26`. Untuk konteks sesi terbaru lihat [AI_CONTEXT.md](./ai/AI_CONTEXT.md).

## Selesai (Terverifikasi Lokal)

- [x] Modularisasi frontend (`App.tsx`, `layout/`, `kiosk/`, `admin/`, `hooks/`, `faceMatcher.ts`).
- [x] Redesign UI `LoginView`, `AppShell` (sidebar gelap), `DashboardView`, `ChangePasswordModal`, dan `ExportReportDialog`.
- [x] Perbaikan `mobile-native` (`viewport-fit=cover`, `100dvh`, `16px` input touch, `touch-action: manipulation`, gating `:hover` di pointer presisi, safe-area insets).
- [x] Audit `/copywriting` & `/no-ai-slop` pada `LoginView` dan `DashboardView` (menghapus klaim statistik fiktif).
- [x] Penguatan backend: redaksi error DB di `/api/health`, sinkronisasi `sessionId`/role di SSE, backfill `check_in` saat ubah status manual ke `Hadir`/`Terlambat`, konsolidasi helper keamanan & CSV di `server/util.ts`.
- [x] Pemisahan `server/reportUtils.ts` dan `server/reportRenderers.ts` (`wb.creator = 'TilasHadir'`).
- [x] Suite QA otomatis `bun test`: **36 pass, 0 fail** di `scripts/qa/` (`faceMatcher`, `tvKioskLogic`, `serverUtil`, `serverReports`, `serverHttp`, `frontendClient`).
- [x] `bun run typecheck` dan `bun run build` lulus tanpa error.

## Prioritas Berikutnya

### 1. Identitas Visual (Logo)
- [ ] Review 3 konsep logo TilasHadir (checkpoint konsep) dan pilih satu arah desain.
- [ ] Setelah konsep dipilih: bangun kit logo lengkap (varian warna, mono, putih, favicon, app-icon, panduannya) dan pasang ke aplikasi (`index.html`, `LoginView`, `AppShell`).

### 2. Git & Pull Request
- [ ] Buat branch kerja baru, commit perubahan yang terverifikasi, dan buka Pull Request ke `https://github.com/iAngga/absensi-tilas`.

### 3. Staging & Pengujian Integrasi Server (Butuh PostgreSQL 16 + Webcam)
- [ ] Uji autentikasi sesi live (`POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password` memutus SSE perangkat lain).
- [ ] Uji `POST /api/attendance/scan` dan `POST /api/attendance/manual` + `PATCH /api/attendance/:id` (verifikasi backfill `check_in`).
- [ ] Uji unduh laporan `GET /api/reports/export` (Harian, Bulanan, Periode — XLSX, PDF, CSV) dari server aktif.
- [ ] Uji E2E browser terautentikasi untuk `DashboardView`, `CameraAttendanceView` (pendaftaran 3 sudut + scan), `TvKioskView`, dan 7 tab `AdminView`.
- [ ] Uji perangkat ponsel fisik (iOS Safari / Android Chrome) untuk validasi notch safe-area, keyboard viewport, dan tap responsiveness.
