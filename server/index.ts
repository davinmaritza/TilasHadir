// Server produksi: REST API + realtime (SSE) + file statis hasil build Vite.
import express, { type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import path from 'path';
import { existsSync } from 'fs';
import { migrate, sql, waitForDb } from './db';
import { attachUser, cleanupExpiredSessions, csrfGuard, requireAuth } from './auth';
import { closeAllSse, sseClientCount, sseHandler } from './events';
import { authRouter, bootstrapAdmin } from './routes/auth';
import { contentRouter } from './routes/content';
import { studentsRouter } from './routes/students';
import { attendanceRouter } from './routes/attendance';
import { clientIp, HttpError, log, RateLimiter, rateLimit } from './util';

const PORT = Number(process.env.PORT || 3000);
const DIST = path.resolve(import.meta.dir, '../dist');
const startedAt = Date.now();

const app = express();
app.disable('x-powered-by');
// Di belakang cloudflared / reverse proxy (jaringan docker) -> percayai X-Forwarded-For dari IP privat
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal');
app.set('etag', 'weak');

// ---------------------------------------------------------------- security headers
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: mediastream:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  next();
});

// Kompresi gzip (kecuali SSE yang harus streaming)
app.use(
  compression({
    threshold: 1024,
    filter: (req, res) => (req.path === '/api/events' ? false : compression.filter(req, res)),
  })
);

// ---------------------------------------------------------------- API
const api = express.Router();
const apiLimiter = new RateLimiter(Number(process.env.API_RATE_LIMIT || 3000), 60_000);
api.use(rateLimit(apiLimiter, (req) => `api:${clientIp(req)}`, 'Terlalu banyak permintaan. Coba lagi sebentar.'));
api.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
api.use(express.json({ limit: '6mb' }));
api.use(csrfGuard);
api.use(attachUser);

api.get('/health', async (_req, res) => {
  try {
    await sql`SELECT 1`;
    res.json({ ok: true, database: 'ok', uptimeSec: Math.round((Date.now() - startedAt) / 1000), sse: sseClientCount() });
  } catch (e) {
    log.error('[health] pemeriksaan database gagal', e);
    res.status(503).json({ ok: false, database: 'error' });
  }
});
api.get('/events', requireAuth, sseHandler);
api.use(authRouter);
api.use(contentRouter);
api.use(studentsRouter);
api.use(attendanceRouter);
api.use((_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));

app.use('/api', api);

// ---------------------------------------------------------------- file statis (SPA)
if (existsSync(DIST)) {
  // Model face-api & asset ber-hash: cache lama
  app.use('/models', express.static(path.join(DIST, 'models'), { maxAge: '30d' }));
  app.use('/assets', express.static(path.join(DIST, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST, 'index.html'));
  });
} else {
  log.warn(`[web] folder ${DIST} tidak ada — hanya API yang aktif (mode dev).`);
}

// ---------------------------------------------------------------- error handler
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  const e = err as { type?: string; status?: number; message?: string };
  if (e?.type === 'entity.too.large') return res.status(413).json({ error: 'Ukuran data terlalu besar.' });
  if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format JSON tidak valid.' });
  log.error(`[api] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ error: 'Terjadi kesalahan pada server. Silakan coba lagi.' });
});

// ---------------------------------------------------------------- start
async function main() {
  await waitForDb();
  await migrate();
  await bootstrapAdmin();
  await cleanupExpiredSessions();
  setInterval(() => cleanupExpiredSessions().catch((e) => log.warn('[auth] cleanup gagal', e)), 3600_000).unref?.();

  const server = app.listen(PORT, '0.0.0.0', () => log.info(`[absensi] listening on :${PORT}`));
  server.keepAliveTimeout = 65_000;

  const shutdown = async (sig: string) => {
    log.info(`[absensi] ${sig} diterima, mematikan server...`);
    closeAllSse();
    server.close();
    await sql.close({ timeout: 5 }).catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((e) => {
  log.error('[absensi] gagal start', e);
  process.exit(1);
});
