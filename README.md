# TilasHadir — Absensi Wajah SMKN 13 Bandung

Sistem presensi berbasis face recognition untuk Lab RPL SMKN 13 Bandung.  
Siswa cukup berdiri di depan kamera — kehadiran tercatat otomatis, laporan tersedia langsung.

---

## Fitur

| Fitur | Keterangan |
|---|---|
| **Kiosk Wajah** | Deteksi & pengenalan wajah via kamera lab (3 sudut enroll) |
| **Laporan Excel & PDF** | Ekspor rekap harian / bulanan / periode per kelas |
| **Realtime SSE** | Kartu kehadiran muncul langsung tanpa refresh |
| **Panel Admin** | Kelola siswa, guru, kelas, berita teks berjalan |
| **TV Kiosk** | Tampilan layar besar untuk pintu masuk lab |

---

## Stack

- **Frontend:** React 19 · Vite 8 · Tailwind CSS v4 · TypeScript
- **Backend:** Bun · Express · PostgreSQL 16
- **AI/ML:** face-api.js (SSD MobileNet + FaceNet 128-d descriptor)
- **Infra:** Docker Compose (`absensi-wajah`, `absensi-db`, `absensi-backup`)

---

## Memulai

```bash
# 1. Salin konfigurasi
cp .env.example .env        # isi POSTGRES_PASSWORD, JWT_SECRET, dll.

# 2. Jalankan services
docker compose up -d

# 3. Migrasi database
bun run migrate:firebase     # atau sesuaikan ke migrate script yang tersedia

# 4. Dev server
bun run dev
```

Akses di `http://localhost:5173` — login dengan akun Admin atau Guru.

---

## Perintah Berguna

```bash
bun run typecheck   # TypeScript check
bun test            # 36 test, 0 fail
bun run build       # Production build
```

---

## Struktur Docs

| File | Isi |
|---|---|
| [`docs/ARSITEKTUR.md`](docs/ARSITEKTUR.md) | Diagram layer & ADR |
| [`docs/PRD.md`](docs/PRD.md) | Product Requirements |
| [`docs/SRS.md`](docs/SRS.md) | Software Requirements Spec |
| [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) | Tokens warna, tipografi, shape |
| [`docs/TDD.md`](docs/TDD.md) | Technical Design (API, pipeline) |
| [`docs/UI_DESIGN.md`](docs/UI_DESIGN.md) | Inventaris layar & komponen |
| [`docs/TODO.md`](docs/TODO.md) | Backlog |

---

## Lisensi

Proyek internal SMKN 13 Bandung — tidak untuk distribusi publik.
