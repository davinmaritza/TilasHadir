<div align="center">
  <img src="public/logo.svg" width="72" height="72" alt="TilasHadir logo" />
  <h1>TilasHadir</h1>
  <p><strong>Facial Recognition Attendance System · SMKN 13 Bandung</strong></p>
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

## Overview

**TilasHadir** is a web-based facial recognition attendance platform built for the Software Engineering (RPL) Lab at SMKN 13 Bandung. Students stand in front of the lab camera to check in automatically—face descriptors are matched against 3-angle enrolled profiles, synced in real time to the kiosk display, and exported into formatted Excel or PDF attendance reports.

---

## Key Features

| Feature | Description |
|---|---|
| **Face Kiosk** | Real-time face detection and matching via webcam with 3-angle enrollment (front, left, right) |
| **Live SSE Updates** | Attendance cards and status updates stream to connected clients via Server-Sent Events |
| **Excel & PDF Reports** | Export daily, monthly, or custom date-range attendance recaps per class or across all classes |
| **Admin Console** | Manage students, teachers, class rosters, schedules, gallery items, and news ticker announcements |
| **TV Kiosk Mode** | Full-screen entrance display combining live attendance cards, photo gallery, and schedule info |
| **Role-Based Access** | Separate access levels for super admin, admin, and teacher accounts with password management |

---

## Architecture

```text
Browser (React 19 + Vite 8 + Tailwind CSS v4)
        │  REST API + SSE
        ▼
Express Server (Bun Runtime)
        ├── /api/auth        JWT authentication + bcrypt
        ├── /api/attendance  Face match logging → PostgreSQL
        ├── /api/reports     CSV / XLSX / PDF export engine
        ├── /api/students    Student CRUD + 3-angle enrollment
        └── /events          Server-Sent Events (SSE) stream
        │
        ▼
PostgreSQL 16 (Docker)
        └── absensi-backup   Automated daily pg_dump
```

### Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19 · Vite 8 · Tailwind CSS v4 · TypeScript |
| **Backend** | Bun · Express · JWT · bcrypt |
| **Database** | PostgreSQL 16 (Docker) |
| **Biometrics** | `face-api.js` (SSD MobileNet detection + 128-d FaceNet descriptors) |
| **Reporting** | ExcelJS (`.xlsx`) · `pdf-lib` (`.pdf`) · CSV |
| **Infrastructure** | Docker Compose (`absensi-wajah`, `absensi-db`, `absensi-backup`) |

---

## Getting Started

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) 4.x+
- [Bun](https://bun.sh/) 1.x+
- Node.js 20+ (optional tooling)

### Local Development

```bash
# 1. Clone the repository
git clone https://github.com/davinmaritza/TilasHadir.git
cd TilasHadir

# 2. Configure environment variables
cp .env.example .env
# Fill in POSTGRES_PASSWORD, JWT_SECRET, SCHOOL_NAME, etc.

# 3. Start PostgreSQL container
docker compose up -d absensi-db

# 4. Run database migration
bun run migrate:firebase

# 5. Start the development server
bun run dev
```

Open `http://localhost:5173` and sign in using an Admin or Teacher account.

### Full Docker Deployment

```bash
docker compose up -d
```

---

## Scripts

```bash
bun run dev          # Start Vite + Express development server
bun run build        # Build production client bundle into dist/
bun run typecheck    # Run strict TypeScript type checking
bun test             # Run automated unit & integration tests (36 tests)
```

---

## Project Structure

```text
TilasHadir/
├── src/
│   ├── components/
│   │   ├── layout/          # AppShell, LoginView
│   │   ├── admin/           # Admin console tabs (students, users, attendance, gallery, news, settings)
│   │   └── kiosk/           # TV Kiosk panels
│   ├── hooks/               # useCameraStream, useSchoolData
│   └── lib/                 # faceMatcher, faceRecognition
├── server/
│   ├── routes/              # auth, attendance, students, content
│   ├── reportUtils.ts       # Date range & query parsing
│   └── reportRenderers.ts   # CSV, XLSX, and PDF generation
├── scripts/qa/              # Automated test suite (36 tests across 6 files)
├── docs/                    # Architecture, product, and design documentation
└── public/
    ├── logo.svg             # Primary brand mark (#2362E4)
    ├── logo-white.svg       # Reversed mark for dark surfaces
    ├── logo-mono.svg        # Monochrome mark for print
    └── favicon.svg          # SVG browser favicon
```

---

## Documentation

| Document | Description |
|---|---|
| [`docs/ARSITEKTUR.md`](docs/ARSITEKTUR.md) | System architecture layers and Architecture Decision Records (ADRs) |
| [`docs/PRD.md`](docs/PRD.md) | Product Requirements Document |
| [`docs/SRS.md`](docs/SRS.md) | Software Requirements Specification (functional & non-functional) |
| [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) | Color tokens, typography, shapes, and accessibility baseline |
| [`docs/PROJECT_DESIGN.md`](docs/PROJECT_DESIGN.md) | Directory structure and data-flow diagrams |
| [`docs/TDD.md`](docs/TDD.md) | Technical Design Document (API contracts, biometric pipeline, test strategy) |
| [`docs/UI_DESIGN.md`](docs/UI_DESIGN.md) | Screen inventory, component breakdown, and responsive rules |
| [`docs/TODO.md`](docs/TODO.md) | Engineering backlog and completion status |

---

## Contributing

Contributions for bug fixes, performance improvements, and accessibility enhancements are welcome:

1. Fork this repository
2. Create a feature branch (`git checkout -b feat/your-feature`)
3. Verify type checks and tests pass (`bun run typecheck && bun test`)
4. Open a Pull Request against `main`

---

## License

Internal project for **SMKN 13 Bandung**. Not intended for commercial redistribution.
