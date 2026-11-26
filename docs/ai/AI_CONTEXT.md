# TilasHadir — Portable AI Context

> This file is the portable repository snapshot of Notion `18. AI Context`.
> If Notion is accessible, treat Notion `18. AI Context` as the primary synchronized context and reconcile any differences.

## Project Identity & Scope

- **Project Name**: TilasHadir (Absensi Wajah SMKN 13 Bandung v2)
- **Repository Root**: `c:\Users\Despair\Documents\pc\repos\absensi-tilas`
- **Branch / Base Commit**: `main` @ `568220b` (uncommitted frontend + backend refactoring, hardening, and QA expansion)
- **Rules Source**: `docs/ai/PROJECT_RULES.md`

## Current Objective

Maintain the refactored **TilasHadir** frontend (`src/`), hardened **Bun/Express/PostgreSQL** backend (`server/`), and 6-suite QA verification pipeline while keeping API contracts, SQL migrations, and Notion synchronized.

## Current Work

Completed deep QA audit & verification across codebase, report document generation (`ExcelJS`/`PDFKit`), Express HTTP contracts, build pipeline, and headless browser Login UI rendering (`http://127.0.0.1:4173`). Ready for live PostgreSQL + webcam staging verification and commit.

## Last Completed Work

- **Frontend Refactoring & Design System (`src/`, `index.html`)**: Modularized `App.tsx`, `CameraAttendanceView.tsx`, and `AdminView.tsx`; applied TilasHadir branding + Dribbble `#26880968` visual system (`#F9F9FA` canvas, `#2362E4` primary CTA, `rounded-2xl`, `.tabular-nums`, WCAG 2.2 AA). Fixed QA findings in `ChangePasswordModal.tsx` (explicit `<label>`, `aria-labelledby`, `role="alert"`, `44px` close button), `ExportReportDialog.tsx` tokens, and `NewsTicker.tsx` copy.
- **Backend Hardening & Report Rendering (`server/`)**: Redacted DB errors from `/api/health`, unified multi-hop CSRF, CSV escaping, and `decodeOptionalDataImage` in `server/util.ts`, synced SSE `sessionId`/role changes (`events.ts`, `routes/auth.ts`), added null `check_in` backfill on manual `Hadir`/`Terlambat` updates (`routes/attendance.ts`), and split pure `server/reportUtils.ts` + `server/reportRenderers.ts` (`wb.creator = 'TilasHadir'`).
- **QA & Automated Test Expansion (`scripts/qa/`)**: Expanded automated test coverage to **36 passing tests across 6 suites** (`serverUtil.test.ts`, `serverReports.test.ts` including real `ExcelJS` & `PDFKit` generation, `serverHttp.test.ts` ephemeral Express server contracts, `frontendClient.test.ts`, `faceMatcher.test.ts`, `tvKioskLogic.test.ts`), verified static security/a11y scans (zero XSS sinks or missing button `type=`/`img alt=`), and verified live Login UI rendering in browser (desktop `1280x800` & mobile `375x812`).

## Next Action

Run live staging/server verification against PostgreSQL 16 and hardware webcam (authenticated Dashboard, Camera Kiosk, TV Kiosk, Admin 7 tabs, and SQL query integration), then commit cleanly on `main`.

## Active Constraints

- Append-only SQL migrations (`server/migrations/001`..`005`) and REST/512-byte Float32 descriptor compatibility preserved.
- Production container isolation: touch only `absensi-wajah`, `absensi-db`, `absensi-backup`, and `absensi-wajah_absensi-pgdata`.
- Preserve `AdminDisplayContent.tsx`, `src/lib/tvKioskLogic.ts`, `TelkomselByuLogo.tsx`, SMKN 13 visual assets, and `CLAUDE.md`.
- Never store secrets or credentials in Notion or `docs/ai/`.

## Important Decisions

- **v2 PostgreSQL + Bun/Express**: Self-hosted PostgreSQL 16 + SSE `/api/events`, server-authoritative `Asia/Jakarta` attendance & face verification.
- **Modular Frontend & Dribbble #26880968 Theme**: Separated `layout/`, `kiosk/`, `admin/` tabs, `useCameraStream`, `useSchoolData`, and pure `faceMatcher.ts`.
- **Hardened & DB-Free Testable Server Architecture**: Isolated `reportUtils.ts` + `reportRenderers.ts` from `db.ts` for fast headless Excel/PDF/security QA testing without relaxing startup DB validation.

## Active Files

- `docs/ai/{PROJECT_RULES,AI_CONTEXT}.md`
- `index.html`, `src/index.css`, `src/App.tsx`, `src/hooks/*`, `src/lib/{faceMatcher,faceRecognition}.ts`, `src/components/**`
- `server/{index,auth,events,util,reports,reportUtils,reportRenderers}.ts`, `server/routes/{auth,attendance,content,students}.ts`
- `scripts/qa/{faceMatcher,tvKioskLogic,serverUtil,serverReports,serverHttp,frontendClient}.test.ts`

## Known Issues

- PostgreSQL 16 integration tests and authenticated browser/webcam E2E flows remain untested locally (`DOCKER=False`, `PSQL=False` on dev workstation).

## Do Not Change

- `server/migrations/001_init.sql` (append-only migrations).
- `X-Requested-With: absensi` CSRF header contract.

## Last Validation

- `bun run typecheck` (`tsc --noEmit`) — **PASSED** (exit 0) at `2026-11-26T21:49+07:00`.
- `bun test` — **PASSED** (`36 pass`, `0 fail`, `165 expect()` calls across 6 files in `636.00ms`) at `2026-11-26T21:49+07:00`.
- `bun run build` (`vite build`) — **PASSED** (exit 0, `1696 modules transformed` in `736ms`) at `2026-11-26T21:49+07:00`.
- Live browser visual QA (`http://127.0.0.1:4173`, `BROWSER_HOST_FACTS` verified) — **PASSED for unauthenticated LoginView** (desktop `1280x800` & mobile `375x812` reflow, password toggle, offline `502` alert handling, logo/banner HTTP 200, zero JS console errors).

## Handoff Metadata

- **Last AI / Runtime**: Gemini (Antigravity `Execution mode: FULL`).
- **Native Instruction Target**: `NONE` (load `docs/ai/PROJECT_RULES.md` and `docs/ai/AI_CONTEXT.md` explicitly).
- **Last Context Update**: `2026-11-26T21:52+07:00`
- **Last Successful Notion Sync**: `2026-11-26T21:52+07:00` (Root: `https://app.notion.com/p/42413039c76781ea8f49f8c309deb558?pvs=204`)
