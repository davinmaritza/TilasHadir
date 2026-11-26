# Software Requirements Specification (SRS) — TilasHadir

## 1. Kebutuhan Fungsional

| ID | Kebutuhan | Sumber Implementasi |
|---|---|---|
| **FR-01** | Sistem harus menyediakan aktivasi akun Administrator Utama (`username = admin`) saat tabel `users` belum memiliki super admin. | `server/routes/auth.ts`, `LoginView.tsx` |
| **FR-02** | Sistem harus memvalidasi login dengan password hash `scrypt`, mencatat percobaan gagal, dan mengunci sementara setelah batas percobaan terlewati. | `server/auth.ts`, `server/routes/auth.ts` |
| **FR-03** | Admin harus dapat mendaftarkan, mengubah, menonaktifkan siswa, serta menyimpan hingga 3 vektor wajah (`face_front`, `face_right`, `face_left`) masing-masing tepat 512 byte (`128 x Float32`). | `server/routes/students.ts`, `FaceEnrollModal.tsx` |
| **FR-04** | Kiosk harus mendukung pemindaian `check_in` dan `check_out`; pencatatan `check_in` mencegah duplikasi per siswa per hari melalui indeks unik `(student_id, date)`. | `server/migrations/001_init.sql`, `server/routes/attendance.ts` |
| **FR-05** | Koreksi manual status absensi menjadi `Hadir` atau `Terlambat` harus mengisi `check_in` jika sebelumnya `NULL` (`coalesce`). | `server/routes/attendance.ts` |
| **FR-06** | Perubahan data siswa, absensi, berita, galeri, konten TV, dan pengaturan harus disiarkan ke klien aktif lewat SSE `/api/events`. | `server/events.ts`, `src/hooks/useSchoolData.ts` |
| **FR-07** | Perubahan password harus memutus sesi SSE perangkat lain milik user yang sama; penurunan role ke `teacher` harus memutus/menyinkronkan sesi SSE terkait. | `server/events.ts`, `server/routes/auth.ts` |
| **FR-08** | Sistem harus mengekspor laporan Harian, Bulanan, dan Periode dalam format `xlsx`, `pdf`, dan `csv` dengan sanitasi formula CSV/Excel. | `server/reports.ts`, `server/reportRenderers.ts`, `server/util.ts` |

## 2. Kebutuhan Non-Fungsional

### Keamanan
- **NFR-SEC-01**: Semua request non-safe (`POST`, `PUT`, `PATCH`, `DELETE`) ke `/api/*` wajib menyertakan header `X-Requested-With: absensi` dan lolos pemeriksaan kesesuaian host `Origin`/`Referer` (`csrfGuard`).
- **NFR-SEC-02**: Payload gambar diunggah sebagai data URL tervalidasi magic bytes (`JPEG`, `PNG`, `WebP`) dengan batas ukuran ketat (`photo <= 300 KB`).
- **NFR-SEC-03**: Endpoint publik `/api/health` tidak boleh membocorkan detail error internal database ke klien.
- **NFR-SEC-04**: Header keamanan HTTP aktif (`CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy: camera=(self)`).

### Aksesibilitas & Mobile
- **NFR-A11Y-01**: Target kesesuaian WCAG 2.2 Level AA: kontras teks >= 4.5:1, label eksplisit pada input form, `role="alert"` pada pesan galat, `focus-visible` jelas, dan dukungan `prefers-reduced-motion`.
- **NFR-MOB-01**: Input di perangkat sentuh (`pointer: coarse`) minimal `16px` untuk mencegah auto-zoom iOS Safari; layout shell menggunakan `100dvh` dan `viewport-fit=cover`.

### Kinerja & Keandalan
- **NFR-PERF-01**: Rate limiter API (`/api/*`) dan kompresi gzip aktif (dikecualikan pada stream SSE `/api/events`).
- **NFR-REL-01**: Skema database bermigrasi otomatis secara idempoten saat startup dari `server/migrations/NNN_*.sql`.
