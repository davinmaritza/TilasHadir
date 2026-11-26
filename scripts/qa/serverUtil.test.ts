import { describe, expect, test } from 'bun:test';
import {
  bigId,
  bool,
  bufToFloat32,
  csvCell,
  dateKey,
  decodeImage,
  decodeOptionalDataImage,
  descriptorToB64,
  encodeDescriptor,
  euclidean,
  HttpError,
  int,
  oneOf,
  optStr,
  optTime,
  password,
  RateLimiter,
  resolveRequestHost,
  safeCell,
  str,
  time,
  toUsername,
  uuid,
  validateCsrfHeaders,
} from '../../server/util';

describe('server/util input validators', () => {
  test('validates strings, booleans, ints, enums, time, dates, uuids, and bigIds', () => {
    expect(str('  Budi  ', 'Nama', { min: 2, max: 20 })).toBe('Budi');
    expect(() => str('A', 'Nama', { min: 2, max: 20 })).toThrow(HttpError);
    expect(optStr(undefined, 'Ket', 10)).toBe('');
    expect(bool(false, true)).toBe(false);
    expect(bool('false', true)).toBe(true);
    expect(int('150', 'Urutan', 1, 100)).toBe(100);
    expect(int(undefined, 'Urutan', 1, 100, 7)).toBe(7);
    expect(oneOf('Hadir', 'Status', ['Hadir', 'Alpa'] as const)).toBe('Hadir');
    expect(() => oneOf('Invalid', 'Status', ['Hadir', 'Alpa'] as const)).toThrow(HttpError);
    expect(time('07:15', 'Jam')).toBe('07:15:00');
    expect(optTime('', 'Jam')).toBeNull();
    expect(dateKey('2026-11-26', 'Tanggal')).toBe('2026-11-26');
    expect(() => dateKey('2026-13-01', 'Tanggal')).toThrow(HttpError);
    expect(uuid('AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE')).toBe(
      'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
    );
    expect(() => uuid('not-a-uuid')).toThrow(HttpError);
    expect(bigId('12345')).toBe('12345');
    expect(() => bigId('abc')).toThrow(HttpError);
  });

  test('normalizes school usernames and validates password rules', () => {
    expect(toUsername('Guru.RPL@smkn13bandung.sch.id')).toBe('guru.rpl');
    expect(toUsername('  admin  ')).toBe('admin');
    expect(password('Rahasia123')).toBe('Rahasia123');
    expect(() => password('short1')).toThrow(HttpError);
    expect(() => password('OnlyLetters')).toThrow(HttpError);
    expect(() => password('12345678')).toThrow(HttpError);
  });
});

describe('server/util biometric vector round-trip', () => {
  test('encodes 128 floats to 512-byte buffer, base64, and computes Euclidean distance', () => {
    const a = Array.from({ length: 128 }, (_, i) => i * 0.01);
    const b = [...a];
    b[0] += 0.3;

    const bufA = encodeDescriptor(a, 'front');
    const bufB = encodeDescriptor(b, 'probe');
    expect(bufA).not.toBeNull();
    expect(bufA!.byteLength).toBe(512);

    const b64 = descriptorToB64(bufA);
    expect(b64.length).toBeGreaterThan(100);

    const decodedA = bufToFloat32(Buffer.from(b64, 'base64'));
    const decodedB = bufToFloat32(bufB!);
    expect(decodedA.length).toBe(128);
    expect(Math.abs(decodedA[10] - a[10])).toBeLessThan(1e-6);
    expect(euclidean(decodedA, decodedA)).toBe(0);
    expect(Math.abs(euclidean(decodedA, decodedB) - 0.3)).toBeLessThan(1e-5);
  });

  test('rejects wrong dimensions, NaN, or out-of-range values', () => {
    expect(encodeDescriptor(null, 'right')).toBeNull();
    expect(() => encodeDescriptor([0.1, 0.2], 'front')).toThrow(HttpError);
    const badVal = new Array(128).fill(0);
    badVal[5] = NaN;
    expect(() => encodeDescriptor(badVal, 'front')).toThrow(HttpError);
    badVal[5] = 99;
    expect(() => encodeDescriptor(badVal, 'front')).toThrow(HttpError);
  });
});

