import { Router } from 'express';
import { sql } from '../db';
import { audit, requireAdmin, requireAuth } from '../auth';
import { broadcast } from '../events';
import { parseReportQuery, renderReport } from '../reports';
import {
  addDays,
  ah,
  badRequest,
  bigId,
  body,
  bufToFloat32,
  csvCell,
  dateKey,
  euclidean,
  HttpError,
  int,
  notFound,
  oneOf,
  optStr,
  optTime,
  RateLimiter,
  rateLimit,
  schoolNow,
  time,
  uuid,
} from '../util';

export const attendanceRouter = Router();

const STATUSES = ['Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa'] as const;

const ATT_COLS = sql`id::text AS id, coalesce(student_id::text, '') AS student_id, nis, student_name, class_name,
  to_char(date, 'YYYY-MM-DD') AS date_key, coalesce(to_char(check_in, 'HH24:MI:SS'), '') AS time_str,
  coalesce(to_char(check_out, 'HH24:MI:SS'), '') AS check_out_time_str,
  coalesce(check_out_method::text, '') AS check_out_method, check_out_confidence, status, method, confidence,
  notes, created_by, created_at, updated_at`;

export function mapAttendance(r: Record<string, any>) {
  return {
    id: r.id,
    studentId: r.student_id,
    nis: r.nis,
    studentName: r.student_name,
    className: r.class_name,
    dateKey: r.date_key,
    timeStr: r.time_str,
    checkOutTimeStr: r.check_out_time_str,
    checkOutMethod: r.check_out_method,
    checkOutConfidence: r.check_out_confidence,
    status: r.status,
    method: r.method,
    confidence: r.confidence,
    notes: r.notes,
    ownerId: r.created_by || '',
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

async function emitById(id: string) {
  const rows = await sql`SELECT ${ATT_COLS} FROM attendance WHERE id = ${id}`;
  if (!rows.length) return null;
  const rec = mapAttendance(rows[0]);
  broadcast({ topic: 'attendance', op: 'upsert', data: rec });
  return rec;
}

// GET /attendance?from=YYYY-MM-DD&to=YYYY-MM-DD  (default: 62 hari terakhir)
attendanceRouter.get(
  '/attendance',
  requireAuth,
  ah(async (req, res) => {
    const today = schoolNow().dateKey;
    const to = req.query.to ? dateKey(req.query.to, 'to') : today;
    const from = req.query.from ? dateKey(req.query.from, 'from') : addDays(to, -61);
    if (from > to) throw badRequest('Rentang tanggal tidak valid.');
    if (Date.parse(to) - Date.parse(from) > 400 * 86400_000) throw badRequest('Rentang maksimal 400 hari.');
    const rows = await sql`SELECT ${ATT_COLS} FROM attendance WHERE date BETWEEN ${from} AND ${to}
                           ORDER BY date DESC, check_in DESC NULLS LAST`;
    res.json({ from, to, records: rows.map(mapAttendance) });
  })
);

// ---------------------------------------------------------------- scan kiosk
// Jam & status ditentukan SERVER (jam perangkat kiosk tidak bisa dimanipulasi),
// dan vektor wajah diverifikasi ulang di server terhadap data siswa.
const scanLimiter = new RateLimiter(240, 60_000);
attendanceRouter.post(
  '/attendance/scan',
  requireAuth,
  rateLimit(scanLimiter, (req) => `scan:${req.user!.id}`, 'Terlalu banyak pemindaian. Tunggu sebentar.'),
  ah(async (req, res) => {
    const b = body(req);
    const studentId = uuid(b.studentId, 'Siswa');
    const method = oneOf(b.method, 'Metode', ['face_webcam', 'face_photo'] as const);
    const mode = oneOf(b.mode, 'Mode', ['check_in', 'check_out'] as const);
    const desc = b.descriptor;
    if (!Array.isArray(desc) || desc.length !== 128 || !desc.every((x) => typeof x === 'number' && Number.isFinite(x))) {
      throw badRequest('Data wajah tidak valid.');
    }

    const [cfg] = await sql`SELECT to_char(late_cutoff_time, 'HH24:MI') AS late, to_char(exit_time, 'HH24:MI') AS exit,
                                   face_threshold FROM settings WHERE id = 1`;
    const [st] = await sql`SELECT id, nis, name, class_name, active, face_front, face_right, face_left
                           FROM students WHERE id = ${studentId}`;
    if (!st) throw notFound('Siswa tidak ditemukan.');
    if (!st.active) throw new HttpError(422, `${st.name} berstatus nonaktif.`);

    const q = new Float32Array(desc as number[]);
    let best = Infinity;
    for (const v of [st.face_front, st.face_right, st.face_left]) {
      if (v && v.byteLength === 512) best = Math.min(best, euclidean(q, bufToFloat32(v)));
    }
    if (!Number.isFinite(best)) throw new HttpError(422, `Wajah ${st.name} belum didaftarkan.`);
    if (best > Number(cfg.face_threshold) + 0.02) throw new HttpError(422, 'Verifikasi wajah gagal. Silakan pindai ulang.');
    const confidence = Math.max(0, Math.min(100, Math.round((1 - best) * 100)));

    const now = schoolNow();
    const hhmm = now.timeStr.slice(0, 5);

    const result = await sql.begin(async (tx) => {
      const [existing] = await tx`SELECT id::text AS id, check_in, check_out, status FROM attendance
                                  WHERE student_id = ${studentId} AND date = ${now.dateKey} FOR UPDATE`;
      if (mode === 'check_in') {
        if (existing && existing.check_in) return { id: existing.id, created: false, already: true };
        const status = hhmm <= cfg.late ? 'Hadir' : 'Terlambat';
        const notes = status === 'Terlambat' ? 'Melewati batas jam masuk' : '';
        if (existing) {
          // Baris "Alpa" otomatis lalu siswa ternyata datang -> perbarui jadi hadir/terlambat
          await tx`UPDATE attendance SET check_in = ${now.timeStr}, status = ${status}, method = ${method},
                   confidence = ${confidence}, notes = ${notes}, updated_by = ${req.user!.id} WHERE id = ${existing.id}`;
          return { id: existing.id, created: false, already: false };
        }
        const [r] = await tx`INSERT INTO attendance (student_id, nis, student_name, class_name, date, check_in,
                               status, method, confidence, notes, created_by)
                             VALUES (${studentId}, ${st.nis}, ${st.name}, ${st.class_name}, ${now.dateKey}, ${now.timeStr},
                               ${status}, ${method}, ${confidence}, ${notes}, ${req.user!.id})
                             RETURNING id::text AS id`;
        return { id: r.id, created: true, already: false };
      }

      // ---- absen pulang
      if (existing && existing.check_out) return { id: existing.id, created: false, already: true };
      const early = hhmm < cfg.exit;
      if (existing) {
        await tx`UPDATE attendance SET check_out = ${now.timeStr}, check_out_method = ${method},
                 check_out_confidence = ${confidence},
                 notes = CASE WHEN ${early} AND notes NOT LIKE '%Pulang sebelum jam pulang%'
                              THEN left(trim(both ' ·' FROM notes || ' · Pulang sebelum jam pulang'), 200) ELSE notes END,
                 updated_by = ${req.user!.id}
                 WHERE id = ${existing.id}`;
        return { id: existing.id, created: false, already: false };
      }
      const [r] = await tx`INSERT INTO attendance (student_id, nis, student_name, class_name, date, check_in, check_out,
                             check_out_method, check_out_confidence, status, method, confidence, notes, created_by)
                           VALUES (${studentId}, ${st.nis}, ${st.name}, ${st.class_name}, ${now.dateKey}, ${now.timeStr},
                             ${now.timeStr}, ${method}, ${confidence}, 'Hadir', ${method}, ${confidence},
                             'Langsung absen pulang', ${req.user!.id})
                           RETURNING id::text AS id`;
      return { id: r.id, created: true, already: false };
    });

    const record = result.already
      ? mapAttendance((await sql`SELECT ${ATT_COLS} FROM attendance WHERE id = ${result.id}`)[0])
      : await emitById(result.id);
    if (!result.already) audit(req, `attendance.scan_${mode}`, 'attendance', result.id, { studentId, confidence });
    res.json({ created: result.created, alreadyRecorded: result.already, mode, record });
  })
);

// ---------------------------------------------------------------- input manual admin
attendanceRouter.post(
  '/attendance/manual',
  requireAdmin,
  ah(async (req, res) => {
    const b = body(req);
    const studentId = uuid(b.studentId, 'Siswa');
    const date = dateKey(b.dateKey, 'Tanggal');
    const status = oneOf(b.status, 'Status', STATUSES);
    const checkIn = optTime(b.timeStr, 'Jam masuk');
    const checkOut = optTime(b.checkOutTimeStr, 'Jam pulang');
    const notes = optStr(b.notes, 'Catatan', 200);
    const [st] = await sql`SELECT id, nis, name, class_name FROM students WHERE id = ${studentId}`;
    if (!st) throw notFound('Siswa tidak ditemukan.');

    const [r] = await sql`
      INSERT INTO attendance (student_id, nis, student_name, class_name, date, check_in, check_out, check_out_method,
                              check_out_confidence, status, method, confidence, notes, created_by)
      VALUES (${studentId}, ${st.nis}, ${st.name}, ${st.class_name}, ${date},
              ${status === 'Hadir' || status === 'Terlambat' ? checkIn ?? schoolNow().timeStr : checkIn},
              ${checkOut}, ${checkOut ? 'manual_admin' : null}, ${checkOut ? 100 : 0},
              ${status}, 'manual_admin', 100, ${notes}, ${req.user!.id})
      ON CONFLICT (student_id, date) WHERE student_id IS NOT NULL DO UPDATE SET
        status = EXCLUDED.status, notes = EXCLUDED.notes, updated_by = ${req.user!.id},
        check_in = coalesce(attendance.check_in, EXCLUDED.check_in),
        check_out = coalesce(EXCLUDED.check_out, attendance.check_out),
        check_out_method = CASE WHEN EXCLUDED.check_out IS NOT NULL THEN 'manual_admin' ELSE attendance.check_out_method END,
        check_out_confidence = CASE WHEN EXCLUDED.check_out IS NOT NULL THEN 100 ELSE attendance.check_out_confidence END
      RETURNING id::text AS id`;
    audit(req, 'attendance.manual', 'attendance', r.id, { studentId, date, status });
    res.json(await emitById(r.id));
  })
);

attendanceRouter.patch(
  '/attendance/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = bigId(req.params.id);
    const b = body(req);
    const status = oneOf(b.status, 'Status', STATUSES);
    const notes = optStr(b.notes, 'Catatan', 200);
    const backfillCheckIn = status === 'Hadir' || status === 'Terlambat' ? schoolNow().timeStr : null;
    let rows;
    if (b.checkOutTimeStr !== undefined) {
      const co = optTime(b.checkOutTimeStr, 'Jam pulang');
      rows = await sql`UPDATE attendance SET status = ${status}, notes = ${notes},
                       check_in = coalesce(check_in, ${backfillCheckIn}),
                       check_out = ${co},
                       check_out_method = ${co ? 'manual_admin' : null}, check_out_confidence = ${co ? 100 : 0},
                       updated_by = ${req.user!.id} WHERE id = ${id} RETURNING id`;
    } else {
      rows = await sql`UPDATE attendance SET status = ${status}, notes = ${notes},
                       check_in = coalesce(check_in, ${backfillCheckIn}),
                       updated_by = ${req.user!.id}
                       WHERE id = ${id} RETURNING id`;
    }
    if (!rows.length) throw notFound('Data absensi tidak ditemukan.');
    audit(req, 'attendance.update', 'attendance', id, { status });
    res.json(await emitById(id));
  })
);

