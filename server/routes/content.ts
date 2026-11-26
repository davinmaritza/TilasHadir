import { Router } from 'express';
import { sql } from '../db';
import { audit, requireAdmin, requireAuth } from '../auth';
import { broadcast } from '../events';
import { ah, badRequest, body, bool, dateKey, decodeImage, int, notFound, oneOf, optStr, optTime, str, time, toAuthEmail, uuid } from '../util';

export const contentRouter = Router();

// ================================================================ SETTINGS
export async function loadSettings() {
  const [s] = await sql`
    SELECT school_name, department, to_char(entry_time, 'HH24:MI') AS entry_time,
           to_char(late_cutoff_time, 'HH24:MI') AS late_cutoff_time, to_char(exit_time, 'HH24:MI') AS exit_time,
           to_char(tv_board_start, 'HH24:MI') AS tv_board_start, tv_board_theme, tv_board_enabled,
           face_threshold, auto_save_enabled, updated_at
    FROM settings WHERE id = 1`;
  const teachers = await sql`SELECT username FROM users WHERE role = 'teacher' AND active ORDER BY username`;
  return {
    id: 'school',
    schoolName: s.school_name,
    department: s.department,
    entryTime: s.entry_time,
    lateCutoffTime: s.late_cutoff_time,
    exitTime: s.exit_time,
    tvBoardStart: s.tv_board_start || '',
    tvBoardTheme: s.tv_board_theme,
    tvBoardEnabled: s.tv_board_enabled,
    faceThreshold: Number(Number(s.face_threshold).toFixed(2)),
    autoSaveEnabled: s.auto_save_enabled,
    ownerId: '',
    authorizedTeacherEmails: teachers.map((t: { username: string }) => toAuthEmail(t.username)),
    updatedAt: new Date(s.updated_at).toISOString(),
  };
}

contentRouter.get(
  '/settings',
  requireAuth,
  ah(async (_req, res) => {
    res.json(await loadSettings());
  })
);

contentRouter.put(
  '/settings',
  requireAdmin,
  ah(async (req, res) => {
    const b = body(req);
    const entry = time(b.entryTime, 'Jam masuk');
    const late = time(b.lateCutoffTime, 'Batas terlambat');
    const exit = time(b.exitTime, 'Jam pulang');
    const tvBoard = optTime(b.tvBoardStart, 'Jam papan info TV');
    const tvTheme = b.tvBoardTheme === 'blue' ? 'blue' : 'light';
    const tvEnabled = bool(b.tvBoardEnabled, false);
    if (!(entry <= late && late < exit)) {
      throw badRequest('Urutan jam harus: Jam masuk ≤ Batas terlambat < Jam pulang.');
    }
    const threshold = Number(b.faceThreshold);
    if (!Number.isFinite(threshold) || threshold < 0.2 || threshold > 0.9) {
      throw badRequest('Ambang kecocokan wajah harus antara 0.20 - 0.90.');
    }
    await sql`UPDATE settings SET
        school_name = ${str(b.schoolName, 'Nama sekolah', { min: 2, max: 100 })},
        department = ${str(b.department, 'Jurusan', { min: 2, max: 80 })},
        entry_time = ${entry}, late_cutoff_time = ${late}, exit_time = ${exit},
        face_threshold = ${threshold}, auto_save_enabled = ${bool(b.autoSaveEnabled, true)},
        tv_board_start = ${tvBoard}, tv_board_theme = ${tvTheme}, tv_board_enabled = ${tvEnabled},
        updated_by = ${req.user!.id}
      WHERE id = 1`;
    audit(req, 'settings.update', 'settings', '1', { entry, late, exit, threshold });
    const s = await loadSettings();
    broadcast({ topic: 'settings', op: 'upsert', data: s });
    res.json(s);
  })
);