describe('server/util image magic-byte validation', () => {
  test('accepts JPEG, PNG, WebP headers and ignores non-data URLs in decodeOptionalDataImage', () => {
    const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    const jpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');
    const webpB64 = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ').toString('base64');

    expect(decodeImage(`data:image/png;base64,${pngB64}`, 'Foto', 1024)?.mime).toBe('image/png');
    expect(decodeImage(`data:image/jpeg;base64,${jpegB64}`, 'Foto', 1024)?.mime).toBe('image/jpeg');
    expect(decodeImage(`data:image/webp;base64,${webpB64}`, 'Foto', 1024)?.mime).toBe('image/webp');

    expect(decodeOptionalDataImage('/api/media/gallery/1?v=2', 'Foto', 1024)).toBeNull();
    expect(decodeOptionalDataImage('   ', 'Foto', 1024)).toBeNull();
    expect(decodeOptionalDataImage(`  data:image/png;base64,${pngB64} `, 'Foto', 1024)?.mime).toBe(
      'image/png'
    );
  });

  test('rejects spoofed MIME headers and oversized payloads', () => {
    const fakeSvg = Buffer.from('<svg onload="alert(1)"/>').toString('base64');
    expect(() => decodeImage(`data:image/png;base64,${fakeSvg}`, 'Foto', 1024)).toThrow(HttpError);
    const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    expect(() => decodeImage(`data:image/png;base64,${pngB64}`, 'Foto', 4)).toThrow(HttpError);
  });
});

describe('server/util security & CSV escaping helpers', () => {
  test('safeCell & csvCell prevent Excel formula injection and quote delimiters', () => {
    expect(safeCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(safeCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(safeCell('-10')).toBe("'-10");
    expect(safeCell('@evil')).toBe("'@evil");
    expect(csvCell('Budi, "RPL"\nXI')).toBe('"Budi, ""RPL""\nXI"');
    expect(csvCell('=1+1;2')).toBe(`"'=1+1;2"`);
  });

  test('validateCsrfHeaders & resolveRequestHost handle safe methods, proxies, and spoofing', () => {
    expect(resolveRequestHost('absen.smkn13.sch.id, proxy.internal:3000')).toBe(
      'absen.smkn13.sch.id'
    );
    expect(validateCsrfHeaders({ method: 'GET' })).toBeNull();
    expect(validateCsrfHeaders({ method: 'POST' })).toBe('Permintaan ditolak (CSRF).');
    expect(
      validateCsrfHeaders({
        method: 'POST',
        requestedWith: 'absensi',
        origin: 'https://absen.smkn13.sch.id',
        forwardedHost: 'absen.smkn13.sch.id, 10.0.0.2',
      })
    ).toBeNull();
    expect(
      validateCsrfHeaders({
        method: 'POST',
        requestedWith: 'absensi',
        origin: 'https://evil.example',
        host: 'absen.smkn13.sch.id',
      })
    ).toBe('Origin tidak diizinkan.');
    expect(
      validateCsrfHeaders({
        method: 'POST',
        requestedWith: 'absensi',
        origin: 'not-a-url',
        host: 'absen.smkn13.sch.id',
      })
    ).toBe('Origin tidak valid.');
  });

  test('RateLimiter enforces quota and supports reset', () => {
    const limiter = new RateLimiter(2, 60_000);
    expect(limiter.take('k1')).toBe(true);
    expect(limiter.take('k1')).toBe(true);
    expect(limiter.take('k1')).toBe(false);
    expect(limiter.retryAfterSec('k1')).toBeGreaterThanOrEqual(1);
    limiter.reset('k1');
    expect(limiter.take('k1')).toBe(true);
  });
});