// Guru boleh mencatat jam pulang manual dari kiosk, tapi hanya untuk hari ini & jam server.
attendanceRouter.post(
  '/attendance/:id/checkout',
  requireAuth,
  ah(async (req, res) => {
    const id = bigId(req.params.id);
    const isAdmin = req.user!.role === 'admin' || req.user!.isSuperAdmin;
    const now = schoolNow();
    const co = isAdmin ? time(body(req).checkOutTimeStr || now.timeStr, 'Jam pulang') : now.timeStr;
    const rows = isAdmin
      ? await sql`UPDATE attendance SET check_out = ${co}, check_out_method = 'manual_admin',
                  check_out_confidence = 100, updated_by = ${req.user!.id} WHERE id = ${id} RETURNING id`
      : await sql`UPDATE attendance SET check_out = ${co}, check_out_method = 'manual_admin',
                  check_out_confidence = 100, updated_by = ${req.user!.id}
                  WHERE id = ${id} AND date = ${now.dateKey} AND check_out IS NULL RETURNING id`;
    if (!rows.length) throw notFound('Data absensi tidak ditemukan.');
    audit(req, 'attendance.checkout', 'attendance', id);
    res.json(await emitById(id));
  })
);

attendanceRouter.delete(
  '/attendance/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = bigId(req.params.id);
    const rows = await sql`DELETE FROM attendance WHERE id = ${id} RETURNING nis, to_char(date, 'YYYY-MM-DD') AS d`;
    if (!rows.length) throw notFound('Data absensi tidak ditemukan.');
    audit(req, 'attendance.delete', 'attendance', id, { nis: rows[0].nis, date: rows[0].d });
    broadcast({ topic: 'attendance', op: 'delete', id });
    res.json({ ok: true });
  })
);

