# TilasHadir — Vendor-Neutral Project Rules

> **Source of Truth**
> - **Implementation state**: This repository (`absensi-tilas`).
> - **Project knowledge, architecture, decisions, tasks, and memory**: Notion root page **TilasHadir** (synced via authorized Notion connection).
> - **Portable context fallback**: `docs/ai/AI_CONTEXT.md` (used when Notion is unavailable or for cross-AI handoffs).

## 1. Session Start & Runtime Verification

At the start of every session or after switching AI/runtime:

1. Identify the active AI/model, host application, repository scope, execution/validation permissions, and Notion access.
2. Read `docs/ai/PROJECT_RULES.md` (this file).
3. Read `18. AI Context` and `01. Current State` in Notion (or `docs/ai/AI_CONTEXT.md` if Notion is unavailable).
4. Review `05. Project Decisions` before making architectural or schema changes.
5. Inspect the actual repository files relevant to the task before proposing or making edits.
6. Never assume persistent memory or automatic context recovery across sessions or AI tools.

## 2. Standard Workflow

```text
Detect Runtime -> Read Context -> Inspect Repository -> Understand Task -> Plan -> Implement -> Validate -> Update Knowledge -> Sync Notion or Record Pending Sync -> Update Context
```

## 3. Repository & Architecture Conventions

- **Stack**: React 19 + Vite 8 + Tailwind CSS 4 + `@vladmandic/face-api` (`src/`), Bun + Express (`server/`), PostgreSQL 16 (`server/migrations/`).
- **Database Migrations**: Migrations run automatically on server start from `server/migrations/NNN_*.sql`. Always add a new numbered `.sql` file; **never edit `001_init.sql` or already-applied migrations**.
- **Server-Authoritative Logic**: Attendance timestamps, status (`Hadir` / `Terlambat` / `Pulang`), and face descriptor verification (`bytea` 512-byte Float32) must remain server-authoritative (`Asia/Jakarta` timezone).
- **RBAC**: Preserve the 3-tier role hierarchy: `Administrator Utama` (`is_super_admin`) > `admin` > `teacher`.
- **Legacy Code**: Firebase is no longer used in production; do not reintroduce Firebase dependencies (`scripts/migrate-firebase.ts` is kept only for historical one-time migration).
- **Testing**: Pure logic (such as `src/lib/tvKioskLogic.ts`) is tested via `bun test scripts/qa/tvKioskLogic.test.ts`. Run `bun run typecheck` and relevant tests after code changes.

## 4. Production & Infrastructure Guardrails

- **Container Isolation**: The production host runs other unrelated containers. Only touch TilasHadir resources: `absensi-wajah`, `absensi-db`, `absensi-backup`, and volume `absensi-wajah_absensi-pgdata`.
- **Forbidden Commands**: Never run `docker prune`, bring down other projects, or modify files outside this repository.
- **Compose Scope**: Always run `docker compose` commands from the repository root (`app` host port `8019`; PostgreSQL port is intentionally not exposed externally).
- **Backups**: Before destructive schema or data changes, verify a recent backup exists in `./backups`.

## 5. Knowledge & Notion Synchronization Rules

- **Synchronize After Meaningful Changes**: Update affected Notion pages (`01. Current State`, `05. Project Decisions`, `07. Features & Modules`, `12. Known Issues & Technical Debt`, `15. Project Memory`, `17. Tasks & Next Steps`, `18. AI Context`) when behavior, architecture, decisions, or task status changes.
- **Pending Sync Fallback**: If Notion cannot be written to, record pending changes in `docs/ai/PENDING_NOTION_SYNC.md` and mark `Last Successful Notion Sync` separately from `Last Context Update`.
- **Preserve History**: Never delete historical decisions or project memory; mark superseded decisions as `SUPERSEDED` and obsolete memory as `OBSOLETE` or `SUPERSEDED`.
- **No Duplicates**: Reuse existing Notion pages and databases by ID/title; never create competing rule files or duplicate project roots.
- **Factual Reporting**: Report validation results, file paths, and Notion sync status strictly from observed tool output.

## 6. Security & Privacy Rules

- **Never store secrets** (passwords, API keys, tokens, DB credentials, private keys, session cookies, or sensitive personal data) in Notion, `docs/ai/`, logs, or reports. Use placeholders such as `<POSTGRES_PASSWORD>`.
- Preserve CSRF (`X-Requested-With: absensi` + Origin check), `HttpOnly` session cookie hashing (SHA-256), `argon2id` password hashing, rate limiting, and security headers (`CSP`, `X-Frame-Options`, etc.).
