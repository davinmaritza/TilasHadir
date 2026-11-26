# Technical Design Document (TDD) — TilasHadir

## 1. Kontrak API Backend (`/api`)

Seluruh endpoint mutasi wajib menyertakan `X-Requested-With: absensi`.

| Grup | Endpoint Utama | Keterangan |
|---|---|---|
| **Health & Events** | `GET /api/health`, `GET /api/events` | Status DB (`{ ok, database }`, tanpa kebocoran error) & stream SSE terautentikasi |
| **Auth** | `GET /api/auth/me`, `POST /api/auth/setup-admin`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/change-password` | Sesi cookie + manajemen password & pemutusan SSE sesi lain |
| **Users** | `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id/role`, `PATCH /api/users/:id/active`, `POST /api/users/:id/reset-password` | Khusus Admin / Super Admin; perubahan role menyinkronkan SSE |
| **Students** | `GET /api/students`, `POST /api/students`, `PATCH /api/students/:id`, `DELETE /api/students/:id`, `POST /api/students/:id/face` | CRUD siswa, foto (`<= 300 KB`), dan pendaftaran vektor wajah 3 sudut (`512` byte/sudut) |
| **Attendance** | `GET /api/attendance`, `POST /api/attendance/scan`, `POST /api/attendance/manual`, `PATCH /api/attendance/:id`, `GET /api/reports/export` | Scan check-in/check-out, input/koreksi manual (backfill `check_in`), dan ekspor XLSX/PDF/CSV |
| **Content** | `GET/PUT /api/settings`, CRUD `/api/news`, `/api/gallery`, `/api/display-items` | Pengaturan sekolah, berita ticker, galeri TV, dan item papan informasi |

## 2. Representasi Biometrik (`server/util.ts`)

- Setiap sudut wajah (`front`, `right`, `left`) direpresentasikan sebagai vektor 128 dimensi `Float32Array`.
- Diserialisasi sebagai `bytea` PostgreSQL berukuran tepat **512 byte** (`128 * 4`).
- Validator menolak panjang selain 128, nilai `NaN`/`Infinity`, atau komponen di luar rentang wajar.

## 3. Skema Database Inti (`server/migrations/`)

- `001_init.sql`: `users`, `sessions`, `settings`, `students`, `attendance`, `news`, `gallery`.
- `002_display_items.sql`: tabel `display_items` (jadwal, agenda, prestasi, sponsor, karya).
- `003_tv_board_start.sql` – `005_tv_board_enabled.sql`: konfigurasi jam tayang, tema, dan toggle papan info TV pada `settings`.

## 4. Pipeline Laporan (`server/reportUtils.ts` & `server/reportRenderers.ts`)

- `parseReportQuery`: Menangani mode `daily`, `monthly` (termasuk validasi tahun kabisat), dan `period` (maksimal `400` hari).
- `renderCsvBuffer`: Menambahkan UTF-8 BOM, meng-escape kutip, dan menetralkan formula injection (`=`, `+`, `-`, `@`, tab, CR) via `csvCell`.
- `renderXlsxBuffer`: Workbook `ExcelJS` dengan `creator = 'TilasHadir'`, warna status, dan sanitasi `safeCell`.
- `renderPdfBuffer`: Dokumen `PDFKit` (portrait untuk harian/periode, landscape untuk matriks 31 hari) lengkap dengan logo sekolah dari `server/assets/logo.jpg`.

## 5. Strategi Pengujian (`scripts/qa/`)

| File Test | Cakupan |
|---|---|
| `faceMatcher.test.ts` | Pencocokan 3 sudut wajah & filter siswa tidak aktif |
| `tvKioskLogic.test.ts` | Antrean kartu TV, jeda kedip, transisi galeri/papan info, simulasi 300 siswa |
| `serverUtil.test.ts` | Validator input, round-trip Float32 512 byte, magic-byte gambar, `csvCell`/`safeCell`, `validateCsrfHeaders`, `RateLimiter` |
| `serverReports.test.ts` | `reportUtils` + generasi nyata CSV, XLSX (`ExcelJS`), dan PDF (`PDFKit`) |
| `serverHttp.test.ts` | Server Express lokal ephemeral: CSRF/Origin, mapping 400/413/429 |
| `frontendClient.test.ts` | Mapping username/email sekolah, validasi password, normalisasi tanggal `Asia/Jakarta` |