// ================================================================ NEWS
const mapNews = (r: Record<string, any>) => ({
  id: r.id,
  title: r.title,
  content: r.content,
  active: r.active,
  order: r.sort_order,
  ownerId: r.created_by || '',
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

contentRouter.get(
  '/news',
  requireAuth,
  ah(async (_req, res) => {
    const rows = await sql`SELECT * FROM news ORDER BY sort_order, title`;
    res.json(rows.map(mapNews));
  })
);

function newsInput(b: Record<string, unknown>) {
  return {
    title: str(b.title, 'Judul', { min: 1, max: 80 }),
    content: str(b.content, 'Isi berita', { min: 1, max: 240 }),
    active: bool(b.active, true),
    sort_order: int(b.order, 'Urutan', 0, 10000, 1),
  };
}

contentRouter.post(
  '/news',
  requireAdmin,
  ah(async (req, res) => {
    const [r] = await sql`INSERT INTO news ${sql({ ...newsInput(body(req)), created_by: req.user!.id })} RETURNING *`;
    audit(req, 'news.create', 'news', r.id);
    broadcast({ topic: 'news', op: 'reload' });
    res.status(201).json(mapNews(r));
  })
);

contentRouter.put(
  '/news/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Berita');
    const v = newsInput(body(req));
    const rows = await sql`UPDATE news SET title = ${v.title}, content = ${v.content}, active = ${v.active},
                           sort_order = ${v.sort_order} WHERE id = ${id} RETURNING *`;
    if (!rows.length) throw notFound('Berita tidak ditemukan.');
    audit(req, 'news.update', 'news', id);
    broadcast({ topic: 'news', op: 'reload' });
    res.json(mapNews(rows[0]));
  })
);

contentRouter.delete(
  '/news/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Berita');
    const rows = await sql`DELETE FROM news WHERE id = ${id} RETURNING id`;
    if (!rows.length) throw notFound('Berita tidak ditemukan.');
    audit(req, 'news.delete', 'news', id);
    broadcast({ topic: 'news', op: 'reload' });
    res.json({ ok: true });
  })
);

contentRouter.post(
  '/news/seed-sample',
  requireAdmin,
  ah(async (req, res) => {
    const samples = [
      { title: 'Info Sekolah', content: 'Siswa diimbau hadir 15 menit sebelum bel masuk pukul 07:00 WIB dan melakukan pemindaian wajah di kamera.', active: true, sort_order: 1 },
      { title: 'Jurusan RPL', content: 'Kegiatan praktikum Rekayasa Perangkat Lunak dilaksanakan di Lab Komputer sesuai jadwal kelas masing-masing.', active: true, sort_order: 2 },
      { title: 'Telkomsel by.U', content: 'Dukungan konektivitas digital pelajar bersama Telkomsel by.U untuk mendukung pembelajaran digital di SMKN 13 Bandung.', active: true, sort_order: 3 },
    ].map((s) => ({ ...s, created_by: req.user!.id }));
    await sql`INSERT INTO news ${sql(samples)}`;
    audit(req, 'news.seed', 'news');
    broadcast({ topic: 'news', op: 'reload' });
    res.json({ count: samples.length });
  })
);

// ================================================================ GALLERY
const GALLERY_MAX = 3 * 1024 * 1024;
const mapGallery = (r: Record<string, any>) => ({
  id: r.id,
  title: r.title,
  caption: r.caption,
  imageDataUrl: `/api/media/gallery/${r.id}?v=${r.v}`,
  active: r.active,
  order: r.sort_order,
  ownerId: r.created_by || '',
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});
const GALLERY_COLS = sql`id, title, caption, active, sort_order, created_by, created_at, updated_at,
                         (extract(epoch FROM updated_at) * 1000)::bigint AS v`;

contentRouter.get(
  '/gallery',
  requireAuth,
  ah(async (_req, res) => {
    const rows = await sql`SELECT ${GALLERY_COLS} FROM gallery ORDER BY sort_order, title`;
    res.json(rows.map(mapGallery));
  })
);

function galleryInput(b: Record<string, unknown>) {
  return {
    title: str(b.title, 'Judul foto', { min: 1, max: 80 }),
    caption: optStr(b.caption, 'Keterangan', 200),
    active: bool(b.active, true),
    sort_order: int(b.order, 'Urutan', 0, 10000, 1),
  };
}

contentRouter.post(
  '/gallery',
  requireAdmin,
  ah(async (req, res) => {
    const b = body(req);
    const img = decodeImage(b.imageDataUrl, 'Foto', GALLERY_MAX);
    if (!img) throw badRequest('Foto wajib diunggah.');
    const [r] = await sql`INSERT INTO gallery ${sql({
      ...galleryInput(b),
      image: img.data,
      image_mime: img.mime,
      created_by: req.user!.id,
    })} RETURNING ${GALLERY_COLS}`;
    audit(req, 'gallery.create', 'gallery', r.id);
    broadcast({ topic: 'gallery', op: 'reload' });
    res.status(201).json(mapGallery(r));
  })
);

