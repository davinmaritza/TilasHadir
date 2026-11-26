import { Router } from 'express';
import { sql } from '../db';
import {
  audit,
  createSession,
  destroySession,
  getDummyHash,
  hashPassword,
  invalidateUserCache,
  publicUser,
  requireAdmin,
  requireAuth,
  requireSuperAdmin,
  revokeUserSessions,
  verifyPassword,
} from '../auth';
import { broadcast, disconnectUser, updateSseUserRole } from '../events';
import {
  ah,
  badRequest,
  body,
  clientIp,
  forbidden,
  HttpError,
  log,
  notFound,
  oneOf,
  password,
  RateLimiter,
  rateLimit,
  str,
  toAuthEmail,
  toUsername,
  USERNAME_RE,
  uuid,
} from '../util';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

const loginIpLimiter = new RateLimiter(40, 15 * 60_000);
const loginUserLimiter = new RateLimiter(10, 15 * 60_000);

export const authRouter = Router();

async function userCount(): Promise<number> {
  const [r] = await sql`SELECT count(*)::int AS c FROM users`;
  return r.c;
}

/** Buat Administrator Utama dari env saat pertama kali start (bila belum ada user). */
export async function bootstrapAdmin() {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || (await userCount()) > 0) return;
  const username = toUsername(process.env.ADMIN_USERNAME || 'admin');
  if (!USERNAME_RE.test(username)) throw new Error('ADMIN_USERNAME tidak valid');
  try {
    password(pw, 'ADMIN_PASSWORD');
  } catch (e) {
    throw new Error(`ADMIN_PASSWORD terlalu lemah: ${(e as Error).message}`);
  }
  const displayName = (process.env.ADMIN_DISPLAY_NAME || 'Administrator SMKN 13').slice(0, 80);
  await sql`INSERT INTO users (username, display_name, password_hash, role, is_super_admin)
            VALUES (${username}, ${displayName}, ${await hashPassword(pw)}, 'admin', true)
            ON CONFLICT DO NOTHING`;
  log.info(`[auth] Administrator Utama "${username}" dibuat dari ADMIN_PASSWORD`);
}

authRouter.get(
  '/auth/status',
  ah(async (_req, res) => {
    res.json({ needsSetup: (await userCount()) === 0 });
  })
);

authRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user!) });
});

