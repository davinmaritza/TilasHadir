import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { Server } from 'http';
import {
  ah,
  HttpError,
  RateLimiter,
  rateLimit,
  validateCsrfHeaders,
} from '../../server/util';

describe('Express HTTP middleware contract (ephemeral local server)', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: '1kb' }));

    // Real CSRF middleware logic from server/util + server/auth
    app.use((req, res, next) => {
      const errMsg = validateCsrfHeaders({
        method: req.method,
        requestedWith: req.headers['x-requested-with'],
        origin: req.headers.origin,
        forwardedHost: req.headers['x-forwarded-host'],
        host: req.headers.host,
      });
      if (errMsg) return res.status(403).json({ error: errMsg });
      next();
    });

    const testLimiter = new RateLimiter(2, 60_000);
    app.get('/ping', (_req, res) => res.json({ ok: true }));
    app.post('/echo', (req, res) => res.json({ received: req.body }));
    app.post(
      '/limited',
      rateLimit(testLimiter, (req) => String(req.headers['x-test-client'] || 'default'), 'Terlalu banyak permintaan.'),
      (_req, res) => res.json({ ok: true })
    );
    app.get(
      '/boom',
      ah(async () => {
        throw new HttpError(422, 'Validasi gagal.');
      })
    );

    // Same error handler contract as server/index.ts
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message });
      }
      const e = err as { type?: string };
      if (e?.type === 'entity.too.large') return res.status(413).json({ error: 'Ukuran data terlalu besar.' });
      if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format JSON tidak valid.' });
      res.status(500).json({ error: 'Internal Server Error' });
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (!addr || typeof addr === 'string') throw new Error('Failed to bind ephemeral port');
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  test('enforces CSRF header and Origin host checks across GET and POST', async () => {
    const getRes = await fetch(`${baseUrl}/ping`);
    expect(getRes.status).toBe(200);

    const noCsrf = await fetch(`${baseUrl}/echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ a: 1 }),
    });
    expect(noCsrf.status).toBe(403);
    expect(await noCsrf.json()).toEqual({ error: 'Permintaan ditolak (CSRF).' });

    const spoofOrigin = await fetch(`${baseUrl}/echo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'absensi',
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({ a: 1 }),
    });
    expect(spoofOrigin.status).toBe(403);
    expect(await spoofOrigin.json()).toEqual({ error: 'Origin tidak diizinkan.' });

    const validOrigin = await fetch(`${baseUrl}/echo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'absensi',
        Origin: baseUrl,
      },
      body: JSON.stringify({ ok: true }),
    });
    expect(validOrigin.status).toBe(200);
    expect(await validOrigin.json()).toEqual({ received: { ok: true } });
  });

  test('maps malformed JSON to 400, oversized body to 413, and HttpError via async wrapper', async () => {
    const badJson = await fetch(`${baseUrl}/echo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'absensi',
      },
      body: '{invalid-json',
    });
    expect(badJson.status).toBe(400);
    expect(await badJson.json()).toEqual({ error: 'Format JSON tidak valid.' });

    const huge = await fetch(`${baseUrl}/echo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'absensi',
      },
      body: JSON.stringify({ pad: 'x'.repeat(2048) }),
    });
    expect(huge.status).toBe(413);
    expect(await huge.json()).toEqual({ error: 'Ukuran data terlalu besar.' });

    const boom = await fetch(`${baseUrl}/boom`);
    expect(boom.status).toBe(422);
    expect(await boom.json()).toEqual({ error: 'Validasi gagal.' });
  });

  test('rateLimit middleware emits 429 and Retry-After header after quota', async () => {
    const reqInit: RequestInit = {
      method: 'POST',
      headers: {
        'X-Requested-With': 'absensi',
        'X-Test-Client': 'qa-suite-1',
      },
    };
    expect((await fetch(`${baseUrl}/limited`, reqInit)).status).toBe(200);
    expect((await fetch(`${baseUrl}/limited`, reqInit)).status).toBe(200);
    const blocked = await fetch(`${baseUrl}/limited`, reqInit);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    expect(await blocked.json()).toEqual({ error: 'Terlalu banyak permintaan.' });
  });
});