contentRouter.put(
  '/gallery/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Foto');
    const b = body(req);
    const v = galleryInput(b);
    // imageDataUrl berupa URL /api/media/... berarti gambar tidak diganti
    const img = typeof b.imageDataUrl === 'string' && b.imageDataUrl.startsWith('data:')
      ? decodeImage(b.imageDataUrl, 'Foto', GALLERY_MAX)
      : null;
    const rows = img
      ? await sql`UPDATE gallery SET title = ${v.title}, caption = ${v.caption}, active = ${v.active},
                  sort_order = ${v.sort_order}, image = ${img.data}, image_mime = ${img.mime}
                  WHERE id = ${id} RETURNING ${GALLERY_COLS}`
      : await sql`UPDATE gallery SET title = ${v.title}, caption = ${v.caption}, active = ${v.active},
                  sort_order = ${v.sort_order} WHERE id = ${id} RETURNING ${GALLERY_COLS}`;
    if (!rows.length) throw notFound('Foto tidak ditemukan.');
    audit(req, 'gallery.update', 'gallery', id);
    broadcast({ topic: 'gallery', op: 'reload' });
    res.json(mapGallery(rows[0]));
  })
);

contentRouter.delete(
  '/gallery/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Foto');
    const rows = await sql`DELETE FROM gallery WHERE id = ${id} RETURNING id`;
    if (!rows.length) throw notFound('Foto tidak ditemukan.');
    audit(req, 'gallery.delete', 'gallery', id);
    broadcast({ topic: 'gallery', op: 'reload' });
    res.json({ ok: true });
  })
);

// ================================================================ KONTEN LAYAR TV
// Jadwal, agenda, prestasi, sponsor (dan nanti karya siswa via QR) untuk mode idle Layar TV.
const DISPLAY_KINDS = ['schedule', 'agenda', 'achievement', 'sponsor', 'artwork'] as const;
const DISPLAY_STATUS = ['pending', 'approved', 'rejected'] as const;
const DISPLAY_IMG_MAX = 3 * 1024 * 1024;
const DISPLAY_COLS = sql`id, kind, title, body, image IS NOT NULL AS has_image, to_char(event_date, 'YYYY-MM-DD') AS event_date,
                         day_of_week, to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time,
                         status, source, submitter_name, submitter_class, active, sort_order, created_by, created_at, updated_at,
                         (extract(epoch FROM updated_at) * 1000)::bigint AS v`;
const mapDisplay = (r: Record<string, any>) => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  body: r.body,
  imageUrl: r.has_image ? `/api/media/display/${r.id}?v=${r.v}` : '',
  eventDate: r.event_date || '',
  dayOfWeek: r.day_of_week ?? null,
  startTime: r.start_time || '',
  endTime: r.end_time || '',
  status: r.status,
  source: r.source,
  submitterName: r.submitter_name,
  submitterClass: r.submitter_class,
  active: r.active,
  order: r.sort_order,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

function displayInput(b: Record<string, unknown>) {
  const kind = oneOf(b.kind, 'Jenis konten', DISPLAY_KINDS);
  const v = {
    kind,
    title: str(b.title, kind === 'schedule' ? 'Mata pelajaran' : 'Judul', { min: 1, max: 120 }),
    body: optStr(b.body, 'Keterangan', 400),
    event_date: null as string | null,
    day_of_week: null as number | null,
    start_time: null as string | null,
    end_time: null as string | null,
    status: b.status === undefined ? 'approved' : oneOf(b.status, 'Status', DISPLAY_STATUS),
    submitter_name: optStr(b.submitterName, 'Nama pengirim', 120),
    submitter_class: optStr(b.submitterClass, 'Kelas pengirim', 40),
    active: bool(b.active, true),
    sort_order: int(b.order, 'Urutan', 0, 10000, 1),
  };
  if (kind === 'schedule') {
    v.day_of_week = int(b.dayOfWeek, 'Hari', 1, 7);
    v.start_time = time(b.startTime, 'Jam mulai');
    v.end_time = time(b.endTime, 'Jam selesai');
    if (v.start_time >= v.end_time) throw badRequest('Jam selesai harus setelah jam mulai.');
  } else if (kind === 'agenda') {
    v.event_date = dateKey(b.eventDate, 'Tanggal agenda');
    v.start_time = optTime(b.startTime, 'Jam');
  } else if (b.eventDate) {
    v.event_date = dateKey(b.eventDate, 'Tanggal');
  }
  return v;
}

