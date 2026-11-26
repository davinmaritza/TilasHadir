/**
 * Migrasi data lama Firebase (Firestore) -> PostgreSQL. Jalankan SEKALI.
 *
 *   docker compose --profile migrate run --rm absensi-migrate
 *
 * Langkah:
 *   1. Login ke Firebase memakai akun admin lama (FIREBASE_USERNAME / FIREBASE_PASSWORD)
 *   2. Dump semua koleksi ke backups/firebase-dump-<waktu>.json (cadangan mentah)
 *   3. Import ke PostgreSQL: siswa (+vektor & foto wajah), absensi, pengaturan, berita, galeri
 *
 * Bisa juga import dari file dump yang sudah ada:  FROM_JSON=/backups/firebase-dump-xxx.json
 * Akun login TIDAK bisa dipindah (password Firebase tidak bisa dibaca) -> buat ulang akun guru di panel Admin.
 */
import { SQL } from 'bun';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

type Doc = Record<string, any> & { id: string };
type Dump = Record<'students' | 'attendance' | 'settings' | 'news' | 'gallery', Doc[]>;

const DOMAIN = 'smkn13bandung.sch.id';
const OUT_DIR = process.env.BACKUP_DIR || path.resolve(import.meta.dir, '../backups');
const FORCE = process.argv.includes('--force') || process.env.FORCE === 'true';

async function dumpFromFirebase(): Promise<Dump> {
  const { initializeApp } = await import('firebase/app');
  const { getAuth, signInWithEmailAndPassword } = await import('firebase/auth');
  const { collection, getDocs, getFirestore } = await import('firebase/firestore');
  const cfg = JSON.parse(readFileSync(path.resolve(import.meta.dir, 'firebase-config.json'), 'utf8'));

  const user = (process.env.FIREBASE_USERNAME || 'admin').trim().toLowerCase();
  const email = user.includes('@') ? user : `${user}@${DOMAIN}`;
  const pw = process.env.FIREBASE_PASSWORD;
  if (!pw) throw new Error('Isi FIREBASE_PASSWORD (password akun admin di aplikasi lama).');

  const app = initializeApp(cfg);
  await signInWithEmailAndPassword(getAuth(app), email, pw);
  console.log(`[firebase] login sebagai ${email}`);
  const db = getFirestore(app, cfg.firestoreDatabaseId);

  const dump = {} as Dump;
  for (const name of ['students', 'attendance', 'settings', 'news', 'gallery'] as const) {
    const snap = await getDocs(collection(db, name));
    dump[name] = snap.docs.map((d) => {
      const raw = d.data();
      for (const k of ['createdAt', 'updatedAt']) {
        if (raw[k]?.toDate) raw[k] = raw[k].toDate().toISOString();
      }
      return { id: d.id, ...raw };
    });
    console.log(`[firebase] ${name}: ${dump[name].length} dokumen`);
  }
  return dump;
}

// ---------------------------------------------------------------- helper konversi
const vec = (v: unknown): Buffer | null =>
  Array.isArray(v) && v.length === 128 && v.every((x) => typeof x === 'number' && Number.isFinite(x))
    ? Buffer.from(new Float32Array(v).buffer)
    : null;

function img(v: unknown, max: number): { data: Buffer; mime: string } | null {
  if (typeof v !== 'string') return null;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(v.trim());
  if (!m) return null;
  const data = Buffer.from(m[2], 'base64');
  return data.byteLength > 0 && data.byteLength <= max ? { data, mime: m[1] } : null;
}

const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
const timeOrNull = (v: unknown) => (typeof v === 'string' && /^\d{2}:\d{2}(:\d{2})?$/.test(v.trim()) ? v.trim() : null);
const ts = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString());
const STATUSES = ['Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa'];
const METHODS = ['face_webcam', 'face_photo', 'manual_admin'];