// Tandai "Alpa" semua siswa aktif yang belum punya catatan pada tanggal tsb
attendanceRouter.post(
  '/attendance/mark-absent',
  requireAdmin,
  ah(async (req, res) => {
    const b = body(req);
    const date = b.dateKey ? dateKey(b.dateKey, 'Tanggal') : schoolNow().dateKey;
    const className = typeof b.className === 'string' && b.className !== 'Semua' ? b.className.slice(0, 30) : null;
    const rows = await sql`
      INSERT INTO attendance (student_id, nis, student_name, class_name, date, status, method, confidence, notes, created_by)
      SELECT s.id, s.nis, s.name, s.class_name, ${date}, 'Alpa', 'manual_admin', 100, 'Tidak ada catatan kehadiran', ${req.user!.id}
      FROM students s
      WHERE s.active AND (${className}::text IS NULL OR s.class_name = ${className})
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.student_id = s.id AND a.date = ${date})
      ON CONFLICT DO NOTHING
      RETURNING id`;
    audit(req, 'attendance.mark_absent', 'attendance', null, { date, className, count: rows.length });
    broadcast({ topic: 'attendance', op: 'reload' });
    res.json({ count: rows.length });
  })
);

// ---------------------------------------------------------------- laporan
// Rekap bulanan per siswa: GET /reports/monthly.csv?month=2026-11&className=XI%20RPL%201
attendanceRouter.get(
  '/reports/monthly.csv',
  requireAuth,
  ah(async (req, res) => {
    const month = typeof req.query.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month)
      ? req.query.month
      : schoolNow().dateKey.slice(0, 7);
    const className = typeof req.query.className === 'string' && req.query.className !== 'Semua'
      ? req.query.className.slice(0, 30)
      : null;
    const from = `${month}-01`;
    const [y, m] = month.split('-').map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const to = `${month}-${String(days).padStart(2, '0')}`;

    const students = await sql`SELECT id::text AS id, nis, name, class_name FROM students
                               WHERE active AND (${className}::text IS NULL OR class_name = ${className})
                               ORDER BY class_name, name`;
    const recs = await sql`SELECT coalesce(student_id::text, 'nis:' || nis) AS sid, nis, student_name, class_name,
                                  extract(day FROM date)::int AS d, status
                           FROM attendance WHERE date BETWEEN ${from} AND ${to}
                             AND (${className}::text IS NULL OR class_name = ${className})`;
    const code: Record<string, string> = { Hadir: 'H', Terlambat: 'T', Izin: 'I', Sakit: 'S', Alpa: 'A' };
    const byStudent = new Map<string, { nis: string; name: string; cls: string; days: Map<number, string> }>();
    for (const s of students) byStudent.set(s.id, { nis: s.nis, name: s.name, cls: s.class_name, days: new Map() });
    for (const r of recs) {
      let e = byStudent.get(r.sid);
      if (!e) {
        e = { nis: r.nis, name: r.student_name, cls: r.class_name, days: new Map() };
        byStudent.set(r.sid, e);
      }
      e.days.set(r.d, r.status);
    }

    const header = ['NIS', 'Nama', 'Kelas', ...Array.from({ length: days }, (_, i) => String(i + 1)), 'Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa'];
    const lines = [header.join(',')];
    const sorted = [...byStudent.values()].sort((a, b) => a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name));
    for (const e of sorted) {
      const tally: Record<string, number> = { Hadir: 0, Terlambat: 0, Izin: 0, Sakit: 0, Alpa: 0 };
      const cells = [];
      for (let d = 1; d <= days; d++) {
        const st = e.days.get(d);
        if (st) tally[st]++;
        cells.push(st ? code[st] : '');
      }
      lines.push([e.nis, e.name, e.cls, ...cells, tally.Hadir, tally.Terlambat, tally.Izin, tally.Sakit, tally.Alpa].map(csvCell).join(','));
    }
    lines.push('', 'Keterangan: H=Hadir, T=Terlambat, I=Izin, S=Sakit, A=Alpa');

    const fname = `rekap-absensi-${month}${className ? '-' + className.replace(/[^A-Za-z0-9]+/g, '_') : ''}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send('﻿' + lines.join('\r\n'));
  })
);

// Laporan lengkap: GET /reports/export?type=daily|monthly|period&format=xlsx|pdf|csv&date=|month=|from=&to=&className=
attendanceRouter.get(
  '/reports/export',
  requireAuth,
  ah(async (req, res) => {
    const p = parseReportQuery(req.query as Record<string, unknown>, req.user!.displayName || req.user!.username);
    const out = await renderReport(p);
    audit(req, 'reports.export', 'attendance', null, { type: p.type, format: p.format, from: p.from, to: p.to, className: p.className });
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(out.body);
  })
);

// Statistik ringkas harian (dipakai untuk monitoring / integrasi lain)
attendanceRouter.get(
  '/reports/summary',
  requireAuth,
  ah(async (req, res) => {
    const date = req.query.date ? dateKey(req.query.date, 'Tanggal') : schoolNow().dateKey;
    const limitDays = int(req.query.days, 'days', 1, 90, 1);
    const from = addDays(date, -(limitDays - 1));
    const rows = await sql`
      SELECT to_char(date, 'YYYY-MM-DD') AS date, status, count(*)::int AS total
      FROM attendance WHERE date BETWEEN ${from} AND ${date} GROUP BY date, status ORDER BY date`;
    const [{ total }] = await sql`SELECT count(*)::int AS total FROM students WHERE active`;
    res.json({ activeStudents: total, from, to: date, rows });
  })
);