contentRouter.get(
  '/display',
  requireAuth,
  ah(async (_req, res) => {
    const rows = await sql`SELECT ${DISPLAY_COLS} FROM display_items ORDER BY kind, sort_order, created_at`;
    res.json(rows.map(mapDisplay));
  })
);

contentRouter.post(
  '/display',
  requireAdmin,
  ah(async (req, res) => {
    const b = body(req);
    const v = displayInput(b);
    const img = decodeImage(b.imageDataUrl, 'Gambar', DISPLAY_IMG_MAX);
    if (v.kind === 'sponsor' && !img) throw badRequest('Banner sponsor wajib diunggah.');
    const [r] = await sql`INSERT INTO display_items ${sql({
      ...v,
      image: img?.data ?? null,
      image_mime: img?.mime ?? null,
      created_by: req.user!.id,
    })} RETURNING ${DISPLAY_COLS}`;
    audit(req, 'display.create', 'display_items', r.id, { kind: v.kind });
    broadcast({ topic: 'display', op: 'reload' });
    res.status(201).json(mapDisplay(r));
  })
);

contentRouter.put(
  '/display/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Konten');
    const b = body(req);
    const v = displayInput(b);
    // imageDataUrl: data:... = ganti gambar, '' = hapus gambar, URL /api/media/... = tidak diubah
    const raw = typeof b.imageDataUrl === 'string' ? b.imageDataUrl : undefined;
    const img = raw && raw.startsWith('data:') ? decodeImage(raw, 'Gambar', DISPLAY_IMG_MAX) : null;
    const removeImage = raw === '' && v.kind !== 'sponsor';
    const rows = await sql`UPDATE display_items SET
        kind = ${v.kind}, title = ${v.title}, body = ${v.body}, event_date = ${v.event_date},
        day_of_week = ${v.day_of_week}, start_time = ${v.start_time}, end_time = ${v.end_time},
        status = ${v.status}, submitter_name = ${v.submitter_name}, submitter_class = ${v.submitter_class},
        active = ${v.active}, sort_order = ${v.sort_order}
      WHERE id = ${id} RETURNING id`;
    if (!rows.length) throw notFound('Konten tidak ditemukan.');
    if (img) {
      await sql`UPDATE display_items SET image = ${img.data}, image_mime = ${img.mime} WHERE id = ${id}`;
    } else if (removeImage) {
      await sql`UPDATE display_items SET image = NULL, image_mime = NULL WHERE id = ${id}`;
    }
    const fresh = await sql`SELECT ${DISPLAY_COLS} FROM display_items WHERE id = ${id}`;
    audit(req, 'display.update', 'display_items', id, { kind: v.kind });
    broadcast({ topic: 'display', op: 'reload' });
    res.json(mapDisplay(fresh[0]));
  })
);

contentRouter.delete(
  '/display/:id',
  requireAdmin,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'Konten');
    const rows = await sql`DELETE FROM display_items WHERE id = ${id} RETURNING id`;
    if (!rows.length) throw notFound('Konten tidak ditemukan.');
    audit(req, 'display.delete', 'display_items', id);
    broadcast({ topic: 'display', op: 'reload' });
    res.json({ ok: true });
  })
);

// ================================================================ MEDIA (foto siswa & galeri)
// URL selalu memakai ?v=<versi>, jadi aman di-cache lama oleh browser.
contentRouter.get(
  '/media/:kind/:id',
  requireAuth,
  ah(async (req, res) => {
    const id = uuid(req.params.id, 'File');
    const rows =
      req.params.kind === 'gallery'
        ? await sql`SELECT image AS data, image_mime AS mime FROM gallery WHERE id = ${id}`
        : req.params.kind === 'students'
          ? await sql`SELECT photo AS data, photo_mime AS mime FROM students WHERE id = ${id} AND photo IS NOT NULL`
          : req.params.kind === 'display'
            ? await sql`SELECT image AS data, image_mime AS mime FROM display_items WHERE id = ${id} AND image IS NOT NULL`
            : [];
    if (!rows.length || !rows[0].data) throw notFound('File tidak ditemukan.');
    res.setHeader('Content-Type', rows[0].mime || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(rows[0].data));
  })
);
