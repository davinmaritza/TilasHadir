import { SQL } from 'bun';
import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { log } from './util';

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL wajib diisi (contoh: postgres://user:pass@host:5432/db)');
}

export const sql = new SQL(url, {
  max: Number(process.env.DB_POOL_MAX || 20),
  idleTimeout: 30,
  connectionTimeout: 10,
});

/** Jalankan file migrasi .sql yang belum pernah dijalankan (urut nama file). */
export async function migrate(): Promise<void> {
  const dir = path.resolve(import.meta.dir, 'migrations');
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  await sql.begin(async (tx) => {
    // Kunci advisory: aman bila ada lebih dari satu instance yang start bersamaan
    await tx`SELECT pg_advisory_xact_lock(724113)`;
    await tx`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`;
    const done = new Set(
      (await tx`SELECT version FROM schema_migrations`).map((r: { version: string }) => r.version)
    );
    for (const file of files) {
      if (done.has(file)) continue;
      log.info(`[db] menjalankan migrasi ${file}`);
      await tx.unsafe(readFileSync(path.join(dir, file), 'utf8'));
      await tx`INSERT INTO schema_migrations (version) VALUES (${file})`;
    }
  });
}

export async function waitForDb(retries = 30): Promise<void> {
  for (let i = 1; i <= retries; i++) {
    try {
      await sql`SELECT 1`;
      return;
    } catch (err) {
      if (i === retries) throw err;
      log.warn(`[db] belum siap (${i}/${retries}), coba lagi...`);
      await Bun.sleep(2000);
    }
  }
}
