import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { createHash, randomBytes } from 'crypto';
import { sql } from './db';
import { clientIp, forbidden, HttpError, log, toAuthEmail } from './util';

export const COOKIE_NAME = 'absensi_sid';
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 14);
// COOKIE_SECURE: 'auto' (default) = Secure bila request datang lewat HTTPS (cloudflared/reverse proxy)
const COOKIE_SECURE_MODE = (process.env.COOKIE_SECURE || 'auto').toLowerCase();
const cookieSecure = (req: Request) => (COOKIE_SECURE_MODE === 'auto' ? req.secure : COOKIE_SECURE_MODE === 'true');
const CACHE_TTL_MS = 15_000;

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'teacher';
  isSuperAdmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionId?: string;
    }
  }
}

// ---------------------------------------------------------------- password
export const hashPassword = (pw: string) =>
  Bun.password.hash(pw, { algorithm: 'argon2id', memoryCost: 19456, timeCost: 2 });
export const verifyPassword = (pw: string, hash: string) => Bun.password.verify(pw, hash).catch(() => false);
// Hash dummy supaya waktu respons login sama walau username tidak ada (anti user-enumeration)
let dummyHash: string | null = null;
export async function getDummyHash() {
  dummyHash ??= await hashPassword('dummy-password-0');
  return dummyHash;
}

// ---------------------------------------------------------------- sesi
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const cache = new Map<string, { user: AuthUser; expiresAt: number; cachedAt: number }>();

export function publicUser(u: AuthUser) {
  return {
    uid: u.id,
    username: u.username,
    email: toAuthEmail(u.username),
    displayName: u.displayName,
    role: u.role,
    isSuperAdmin: u.isSuperAdmin,
  };
}

export async function createSession(req: Request, res: Response, userId: string) {
  const token = randomBytes(32).toString('base64url');
  const id = sha256(token);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await sql`INSERT INTO sessions (id, user_id, expires_at, ip, user_agent)
            VALUES (${id}, ${userId}, ${expires}, ${clientIp(req)}, ${String(req.headers['user-agent'] || '').slice(0, 300)})`;
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: cookieSecure(req),
    sameSite: 'lax',
    path: '/',
    expires,
  });
}

export async function destroySession(req: Request, res: Response) {
  if (req.sessionId) {
    cache.delete(req.sessionId);
    await sql`DELETE FROM sessions WHERE id = ${req.sessionId}`;
  }
  res.clearCookie(COOKIE_NAME, { path: '/', httpOnly: true, secure: cookieSecure(req), sameSite: 'lax' });
}

/** Hapus semua sesi user (mis. saat password diganti / akun dinonaktifkan). */
export async function revokeUserSessions(userId: string, exceptSessionId?: string) {
  for (const [k, v] of cache) if (v.user.id === userId && k !== exceptSessionId) cache.delete(k);
  if (exceptSessionId) {
    await sql`DELETE FROM sessions WHERE user_id = ${userId} AND id <> ${exceptSessionId}`;
  } else {
    await sql`DELETE FROM sessions WHERE user_id = ${userId}`;
  }
}

/** Buang cache sesi seorang user supaya perubahan role langsung berlaku. */
export function invalidateUserCache(userId: string) {
  for (const [k, v] of cache) if (v.user.id === userId) cache.delete(k);
}

function readCookie(req: Request): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === COOKIE_NAME) {
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      return /^[A-Za-z0-9_-]{20,100}$/.test(v) ? v : null;
    }
  }
  return null;
}

async function loadSession(sid: string): Promise<AuthUser | null> {
  const hit = cache.get(sid);
  const now = Date.now();
  if (hit && now - hit.cachedAt < CACHE_TTL_MS && hit.expiresAt > now) return hit.user;

  const rows = await sql`
    SELECT s.expires_at, s.last_seen_at, u.id, u.username, u.display_name, u.role, u.is_super_admin
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ${sid} AND s.expires_at > now() AND u.active`;
  if (rows.length === 0) {
    cache.delete(sid);
    return null;
  }
  const r = rows[0];
  const user: AuthUser = {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    role: r.role,
    isSuperAdmin: r.is_super_admin,
  };
  cache.set(sid, { user, expiresAt: new Date(r.expires_at).getTime(), cachedAt: now });

  // Perpanjang sesi (sliding) maksimal sekali per jam agar tidak membebani DB
  if (now - new Date(r.last_seen_at).getTime() > 3600_000) {
    const expires = new Date(now + SESSION_DAYS * 86400_000);
    sql`UPDATE sessions SET last_seen_at = now(), expires_at = ${expires} WHERE id = ${sid}`.catch((e) =>
      log.warn('[auth] gagal update sesi', e)
    );
  }
  return user;
}

/** Middleware: isi req.user bila cookie sesi valid (tidak menolak request). */
export const attachUser: RequestHandler = (req, _res, next) => {
  const token = readCookie(req);
  if (!token) return next();
  const sid = sha256(token);
  loadSession(sid)
    .then((u) => {
      if (u) {
        req.user = u;
        req.sessionId = sid;
      }
      next();
    })
    .catch(next);
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.'));
  next();
};
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.'));
  if (req.user.role !== 'admin' && !req.user.isSuperAdmin) return next(forbidden('Hanya Admin yang dapat melakukan aksi ini.'));
  next();
};
export const requireSuperAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.'));
  if (!req.user.isSuperAdmin) return next(forbidden('Hanya Administrator Utama yang dapat melakukan aksi ini.'));
  next();
};

/**
 * Proteksi CSRF: semua request yang mengubah data wajib membawa header khusus.
 * Browser lain (situs jahat) tidak bisa menambahkan header ini tanpa izin CORS.
 */
export function csrfGuard(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers['x-requested-with'] !== 'absensi') {
    return res.status(403).json({ error: 'Permintaan ditolak (CSRF).' });
  }
  const origin = req.headers.origin;
  if (origin) {
    try {
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      if (new URL(origin).host !== host) return res.status(403).json({ error: 'Origin tidak diizinkan.' });
    } catch {
      return res.status(403).json({ error: 'Origin tidak valid.' });
    }
  }
  next();
}

// ---------------------------------------------------------------- audit
export function audit(
  req: Request,
  action: string,
  entity?: string,
  entityId?: string | null,
  detail?: Record<string, unknown>
) {
  sql`INSERT INTO audit_logs (user_id, username, action, entity, entity_id, ip, detail)
      VALUES (${req.user?.id ?? null}, ${req.user?.username ?? null}, ${action}, ${entity ?? null},
              ${entityId ?? null}, ${clientIp(req)}, ${detail ? JSON.stringify(detail) : null}::jsonb)`.catch((e) =>
    log.warn('[audit] gagal mencatat', e)
  );
}

export async function cleanupExpiredSessions() {
  await sql`DELETE FROM sessions WHERE expires_at < now()`;
}