// Aktivasi admin pertama (hanya bila belum ada akun sama sekali)
authRouter.post(
  '/auth/setup',
  rateLimit(loginIpLimiter, (req) => `setup:${clientIp(req)}`, 'Terlalu banyak percobaan. Coba lagi nanti.'),
  ah(async (req, res) => {
    const b = body(req);
    const displayName = str(b.displayName, 'Nama tampilan', { min: 1, max: 80 });
    const pw = password(b.password);
    const hash = await hashPassword(pw);
    const created = await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(99001)`;
      const [{ c }] = await tx`SELECT count(*)::int AS c FROM users`;
      if (c > 0) return null;
      const [u] = await tx`INSERT INTO users (username, display_name, password_hash, role, is_super_admin)
                           VALUES ('admin', ${displayName}, ${hash}, 'admin', true) RETURNING id`;
      return u.id as string;
    });
    if (!created) throw forbidden('Akun Admin sudah pernah diaktifkan. Silakan masuk.');
    await createSession(req, res, created);
    const [u] = await sql`SELECT id, username, display_name, role, is_super_admin FROM users WHERE id = ${created}`;
    audit(req, 'auth.setup', 'users', created);
    res.status(201).json({
      user: publicUser({ id: u.id, username: u.username, displayName: u.display_name, role: u.role, isSuperAdmin: true }),
    });
  })
);

authRouter.post(
  '/auth/login',
  rateLimit(loginIpLimiter, (req) => `ip:${clientIp(req)}`, 'Terlalu banyak percobaan login dari jaringan ini. Coba lagi nanti.'),
  ah(async (req, res) => {
    const b = body(req);
    const username = toUsername(b.username);
    const pw = typeof b.password === 'string' ? b.password : '';
    const generic = new HttpError(401, 'Username atau password tidak sesuai.');
    if (!USERNAME_RE.test(username) || !pw || pw.length > 128) throw generic;

    const key = `u:${username}`;
    if (!loginUserLimiter.take(key)) {
      res.setHeader('Retry-After', String(loginUserLimiter.retryAfterSec(key)));
      throw new HttpError(429, 'Terlalu banyak percobaan login untuk akun ini. Tunggu beberapa menit.');
    }

    const [u] = await sql`SELECT id, username, display_name, role, is_super_admin, active, password_hash,
                                 failed_logins, locked_until
                          FROM users WHERE lower(username) = ${username}`;
    if (!u) {
      await verifyPassword(pw, await getDummyHash());
      throw generic;
    }
    if (u.locked_until && new Date(u.locked_until) > new Date()) {
      const mins = Math.ceil((new Date(u.locked_until).getTime() - Date.now()) / 60_000);
      throw new HttpError(423, `Akun dikunci sementara karena terlalu banyak salah password. Coba lagi dalam ${mins} menit.`);
    }
    const ok = await verifyPassword(pw, u.password_hash);
    if (!ok || !u.active) {
      if (!ok) {
        const failed = u.failed_logins + 1;
        if (failed >= MAX_FAILED) {
          await sql`UPDATE users SET failed_logins = 0, locked_until = now() + ${`${LOCK_MINUTES} minutes`}::interval WHERE id = ${u.id}`;
          audit(req, 'auth.locked', 'users', u.id, { username });
        } else {
          await sql`UPDATE users SET failed_logins = ${failed} WHERE id = ${u.id}`;
        }
      }
      audit(req, 'auth.login_failed', 'users', u.id, { username, reason: ok ? 'inactive' : 'password' });
      throw ok ? new HttpError(403, 'Akun Anda dinonaktifkan. Hubungi Admin sekolah.') : generic;
    }

    await sql`UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = ${u.id}`;
    // Rehash bila parameter hash lama
    if (Bun.password && !u.password_hash.startsWith('$argon2id$')) {
      await sql`UPDATE users SET password_hash = ${await hashPassword(pw)} WHERE id = ${u.id}`;
    }
    loginUserLimiter.reset(key);
    await createSession(req, res, u.id);
    req.user = { id: u.id, username: u.username, displayName: u.display_name, role: u.role, isSuperAdmin: u.is_super_admin };
    audit(req, 'auth.login', 'users', u.id);
    res.json({ user: publicUser(req.user) });
  })
);

authRouter.post(
  '/auth/logout',
  ah(async (req, res) => {
    if (req.user) audit(req, 'auth.logout', 'users', req.user.id);
    await destroySession(req, res);
    res.json({ ok: true });
  })
);

authRouter.post(
  '/auth/change-password',
  requireAuth,
  ah(async (req, res) => {
    const b = body(req);
    const current = typeof b.currentPassword === 'string' ? b.currentPassword : '';
    const next = password(b.newPassword, 'Password baru');
    if (current === next) throw badRequest('Password baru harus berbeda dari password lama.');
    const [u] = await sql`SELECT password_hash FROM users WHERE id = ${req.user!.id}`;
    if (!u || !(await verifyPassword(current, u.password_hash))) throw badRequest('Password lama tidak sesuai.');
    await sql`UPDATE users SET password_hash = ${await hashPassword(next)}, password_changed_at = now() WHERE id = ${req.user!.id}`;
    await revokeUserSessions(req.user!.id, req.sessionId);
    disconnectUser(req.user!.id, req.sessionId);
    audit(req, 'auth.change_password', 'users', req.user!.id);
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------- manajemen akun
function mapUser(r: Record<string, any>) {
  return {
    uid: r.id,
    username: r.username,
    email: toAuthEmail(r.username),
    displayName: r.display_name,
    role: r.role,
    active: r.active,
    isSuperAdmin: r.is_super_admin,
    lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

authRouter.get(
  '/users',
  requireSuperAdmin,
  ah(async (_req, res) => {
    const rows = await sql`SELECT id, username, display_name, role, active, is_super_admin, last_login_at, created_at
                           FROM users ORDER BY is_super_admin DESC, display_name`;
    res.json(rows.map(mapUser));
  })
);

// Admin boleh membuat akun Guru; hanya Administrator Utama yang boleh membuat Admin
authRouter.post(
  '/users',
  requireAdmin,
  ah(async (req, res) => {
    const b = body(req);
    const username = toUsername(b.username);
    if (!USERNAME_RE.test(username)) {
      throw badRequest('Username 3-40 karakter: huruf kecil, angka, titik, garis bawah, atau strip.');
    }
    const pw = password(b.password);
    const displayName = str(b.displayName || username, 'Nama tampilan', { min: 1, max: 80 });
    const role = b.role === undefined ? 'teacher' : oneOf(b.role, 'Role', ['admin', 'teacher'] as const);
    if (role === 'admin' && !req.user!.isSuperAdmin) throw forbidden('Hanya Administrator Utama yang dapat membuat akun Admin.');
    const rows = await sql`INSERT INTO users (username, display_name, password_hash, role)
                           VALUES (${username}, ${displayName}, ${await hashPassword(pw)}, ${role})
                           ON CONFLICT DO NOTHING
                           RETURNING id, username, display_name, role, active, is_super_admin, last_login_at, created_at`;
    if (rows.length === 0) throw new HttpError(409, `Username "${username}" sudah terdaftar.`);
    audit(req, 'users.create', 'users', rows[0].id, { username, role });
    broadcast({ topic: 'users', op: 'reload' }, { adminOnly: true });
    broadcast({ topic: 'settings', op: 'reload' });
    res.status(201).json(mapUser(rows[0]));
  })
);

authRouter.patch(
  '/users/:id/role',
  requireSuperAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Akun');
    const role = oneOf(body(req).role, 'Role', ['admin', 'teacher'] as const);
    if (id === req.user!.id) throw forbidden('Tidak dapat mengubah role akun sendiri.');
    const rows = await sql`UPDATE users SET role = ${role}, active = true
                           WHERE id = ${id} AND NOT is_super_admin RETURNING id`;
    if (rows.length === 0) throw notFound('Akun tidak ditemukan.');
    invalidateUserCache(id);
    updateSseUserRole(id, role === 'admin');
    if (role === 'teacher') disconnectUser(id);
    audit(req, 'users.role', 'users', id, { role });
    broadcast({ topic: 'users', op: 'reload' }, { adminOnly: true });
    broadcast({ topic: 'settings', op: 'reload' });
    res.json({ ok: true });
  })
);

authRouter.post(
  '/users/:id/reset-password',
  requireSuperAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Akun');
    const pw = password(body(req).password, 'Password baru');
    const rows = await sql`UPDATE users SET password_hash = ${await hashPassword(pw)}, password_changed_at = now(),
                                  failed_logins = 0, locked_until = NULL
                           WHERE id = ${id} RETURNING id`;
    if (rows.length === 0) throw notFound('Akun tidak ditemukan.');
    if (id !== req.user!.id) {
      await revokeUserSessions(id);
      disconnectUser(id);
    } else {
      await revokeUserSessions(id, req.sessionId);
    }
    audit(req, 'users.reset_password', 'users', id);
    res.json({ ok: true });
  })
);

authRouter.delete(
  '/users/:id',
  requireSuperAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Akun');
    if (id === req.user!.id) throw forbidden('Tidak dapat menghapus akun sendiri.');
    const rows = await sql`DELETE FROM users WHERE id = ${id} AND NOT is_super_admin RETURNING username`;
    if (rows.length === 0) throw notFound('Akun tidak ditemukan.');
    invalidateUserCache(id);
    disconnectUser(id);
    audit(req, 'users.delete', 'users', id, { username: rows[0].username });
    broadcast({ topic: 'users', op: 'reload' }, { adminOnly: true });
    broadcast({ topic: 'settings', op: 'reload' });
    res.json({ ok: true });
  })
);

/**
 * Daftar akun Guru yang diizinkan login (pengganti authorizedTeacherEmails Firestore).
 * Guru yang tidak ada di daftar dinonaktifkan & sesinya diputus.
 */
authRouter.put(
  '/teachers/authorized',
  requireAdmin,
  ah(async (req, res) => {
    const raw = body(req).emails;
    if (!Array.isArray(raw) || raw.length > 500) throw badRequest('Daftar guru tidak valid.');
    const usernames = [...new Set(raw.map(toUsername))];
    for (const u of usernames) if (!USERNAME_RE.test(u)) throw badRequest(`Username "${u}" tidak valid.`);

    const result = await sql.begin(async (tx) => {
      if (usernames.length > 0) {
        const found = await tx`SELECT lower(username) AS u, role FROM users WHERE lower(username) IN ${tx(usernames)}`;
        const map = new Map(found.map((r: { u: string; role: string }) => [r.u, r.role]));
        const missing = usernames.filter((u) => !map.has(u));
        if (missing.length) {
          throw badRequest(`Akun "${missing.join(', ')}" belum ada. Buat dulu lewat form "Buat Akun Guru Baru".`);
        }
        const admins = usernames.filter((u) => map.get(u) === 'admin');
        if (admins.length) throw badRequest(`Akun "${admins.join(', ')}" berrole Admin, bukan Guru.`);
      }
      const deactivated =
        usernames.length > 0
          ? await tx`UPDATE users SET active = false
                     WHERE role = 'teacher' AND active AND lower(username) NOT IN ${tx(usernames)} RETURNING id`
          : await tx`UPDATE users SET active = false WHERE role = 'teacher' AND active RETURNING id`;
      if (usernames.length > 0) {
        await tx`UPDATE users SET active = true WHERE role = 'teacher' AND NOT active AND lower(username) IN ${tx(usernames)}`;
      }
      return deactivated.map((r: { id: string }) => r.id);
    });

    for (const id of result) {
      await revokeUserSessions(id);
      disconnectUser(id);
    }
    audit(req, 'teachers.authorize', 'users', null, { usernames });
    broadcast({ topic: 'settings', op: 'reload' });
    broadcast({ topic: 'users', op: 'reload' }, { adminOnly: true });
    res.json({ emails: usernames.sort().map(toAuthEmail) });
  })
);
