import type { NextFunction, Request, RequestHandler, Response } from 'express';

// ---------------------------------------------------------------- logging
const ts = () => new Date().toISOString();
export const log = {
  info: (...a: unknown[]) => console.log(ts(), 'INFO', ...a),
  warn: (...a: unknown[]) => console.warn(ts(), 'WARN', ...a),
  error: (...a: unknown[]) => console.error(ts(), 'ERROR', ...a),
};

// ---------------------------------------------------------------- error HTTP
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
export const badRequest = (msg: string) => new HttpError(400, msg);
export const notFound = (msg = 'Data tidak ditemukan.') => new HttpError(404, msg);
export const forbidden = (msg = 'Anda tidak memiliki akses untuk aksi ini.') => new HttpError(403, msg);

/** Bungkus handler async supaya error otomatis diteruskan ke error middleware. */
export const ah =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

// ---------------------------------------------------------------- validasi input
type Obj = Record<string, unknown>;
export function body(req: Request): Obj {
  return req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Obj) : {};
}

export function str(
  v: unknown,
  field: string,
  opts: { min?: number; max: number; pattern?: RegExp; patternMsg?: string }
): string {
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
  if (s.length < (opts.min ?? 0)) {
    throw badRequest(opts.min && opts.min > 1 ? `${field} minimal ${opts.min} karakter.` : `${field} wajib diisi.`);
  }
  if (s.length > opts.max) throw badRequest(`${field} maksimal ${opts.max} karakter.`);
  if (opts.pattern && s && !opts.pattern.test(s)) throw badRequest(opts.patternMsg || `${field} tidak valid.`);
  return s;
}

export function optStr(v: unknown, field: string, max: number): string {
  if (v === undefined || v === null) return '';
  return str(v, field, { max });
}

export function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

export function int(v: unknown, field: string, min: number, max: number, fallback?: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) {
    if (fallback !== undefined) return fallback;
    throw badRequest(`${field} harus berupa angka.`);
  }
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function oneOf<T extends string>(v: unknown, field: string, values: readonly T[]): T {
  if (typeof v === 'string' && (values as readonly string[]).includes(v)) return v as T;
  throw badRequest(`${field} tidak valid.`);
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
export function time(v: unknown, field: string): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!TIME_RE.test(s)) throw badRequest(`${field} harus berformat JJ:MM.`);
  return s.length === 5 ? `${s}:00` : s;
}
export function optTime(v: unknown, field: string): string | null {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return null;
  return time(v, field);
}

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export function dateKey(v: unknown, field: string): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!DATE_RE.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) {
    throw badRequest(`${field} harus berformat YYYY-MM-DD.`);
  }
  return s;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuid(v: unknown, field = 'ID'): string {
  if (typeof v === 'string' && UUID_RE.test(v)) return v.toLowerCase();
  throw notFound(`${field} tidak ditemukan.`);
}
export function bigId(v: unknown): string {
  if (typeof v === 'string' && /^\d{1,18}$/.test(v)) return v;
  throw notFound();
}

export const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;
export const SCHOOL_AUTH_DOMAIN = process.env.SCHOOL_AUTH_DOMAIN || 'smkn13bandung.sch.id';

/** "guru.rpl" atau "guru.rpl@smkn13bandung.sch.id" -> "guru.rpl" */
export function toUsername(v: unknown): string {
  let s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  const suffix = `@${SCHOOL_AUTH_DOMAIN}`;
  if (s.endsWith(suffix)) s = s.slice(0, -suffix.length);
  return s;
}
export const toAuthEmail = (username: string) => `${username}@${SCHOOL_AUTH_DOMAIN}`;

export function password(v: unknown, field = 'Password'): string {
  const s = typeof v === 'string' ? v : '';
  if (s.length < 8) throw badRequest(`${field} minimal 8 karakter.`);
  if (s.length > 128) throw badRequest(`${field} maksimal 128 karakter.`);
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) throw badRequest(`${field} harus mengandung huruf dan angka.`);
  return s;
}

