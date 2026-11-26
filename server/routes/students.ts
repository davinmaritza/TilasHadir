import { Router } from 'express';
import { sql } from '../db';
import { audit, requireAdmin, requireAuth } from '../auth';
import { broadcast } from '../events';
import {
  ah,
  badRequest,
  body,
  bool,
  decodeImage,
  descriptorToB64,
  encodeDescriptor,
  HttpError,
  notFound,
  str,
  uuid,
} from '../util';

export const studentsRouter = Router();

const PHOTO_MAX = 300 * 1024;

export const STUDENT_COLS = sql`id, nis, name, class_name, major, active, face_front, face_right, face_left,
  (photo IS NOT NULL) AS has_photo, created_by, created_at, updated_at,
  (extract(epoch FROM coalesce(face_enrolled_at, created_at)) * 1000)::bigint AS pv`;

/** Vektor wajah dikirim sebagai base64 Float32 (lebih kecil ~3x dibanding array JSON). */
export function mapStudent(r: Record<string, any>) {
  return {
    id: r.id,
    nis: r.nis,
    name: r.name,
    className: r.class_name,
    major: r.major,
    active: r.active,
    faceDescriptor: descriptorToB64(r.face_front),
    faceDescriptorRight: descriptorToB64(r.face_right),
    faceDescriptorLeft: descriptorToB64(r.face_left),
    photoDataUrl: r.has_photo ? `/api/media/students/${r.id}?v=${r.pv}` : '',
    ownerId: r.created_by || '',
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

const NIS_RE = /^[0-9A-Za-z-]{3,20}$/;
function cleanNis(v: unknown): string {
  const s = String(v ?? '').trim().replace(/[^0-9A-Za-z-]/g, '').slice(0, 20);
  if (!NIS_RE.test(s)) throw badRequest('NIS minimal 3 karakter (huruf/angka/strip).');
  return s;
}
function profileInput(b: Record<string, unknown>) {
  return {
    nis: cleanNis(b.nis),
    name: str(b.name, 'Nama siswa', { min: 2, max: 80 }),
    class_name: str(b.className, 'Kelas', { min: 1, max: 30 }),
    major: str(b.major ?? '', 'Kompetensi keahlian', { max: 60 }),
    active: bool(b.active, true),
  };
}

function isUniqueViolation(e: unknown) {
  return typeof e === 'object' && e !== null && ((e as any).errno === '23505' || (e as any).code === '23505' || /duplicate key/i.test(String((e as any).message)));
}

async function emitStudent(id: string) {
  const rows = await sql`SELECT ${STUDENT_COLS} FROM students WHERE id = ${id}`;
  if (rows.length) broadcast({ topic: 'students', op: 'upsert', data: mapStudent(rows[0]) });
  return rows[0] ? mapStudent(rows[0]) : null;
}

studentsRouter.get(
  '/students',
  requireAuth,
  ah(async (_req, res) => {
    const rows = await sql`SELECT ${STUDENT_COLS} FROM students ORDER BY class_name, name`;
    res.json(rows.map(mapStudent));
  })
);

studentsRouter.post(
  '/students',
  requireAdmin,
  ah(async (req, res) => {
    const v = profileInput(body(req));
    try {
      const [r] = await sql`INSERT INTO students ${sql({ ...v, created_by: req.user!.id })} RETURNING id`;
      audit(req, 'students.create', 'students', r.id, { nis: v.nis, name: v.name });
      res.status(201).json(await emitStudent(r.id));
    } catch (e) {
      if (isUniqueViolation(e)) throw new HttpError(409, `NIS ${v.nis} sudah terdaftar.`);
      throw e;
    }
  })
);

async function bulkInsert(req: Parameters<typeof audit>[0], items: unknown[], defaults?: { className?: string; major?: string }) {
  if (!Array.isArray(items) || items.length === 0) throw badRequest('Daftar siswa kosong.');
  if (items.length > 2000) throw badRequest('Maksimal 2000 siswa per impor.');
  const seen = new Set<string>();
  const rows: Array<Record<string, unknown>> = [];
  let invalid = 0;
  for (const it of items) {
    try {
      const o = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
      const v = profileInput({ ...o, className: o.className ?? defaults?.className, major: o.major ?? defaults?.major, active: true });
      const key = v.nis.toUpperCase();
      if (seen.has(key)) {
        invalid++;
        continue;
      }
      seen.add(key);
      rows.push({ ...v, created_by: req.user!.id });
    } catch {
      invalid++;
    }
  }
  let inserted = 0;
  // Batch 500 baris per query: cepat & tidak melebihi batas parameter PostgreSQL
  await sql.begin(async (tx) => {
    for (let i = 0; i < rows.length; i += 500) {
      const r = await tx`INSERT INTO students ${tx(rows.slice(i, i + 500))} ON CONFLICT DO NOTHING RETURNING id`;
      inserted += r.length;
    }
  });
  return { inserted, skipped: items.length - inserted, invalid };
}

studentsRouter.post(
  '/students/import',
  requireAdmin,
  ah(async (req, res) => {
    const result = await bulkInsert(req, body(req).items as unknown[]);
    audit(req, 'students.import', 'students', null, result);
    broadcast({ topic: 'students', op: 'reload' });
    res.json(result);
  })
);

studentsRouter.post(
  '/students/seed-sample',
  requireAdmin,
  ah(async (req, res) => {
    const major = 'Rekayasa Perangkat Lunak';
    const samples = [
      { nis: '24251001', name: 'Aditya Pratama', className: 'XI RPL 1', major },
      { nis: '24251002', name: 'Nadia Putri Maharani', className: 'XI RPL 1', major },
      { nis: '24251003', name: 'Rizky Fauzan Hakim', className: 'XI RPL 1', major },
      { nis: '24251004', name: 'Siti Aisyah Nurhaliza', className: 'XI RPL 2', major },
      { nis: '24251005', name: 'Bagas Kurniawan', className: 'XI RPL 2', major },
      { nis: '24251006', name: 'Dinda Rahmawati', className: 'XII RPL 1', major },
      { nis: '24251007', name: 'Fajar Ramadhan', className: 'XII RPL 1', major },
      { nis: '24251008', name: 'Keisha Azzahra', className: 'X PPLG 1', major: 'Pengembangan Perangkat Lunak dan Gim' },
    ];
    const result = await bulkInsert(req, samples);
    audit(req, 'students.seed', 'students', null, result);
    broadcast({ topic: 'students', op: 'reload' });
    res.json(result);
  })
);

studentsRouter.put(
  '/students/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Siswa');
    const v = profileInput(body(req));
    try {
      const rows = await sql`UPDATE students SET nis = ${v.nis}, name = ${v.name}, class_name = ${v.class_name},
                             major = ${v.major}, active = ${v.active} WHERE id = ${id} RETURNING id`;
      if (!rows.length) throw notFound('Siswa tidak ditemukan.');
    } catch (e) {
      if (isUniqueViolation(e)) throw new HttpError(409, `NIS ${v.nis} sudah dipakai siswa lain.`);
      throw e;
    }
    audit(req, 'students.update', 'students', id, { nis: v.nis, name: v.name, active: v.active });
    res.json(await emitStudent(id));
  })
);

