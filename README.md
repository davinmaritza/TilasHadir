<div align="center">
  <img src="public/logo.svg" width="72" height="72" alt="TilasHadir logo" />
  <h1>TilasHadir</h1>
  <p><strong>Sistem Presensi Wajah · SMKN 13 Bandung</strong></p>
  <p>
    <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/Bun-1.x-F9F1E1?style=flat-square&logo=bun&logoColor=black" alt="Bun" />
    <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
  </p>
  <p>
    <img src="https://img.shields.io/badge/tests-36_passing-22C55E?style=flat-square" alt="36 tests passing" />
    <img src="https://img.shields.io/badge/build-passing-22C55E?style=flat-square" alt="build passing" />
    <img src="https://img.shields.io/badge/license-internal-6B7280?style=flat-square" alt="internal" />
  </p>
</div>

---

## Tentang Proyek

TilasHadir adalah sistem presensi berbasis face recognition untuk Lab RPL SMKN 13 Bandung. Siswa cukup berdiri di depan kamera — sistem mendeteksi wajah, mencocokkan dengan data enroll, dan mencatat kehadiran secara otomatis. Semua data tersinkron real-time dan dapat diekspor ke Excel atau PDF kapan saja.

---

## Fitur Utama

| # | Fitur | Keterangan |
|---|---|---|
| 1 | **Kiosk Wajah** | Deteksi & pengenalan wajah via kamera lab. Enroll dari 3 sudut (depan, kiri, kanan) untuk akurasi optimal |
| 2 | **Realtime SSE** | Kartu kehadiran muncul di layar TV kiosk tanpa refresh, menggunakan Server-Sent Events |
| 3 | **Laporan Excel & PDF** | Ekspor rekap harian, bulanan, atau per periode — per kelas, semua kelas, atau per siswa |
| 4 | **Panel Admin** | Kelola siswa, guru, kelas, jadwal pelajaran, berita teks berjalan (news ticker) |
| 5 | **TV Kiosk** | Tampilan fullscreen untuk layar besar di pintu masuk lab: galeri kehadiran, papan info, jam pelajaran |
| 6 | **Manajemen Akun** | Multi-role (super admin, admin, guru). Ganti password, reset siswa |

---

## Arsitektur

```
Browser (React 19 + Vite 8)
        │  REST + SSE
        ▼
Express Server (Bun runtime)
        │
        ├── /api/auth        JWT + bcrypt
        ├── /api/attendance  Face match → PostgreSQL
        ├── /api/reports     CSV / XLSX / PDF renderer
        ├── /api/students    CRUD + foto enroll
        └── /events          Server-Sent Events stream
        │
        ▼
PostgreSQL 16 (Docker)
        │
        └── absensi-backup   Daily pg_dump
```

**Stack lengkap:**

| Layer | Teknologi |
|---|---|
| Frontend | React 19 · Vite 8 · Tailwind CSS v4 · TypeScript |
| Backend | Bun · Express · JWT · bcrypt |
| Database | PostgreSQL 16 (Docker) |
| AI/ML | face-api.js — SSD MobileNet (deteksi) + FaceNet 128-d (pengenalan) |
| Laporan | ExcelJS (XLSX) · pdf-lib (PDF) |
| Infra | Docker Compose · pg_dump backup |

---

## Memulai

### Prasyarat

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) ≥ 4.x
- [Bun](https://bun.sh/) ≥ 1.x
- Node.js ≥ 20 (untuk tooling)

### Instalasi

```bash
# 1. Clone
git clone https://github.com/davinmaritza/TilasHadir.git
cd TilasHadir

# 2. Konfigurasi environment
cp .env.example .env
# Edit .env — isi POSTGRES_PASSWORD, JWT_SECRET, SCHOOL_NAME, dll.

# 3. Jalankan database
docker compose up -d absensi-db

# 4. Migrasi skema
bun run migrate:firebase

# 5. Jalankan server + frontend
bun run dev
```

Buka `http://localhost:5173` — login dengan akun Admin atau Guru.

### Docker full stack

```bash
docker compose up -d
# Frontend + Backend: http://localhost:3000
# Database: localhost:5432
```

---

## Perintah

```bash
bun run dev          # Dev server (Vite + Express, hot reload)
bun run build        # Production build → dist/
bun run typecheck    # TypeScript strict check
bun test             # 36 unit & integration tests
```

---

## Struktur Proyek

```
TilasHadir/
├── src/
│   ├── components/
│   │   ├── layout/          # AppShell, LoginView
│   │   ├── admin/           # Tab-tab panel admin
│   │   └── kiosk/           # TV Kiosk panels
│   ├── hooks/               # useCameraStream, useSchoolData
│   └── lib/                 # faceMatcher, faceRecognition
├── server/
│   ├── routes/              # auth, attendance, students, reports, content
│   ├── reportUtils.ts       # Date range, query parsing
│   └── reportRenderers.ts   # CSV / XLSX / PDF generation
├── scripts/qa/              # 36 unit & integration tests
├── docs/                    # Dokumentasi teknis & produk
│   ├── ARSITEKTUR.md
│   ├── PRD.md
│   ├── SRS.md
│   ├── DESIGN_SYSTEM.md
│   ├── TDD.md
│   ├── UI_DESIGN.md
│   └── TODO.md
└── public/
    ├── logo.svg             # TilasHadir logo (brand blue)
    ├── logo-white.svg       # Reversed, untuk background gelap
    └── favicon.svg          # Favicon SVG
```

---

## Dokumentasi

| Dokumen | Deskripsi |
|---|---|
| [ARSITEKTUR.md](docs/ARSITEKTUR.md) | Diagram layer sistem, ADR, keputusan teknis |
| [PRD.md](docs/PRD.md) | Product Requirements Document |
| [SRS.md](docs/SRS.md) | Software Requirements Specification (FR + NFR) |
| [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Token warna, tipografi, shape, aksesibilitas |
| [TDD.md](docs/TDD.md) | Technical Design — API contract, pipeline biometrik |
| [UI_DESIGN.md](docs/UI_DESIGN.md) | Inventaris layar & komponen, aturan responsif |
| [TODO.md](docs/TODO.md) | Backlog dan status pengerjaan |

---

## Kontribusi

Proyek ini dikembangkan untuk kebutuhan internal SMKN 13 Bandung.  
Pull request diterima untuk perbaikan bug, peningkatan performa, dan aksesibilitas.

1. Fork repo ini
2. Buat branch fitur: `git checkout -b feat/nama-fitur`
3. Pastikan semua test pass: `bun test`
4. Buat Pull Request ke `main`

---

## Lisensi

Internal — SMKN 13 Bandung. Tidak untuk distribusi komersial.
