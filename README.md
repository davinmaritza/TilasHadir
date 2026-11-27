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

## Screenshots

<table>
  <tr>
    <td width="70%">
      <strong>Desktop View</strong><br />
      <img src="docs/screenshots/login-desktop.png" alt="TilasHadir Desktop Login" />
    </td>
    <td width="30%">
      <strong>Mobile View</strong><br />
      <img src="docs/screenshots/login-mobile.png" alt="TilasHadir Mobile Login" />
    </td>
  </tr>
</table>

---

## Features

- **Face Recognition Kiosk** — Real-time face detection and matching via lab webcam using 3-angle enrollment (front, left, and right) for reliable recognition.
- **Live Dashboard & SSE Sync** — Attendance counts, class breakdowns, and check-in logs update automatically via Server-Sent Events without page refreshes.
- **Excel, PDF & CSV Reports** — Export daily, monthly, or custom date-range attendance recaps per class, across all classes, or per individual student.
- **TV Kiosk Display** — Full-screen entrance display combining live attendance cards, photo gallery slides, class schedule status, and a scrolling news ticker.
- **Admin Console** — Manage student records, 3-angle face enrollment, teacher/admin accounts, class rosters, gallery media, news ticker items, and kiosk settings.
- **Role-Based Access** — Separate permissions for Super Admin, Admin, and Teacher roles with built-in password management.

---

## Requirements

### Server & Runtime

- **Bun** `>= 1.x` (backend runtime & package manager)
- **PostgreSQL** `16` (primary relational database)
- **Docker & Docker Compose** `>= 4.x` (recommended for database and automated `pg_dump` backups)
- **Node.js** `>= 20` (optional, for auxiliary tooling)

### Web Client & Hardware

- **Modern Browser** — Chrome, Edge, Firefox, or Safari with JavaScript and WebGL enabled
- **Webcam / Camera** — Required for Kiosk check-in and 3-angle face enrollment
- **HTTPS or `localhost`** — Required by browsers to grant `getUserMedia` camera permissions

### Core Dependencies

- **Frontend:** React 19, Vite 8, Tailwind CSS v4, TypeScript, Lucide Icons, `face-api.js`
- **Backend:** Express, PostgreSQL (`pg`), JWT, `bcryptjs`, ExcelJS, `pdf-lib`

---

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/davinmaritza/TilasHadir.git
cd TilasHadir
```

### 2. Install dependencies

```bash
bun install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in your database credentials and secrets (`POSTGRES_PASSWORD`, `JWT_SECRET`, `SCHOOL_NAME`, etc.).

### 4. Start the database & run migrations

```bash
docker compose up -d absensi-db
bun run migrate:firebase
```

### 5. Run the application

**Development mode:**

```bash
bun run dev
```

Open `http://localhost:5173` in your browser and sign in with an Admin or Teacher account.

**Full Docker deployment:**

```bash
docker compose up -d
```

---

## Useful Commands

```bash
bun run dev          # Start Vite + Express development server
bun run build        # Build production client bundle into dist/
bun run typecheck    # Run strict TypeScript type checking
bun test             # Run automated unit & integration tests (36 tests)
```

---

## Documentation

| Document | Description |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | Product Requirements Document |
| [`docs/SRS.md`](docs/SRS.md) | Software Requirements Specification (functional & non-functional) |
| [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) | Color tokens, typography, shapes, and accessibility baseline |
| [`docs/PROJECT_DESIGN.md`](docs/PROJECT_DESIGN.md) | Directory structure and data-flow overview |
| [`docs/TDD.md`](docs/TDD.md) | Technical Design Document (API contracts, biometric pipeline, test strategy) |
| [`docs/UI_DESIGN.md`](docs/UI_DESIGN.md) | Screen inventory, component breakdown, and responsive rules |
| [`docs/TODO.md`](docs/TODO.md) | Engineering backlog and completion status |

---

## License

Internal project for **SMKN 13 Bandung**. Not intended for commercial redistribution.
