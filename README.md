<div align="center">
  <img src="public/logo.svg" width="72" height="72" alt="TilasHadir logo" />
  <h1>TilasHadir</h1>
  <p><strong>Check in with a glance. Export class attendance in seconds.</strong></p>
  <p>Face-recognition attendance for the RPL Lab at SMKN 13 Bandung.</p>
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
    <img src="https://img.shields.io/badge/license-MIT-2362E4?style=flat-square" alt="MIT License" />
  </p>
</div>

---

## Why TilasHadir

Roll calls eat into lab time, and paper sheets end up retyped into spreadsheets at the end of the month.

With **TilasHadir**, students step in front of the lab camera and get marked present automatically. Teachers see check-ins appear live on the dashboard and download ready-to-print Excel or PDF recaps in one click.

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

## What It Does

- **Hands-Free Face Check-In** — Students look at the lab camera and get recorded automatically. Each profile stores three face angles (front, left, and right) so recognition holds up across everyday lighting and head turns.
- **Live Attendance Dashboard** — Check-ins stream straight to the dashboard via Server-Sent Events (SSE). Filter by class or status and spot absent students without refreshing the page.
- **One-Click Excel, PDF & CSV Reports** — Pull daily, monthly, or custom date-range recaps per class, across all classes, or for an individual student—formatted and ready to share.
- **Entrance TV Kiosk** — Turn any lab monitor into an entrance display showing live check-in cards, a photo gallery, active class periods, and a scrolling announcement ticker.
- **Admin & Teacher Console** — Enroll student faces, manage class rosters, update schedules, curate gallery slides, and publish announcements from one place.
- **Role-Based Accounts** — Keep data scoped with separate Super Admin, Admin, and Teacher permissions plus self-service password updates.

---

## Requirements

### Server & Runtime

- **Bun** `>= 1.x` — backend runtime and package manager
- **PostgreSQL** `16` — primary database
- **Docker & Docker Compose** `>= 4.x` — recommended for running the database and daily `pg_dump` backups
- **Node.js** `>= 20` — optional, for auxiliary tooling

### Web Client & Hardware

- **Modern Browser** — Chrome, Edge, Firefox, or Safari with JavaScript and WebGL enabled
- **Webcam / Camera** — needed for Kiosk check-in and 3-angle face enrollment
- **HTTPS or `localhost`** — required by browsers to grant `getUserMedia` camera access

### Core Dependencies

- **Frontend:** React 19, Vite 8, Tailwind CSS v4, TypeScript, Lucide Icons, `face-api.js`
- **Backend:** Express, PostgreSQL (`pg`), JWT, `bcryptjs`, ExcelJS, `pdfkit`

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

Open `.env` and set your database credentials and secrets (`POSTGRES_PASSWORD`, `JWT_SECRET`, `SCHOOL_NAME`, etc.).

### 4. Start the database and run migrations

```bash
docker compose up -d absensi-db
bun run migrate:firebase
```

### 5. Start the app

**Development mode:**

```bash
bun run dev
```

Open `http://localhost:5173` and sign in with an Admin or Teacher account.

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

Licensed under the [MIT License](LICENSE).
