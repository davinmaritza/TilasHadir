# Absensi Wajah SMKN 13 Bandung (v2, PostgreSQL)
Jawab pakai Bahasa Indonesia santai & singkat.

## Batasan server (PENTING)
- Server produksi berisi banyak container lain. HANYA sentuh project ini:
  container absensi-wajah, absensi-db, absensi-backup, volume absensi-wajah_absensi-pgdata.
- Jangan docker prune / down project lain / ubah file di luar folder ini.
- Selalu jalankan docker compose dari folder ini.
- Port host app: 8019. DB tidak diekspos; akses: docker exec -it absensi-db psql -U absensi -d absensi
- Sebelum ubah schema/hapus data: backup dulu (folder ./backups, pg_dump otomatis harian).

## Stack
- Frontend: React 19 + Vite + Tailwind 4 + face-api (src/). Data layer: src/lib/dataService.ts, api.ts (fetch + SSE).
- Backend: Bun + Express (server/). Routes di server/routes/*.ts, auth/sesi di server/auth.ts.
- DB: PostgreSQL 16, migrasi SQL otomatis saat start dari server/migrations/NNN_*.sql
  (tambah file baru, jangan edit 001_init.sql).
- Role: Administrator Utama (is_super_admin) > admin > teacher.
- Jam & status absen ditentukan server (Asia/Jakarta); vektor wajah diverifikasi di server.
- Firebase sudah tidak dipakai (abaikan scripts/migrate-firebase.ts & service absensi-migrate).

## Deploy ulang setelah ubah kode
bun run typecheck (kalau bun ada) lalu: docker compose up -d --build absensi && docker compose logs --tail=50 absensi