async function importToPostgres(dump: Dump) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL wajib diisi.');
  const sql = new SQL(url);

  const [{ c }] = await sql`SELECT count(*)::int AS c FROM students`;
  if (c > 0 && !FORCE) {
    throw new Error(`Tabel students sudah berisi ${c} baris. Jalankan dengan FORCE=true bila yakin ingin menambah data.`);
  }

  const stats = { students: 0, studentsSkipped: 0, attendance: 0, attendanceSkipped: 0, news: 0, gallery: 0 };
  const idMap = new Map<string, string>();

  await sql.begin(async (tx) => {
    // ---- siswa
    for (const s of dump.students) {
      const nis = clip(s.nis, 20).replace(/[^0-9A-Za-z-]/g, '');
      const name = clip(s.name, 80);
      if (nis.length < 3 || name.length < 2) {
        stats.studentsSkipped++;
        continue;
      }
      const photo = img(s.photoDataUrl, 300 * 1024);
      const front = vec(s.faceDescriptor);
      const rows = await tx`
        INSERT INTO students (nis, name, class_name, major, active, face_front, face_right, face_left,
                              photo, photo_mime, face_enrolled_at, created_at)
        VALUES (${nis}, ${name}, ${clip(s.className, 30) || '-'}, ${clip(s.major, 60)}, ${s.active !== false},
                ${front}, ${vec(s.faceDescriptorRight)}, ${vec(s.faceDescriptorLeft)},
                ${photo?.data ?? null}, ${photo?.mime ?? null}, ${front ? ts(s.updatedAt) : null}, ${ts(s.createdAt)})
        ON CONFLICT DO NOTHING RETURNING id`;
      if (rows.length) {
        idMap.set(s.id, rows[0].id);
        stats.students++;
      } else {
        // NIS sudah ada -> pakai baris yang ada untuk relasi absensi
        const [ex] = await tx`SELECT id FROM students WHERE upper(nis) = upper(${nis})`;
        if (ex) idMap.set(s.id, ex.id);
        stats.studentsSkipped++;
        console.warn(`[import] NIS ganda dilewati: ${nis} (${name})`);
      }
    }

    // ---- absensi
    for (const a of dump.attendance) {
      const date = typeof a.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.dateKey) ? a.dateKey : null;
      if (!date || !STATUSES.includes(a.status)) {
        stats.attendanceSkipped++;
        continue;
      }
      const sid = idMap.get(a.studentId) ?? null;
      const coMethod = METHODS.includes(a.checkOutMethod) ? a.checkOutMethod : null;
      const checkOut = timeOrNull(a.checkOutTimeStr);
      const rows = await tx`
        INSERT INTO attendance (student_id, nis, student_name, class_name, date, check_in, check_out, check_out_method,
                                check_out_confidence, status, method, confidence, notes, created_at)
        VALUES (${sid}, ${clip(a.nis, 20) || '-'}, ${clip(a.studentName, 80) || '-'}, ${clip(a.className, 30) || '-'},
                ${date}, ${timeOrNull(a.timeStr)}, ${checkOut}, ${checkOut ? coMethod ?? 'manual_admin' : null},
                ${Math.max(0, Math.min(100, Math.round(Number(a.checkOutConfidence) || 0)))},
                ${a.status}, ${METHODS.includes(a.method) ? a.method : 'manual_admin'},
                ${Math.max(0, Math.min(100, Math.round(Number(a.confidence) || 0)))}, ${clip(a.notes, 200)}, ${ts(a.createdAt)})
        ON CONFLICT DO NOTHING RETURNING id`;
      if (rows.length) stats.attendance++;
      else stats.attendanceSkipped++;
    }

    // ---- pengaturan (ambil dokumen yang paling baru diubah)
    const cfg = [...dump.settings].sort((x, y) => String(y.updatedAt).localeCompare(String(x.updatedAt)))[0];
    if (cfg) {
      const th = Number(cfg.faceThreshold);
      await tx`UPDATE settings SET
        school_name = ${clip(cfg.schoolName, 100) || 'SMKN 13 Bandung'},
        department = ${clip(cfg.department, 80) || 'Rekayasa Perangkat Lunak (RPL)'},
        entry_time = ${timeOrNull(cfg.entryTime) ?? '07:00'},
        late_cutoff_time = ${timeOrNull(cfg.lateCutoffTime) ?? '07:15'},
        exit_time = ${timeOrNull(cfg.exitTime) ?? '15:00'},
        face_threshold = ${Number.isFinite(th) && th >= 0.2 && th <= 0.9 ? th : 0.5},
        auto_save_enabled = ${cfg.autoSaveEnabled !== false}
        WHERE id = 1`;
    }

    // ---- berita
    for (const n of dump.news) {
      const title = clip(n.title, 80);
      const content = clip(n.content, 240);
      if (!title || !content) continue;
      await tx`INSERT INTO news (title, content, active, sort_order, created_at)
               VALUES (${title}, ${content}, ${n.active !== false}, ${Math.max(0, Math.min(10000, Number(n.order) || 1))}, ${ts(n.createdAt)})`;
      stats.news++;
    }

    // ---- galeri
    for (const g of dump.gallery) {
      const image = img(g.imageDataUrl, 3 * 1024 * 1024);
      const title = clip(g.title, 80);
      if (!image || !title) continue;
      await tx`INSERT INTO gallery (title, caption, image, image_mime, active, sort_order, created_at)
               VALUES (${title}, ${clip(g.caption, 200)}, ${image.data}, ${image.mime}, ${g.active !== false},
                       ${Math.max(0, Math.min(10000, Number(g.order) || 1))}, ${ts(g.createdAt)})`;
      stats.gallery++;
    }
  });

  console.log('[import] selesai:', stats);
  await sql.close();
}

async function main() {
  let dump: Dump;
  if (process.env.FROM_JSON) {
    dump = JSON.parse(readFileSync(process.env.FROM_JSON, 'utf8'));
    console.log(`[dump] memakai file ${process.env.FROM_JSON}`);
  } else {
    dump = await dumpFromFirebase();
    mkdirSync(OUT_DIR, { recursive: true });
    const file = path.join(OUT_DIR, `firebase-dump-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(file, JSON.stringify(dump));
    console.log(`[dump] cadangan mentah tersimpan: ${file}`);
  }
  if (process.env.DUMP_ONLY === 'true') return;
  await importToPostgres(dump);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('[migrasi] GAGAL:', e?.message || e);
    process.exit(1);
  });