// ---------------------------------------------------------------- waktu sekolah
export const APP_TZ = process.env.APP_TIMEZONE || 'Asia/Jakarta';
const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
/** Tanggal & jam menurut zona waktu sekolah (bukan jam perangkat kiosk). */
export function schoolNow(d = new Date()): { dateKey: string; timeStr: string } {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { dateKey: `${p.year}-${p.month}-${p.day}`, timeStr: `${p.hour}:${p.minute}:${p.second}` };
}
export function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- vektor wajah
export function encodeDescriptor(v: unknown, field: string): Buffer | null {
  if (v === undefined || v === null || (Array.isArray(v) && v.length === 0)) return null;
  if (!Array.isArray(v) || v.length !== 128 || !v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 10)) {
    throw badRequest(`${field} harus 128 angka.`);
  }
  return Buffer.from(new Float32Array(v as number[]).buffer);
}
export function descriptorToB64(b: Uint8Array | null | undefined): string {
  return b && b.byteLength === 512 ? Buffer.from(b).toString('base64') : '';
}
export function bufToFloat32(b: Uint8Array): Float32Array {
  const copy = new Uint8Array(b); // pastikan aligned
  return new Float32Array(copy.buffer, 0, 128);
}
export function euclidean(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < 128; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

// ---------------------------------------------------------------- gambar (data URL)
const IMG_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Decode data URL gambar + verifikasi magic bytes (bukan sekadar percaya header). */
export function decodeImage(v: unknown, field: string, maxBytes: number): { data: Buffer; mime: string } | null {
  if (typeof v !== 'string' || v.trim() === '') return null;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(v.trim());
  if (!m) throw badRequest(`${field} harus berupa gambar JPG/PNG/WEBP.`);
  const data = Buffer.from(m[2], 'base64');
  if (data.byteLength === 0) throw badRequest(`${field} kosong.`);
  if (data.byteLength > maxBytes) throw badRequest(`${field} terlalu besar (maks ${Math.round(maxBytes / 1024)} KB).`);
  const isJpeg = data[0] === 0xff && data[1] === 0xd8;
  const isPng = data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;
  const isWebp = data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP';
  const real = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : isWebp ? 'image/webp' : null;
  if (!real || !(IMG_MIME as readonly string[]).includes(real)) throw badRequest(`${field} bukan file gambar yang valid.`);
  return { data, mime: real };
}

// ---------------------------------------------------------------- rate limiter (in-memory)
export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private limit: number,
    private windowMs: number
  ) {
    setInterval(() => {
      const now = Date.now();
      for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    }, 60_000).unref?.();
  }
  /** true = masih boleh, false = kena limit */
  take(key: string): boolean {
    const now = Date.now();
    const cur = this.hits.get(key);
    if (!cur || cur.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    cur.count += 1;
    return cur.count <= this.limit;
  }
  reset(key: string) {
    this.hits.delete(key);
  }
  retryAfterSec(key: string): number {
    const cur = this.hits.get(key);
    return cur ? Math.max(1, Math.ceil((cur.resetAt - Date.now()) / 1000)) : 0;
  }
}

export function rateLimit(limiter: RateLimiter, keyFn: (req: Request) => string, msg: string): RequestHandler {
  return (req, res, next) => {
    const key = keyFn(req);
    if (limiter.take(key)) return next();
    res.setHeader('Retry-After', String(limiter.retryAfterSec(key)));
    res.status(429).json({ error: msg });
  };
}

/** Decode data URL gambar hanya bila nilainya berupa `data:...` (mengabaikan URL media atau string kosong). */
export function decodeOptionalDataImage(
  v: unknown,
  field: string,
  maxBytes: number
): { data: Buffer; mime: string } | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (!trimmed.startsWith('data:')) return null;
  return decodeImage(trimmed, field, maxBytes);
}

// ---------------------------------------------------------------- CSV & keamanan HTTP
/** Netralkan karakter awal rumus Excel/CSV (`= + - @ \t \r`) untuk mencegah formula injection. */
export function safeCell(v: unknown): string {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** Escape satu sel CSV lengkap dengan proteksi formula injection. */
export function csvCell(v: unknown): string {
  const s = safeCell(v);
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Ambil host pertama dari header proxy (`x-forwarded-host` / `host`). */
export function resolveRequestHost(rawHost: string | string[] | undefined): string {
  const first = Array.isArray(rawHost) ? rawHost[0] : rawHost;
  return String(first ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
}

/** Validasi CSRF berbasis header khusus & pencocokan Origin terhadap Host request. */
export function validateCsrfHeaders(headers: {
  method: string;
  requestedWith?: string | string[];
  origin?: string | string[];
  forwardedHost?: string | string[];
  host?: string | string[];
}): string | null {
  if (['GET', 'HEAD', 'OPTIONS'].includes(headers.method)) return null;
  if (headers.requestedWith !== 'absensi') {
    return 'Permintaan ditolak (CSRF).';
  }
  const originRaw = Array.isArray(headers.origin) ? headers.origin[0] : headers.origin;
  if (originRaw) {
    try {
      const originHost = new URL(originRaw).host.toLowerCase();
      const expectedHost = resolveRequestHost(headers.forwardedHost || headers.host);
      if (!expectedHost || originHost !== expectedHost) {
        return 'Origin tidak diizinkan.';
      }
    } catch {
      return 'Origin tidak valid.';
    }
  }
  return null;
}

export const clientIp = (req: Request) => req.ip || req.socket.remoteAddress || 'unknown';