studentsRouter.put(
  '/students/:id/face',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Siswa');
    const b = body(req);
    const front = encodeDescriptor(b.frontDescriptor, 'Vektor wajah depan');
    if (!front) throw badRequest('Vektor wajah tampak depan harus tepat 128 dimensi.');
    const right = encodeDescriptor(b.rightDescriptor, 'Vektor wajah kanan');
    const left = encodeDescriptor(b.leftDescriptor, 'Vektor wajah kiri');
    const photo =
      typeof b.photoDataUrl === 'string' && b.photoDataUrl.startsWith('data:')
        ? decodeImage(b.photoDataUrl, 'Foto wajah', PHOTO_MAX)
        : null;
    const rows = photo
      ? await sql`UPDATE students SET face_front = ${front}, face_right = ${right}, face_left = ${left},
                  photo = ${photo.data}, photo_mime = ${photo.mime}, face_enrolled_at = now()
                  WHERE id = ${id} RETURNING id`
      : await sql`UPDATE students SET face_front = ${front}, face_right = ${right}, face_left = ${left},
                  face_enrolled_at = now() WHERE id = ${id} RETURNING id`;
    if (!rows.length) throw notFound('Siswa tidak ditemukan.');
    audit(req, 'students.enroll_face', 'students', id, { angles: [front, right, left].filter(Boolean).length });
    res.json(await emitStudent(id));
  })
);

studentsRouter.delete(
  '/students/:id/face',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Siswa');
    const rows = await sql`UPDATE students SET face_front = NULL, face_right = NULL, face_left = NULL,
                           photo = NULL, photo_mime = NULL, face_enrolled_at = NULL WHERE id = ${id} RETURNING id`;
    if (!rows.length) throw notFound('Siswa tidak ditemukan.');
    audit(req, 'students.clear_face', 'students', id);
    res.json(await emitStudent(id));
  })
);

studentsRouter.delete(
  '/students/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Siswa');
    const rows = await sql`DELETE FROM students WHERE id = ${id} RETURNING nis, name`;
    if (!rows.length) throw notFound('Siswa tidak ditemukan.');
    audit(req, 'students.delete', 'students', id, { nis: rows[0].nis, name: rows[0].name });
    broadcast({ topic: 'students', op: 'delete', id });
    res.json({ ok: true });
  })
);
