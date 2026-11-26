/**
 * Laporan absensi: Harian, Rekap Bulanan (matriks), Rekap Periode — format XLSX, PDF, CSV.
 */
import { sql } from './db';
import {
  renderCsvBuffer,
  renderPdfBuffer,
  renderXlsxBuffer,
  type Col,
  type ReportModel,
} from './reportRenderers';
import { loadSettings } from './routes/content';
import {
  dateParts,
  datesBetween,
  dayOfWeekUtc,
  fmtDate,
  fmtDateLong,
  MONTHS_ID,
  summaryOf,
  type AttendanceReportStatus,
  type ReportParams,
} from './reportUtils';

export { fmtDate, parseReportQuery, type ReportFormat, type ReportParams, type ReportType } from './reportUtils';
export type { Col, ReportModel } from './reportRenderers';

type Status = AttendanceReportStatus;

const STATUSES: Status[] = ['Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa'];
const CODE: Record<Status, string> = { Hadir: 'H', Terlambat: 'T', Izin: 'I', Sakit: 'S', Alpa: 'A' };

// ------------------------------------------------------------------ data
interface StudentRow { sid: string; nis: string; name: string; cls: string }

async function loadStudents(cls: string | null, from: string, to: string): Promise<StudentRow[]> {
  const rows = await sql`
    SELECT id::text AS sid, nis, name, class_name AS cls FROM students
    WHERE active AND (${cls}::text IS NULL OR class_name = ${cls})
    UNION
    SELECT DISTINCT coalesce(student_id::text, 'nis:' || nis), nis, student_name, class_name FROM attendance
    WHERE date BETWEEN ${from} AND ${to} AND (${cls}::text IS NULL OR class_name = ${cls})
      AND (student_id IS NULL OR student_id NOT IN (SELECT id FROM students WHERE active))`;
  return (rows as StudentRow[]).sort((a, b) => a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name));
}

interface DailyRow extends StudentRow {
  checkIn: string; checkOut: string; status: Status | 'Belum tercatat'; method: string; confidence: number | null; notes: string;
}
const METHOD: Record<string, string> = { face_webcam: 'Kamera Wajah', face_photo: 'Unggah Foto', manual_admin: 'Input Admin' };

async function loadDaily(date: string, cls: string | null): Promise<DailyRow[]> {
  const students = await loadStudents(cls, date, date);
  const recs = await sql`
    SELECT coalesce(student_id::text, 'nis:' || nis) AS sid, to_char(check_in, 'HH24:MI') AS ci, to_char(check_out, 'HH24:MI') AS co,
           status, method, confidence, notes
    FROM attendance WHERE date = ${date} AND (${cls}::text IS NULL OR class_name = ${cls})`;
  const map = new Map((recs as any[]).map((r) => [r.sid, r]));
  return students.map((s) => {
    const r = map.get(s.sid);
    return {
      ...s,
      checkIn: r?.ci || '',
      checkOut: r?.co || '',
      status: (r?.status as Status) || 'Belum tercatat',
      method: r ? METHOD[r.method] || r.method : '',
      confidence: r ? Number(r.confidence) : null,
      notes: r?.notes || '',
    };
  });
}

interface MatrixRow extends StudentRow { byDate: Map<string, Status>; tally: Record<Status, number>; lateMinutes: number; pct: number }

async function loadMatrix(from: string, to: string, cls: string | null, lateCutoff: string) {
  const students = await loadStudents(cls, from, to);
  const recs = await sql`
    SELECT coalesce(student_id::text, 'nis:' || nis) AS sid, to_char(date, 'YYYY-MM-DD') AS d, status,
           CASE WHEN status = 'Terlambat' AND check_in IS NOT NULL
                THEN greatest(0, extract(epoch FROM (check_in - ${lateCutoff}::time)) / 60)::int ELSE 0 END AS late
    FROM attendance WHERE date BETWEEN ${from} AND ${to} AND (${cls}::text IS NULL OR class_name = ${cls})`;
  // Hari efektif = tanggal yang punya catatan absensi (sekolah buka), bukan sekadar Senin–Jumat.
  const effective = [...new Set((recs as any[]).map((r) => r.d as string))].sort();
  const rows: MatrixRow[] = students.map((s) => ({
    ...s, byDate: new Map(), tally: { Hadir: 0, Terlambat: 0, Izin: 0, Sakit: 0, Alpa: 0 }, lateMinutes: 0, pct: 0,
  }));
  const idx = new Map(rows.map((r) => [r.sid, r]));
  for (const r of recs as any[]) {
    const e = idx.get(r.sid);
    if (!e) continue;
    e.byDate.set(r.d, r.status);
    e.tally[r.status as Status]++;
    e.lateMinutes += Number(r.late) || 0;
  }
  for (const r of rows) {
    r.pct = effective.length ? Math.round(((r.tally.Hadir + r.tally.Terlambat) / effective.length) * 1000) / 10 : 0;
  }
  return { rows, effective };
}

// ------------------------------------------------------------------ model laporan (dipakai semua format)
export async function buildModel(p: ReportParams): Promise<ReportModel> {
  const settings = await loadSettings();
  const clsLabel = p.className ? `Kelas ${p.className}` : 'Semua Kelas';
  const clsFile = p.className ? `-${p.className.replace(/[^A-Za-z0-9]+/g, '_')}` : '';

  if (p.type === 'daily') {
    const rows = await loadDaily(p.from, p.className);
    const c = summaryOf(rows);
    const present = (c.Hadir ?? 0) + (c.Terlambat ?? 0);
    return {
      title: 'LAPORAN ABSENSI HARIAN',
      subtitle: `${fmtDateLong(p.from)} · ${clsLabel}`,
      fileBase: `absensi-harian-${p.from}${clsFile}`,
      landscape: false,
      cols: [
        { key: 'no', header: 'No', width: 5, align: 'center', pdfWidth: 22 },
        { key: 'nis', header: 'NIS', width: 13, pdfWidth: 58 },
        { key: 'name', header: 'Nama Siswa', width: 30, pdfWidth: 130 },
        { key: 'cls', header: 'Kelas', width: 12, pdfWidth: 55 },
        { key: 'checkIn', header: 'Masuk', width: 8, align: 'center', pdfWidth: 34 },
        { key: 'checkOut', header: 'Pulang', width: 8, align: 'center', pdfWidth: 34 },
        { key: 'status', header: 'Status', width: 15, align: 'center', pdfWidth: 64 },
        { key: 'method', header: 'Metode', width: 14, pdfWidth: 60 },
        { key: 'notes', header: 'Keterangan', width: 28, pdfWidth: 58 },
      ],
      rows: rows.map((r, i) => ({ no: i + 1, nis: r.nis, name: r.name, cls: r.cls, checkIn: r.checkIn || '-', checkOut: r.checkOut || '-', status: r.status, method: r.method || '-', notes: r.notes })),
      colorCols: new Set(['status']),
      shadeCols: new Set(),
      summary: [
        ['Jumlah siswa', rows.length],
        ['Hadir tepat waktu', c.Hadir ?? 0],
        ['Terlambat', c.Terlambat ?? 0],
        ['Izin', c.Izin ?? 0],
        ['Sakit', c.Sakit ?? 0],
        ['Alpa', c.Alpa ?? 0],
        ['Belum tercatat', c['Belum tercatat'] ?? 0],
        ['Sudah absen pulang', rows.filter((r) => r.checkOut).length],
        ['Persentase kehadiran', `${rows.length ? Math.round((present / rows.length) * 1000) / 10 : 0}%`],
      ],
      legend: `Jam masuk resmi ${settings.entryTime}, batas terlambat ${settings.lateCutoffTime}, jam pulang ${settings.exitTime}.`,
    };
  }

  const { rows, effective } = await loadMatrix(p.from, p.to, p.className, settings.lateCutoffTime);
  const totals = STATUSES.reduce((acc, s) => ({ ...acc, [s]: rows.reduce((n, r) => n + r.tally[s], 0) }), {} as Record<Status, number>);
  const avgPct = rows.length ? Math.round((rows.reduce((n, r) => n + r.pct, 0) / rows.length) * 10) / 10 : 0;
  const summary: Array<[string, string | number]> = [
    ['Jumlah siswa', rows.length],
    ['Hari efektif (ada absensi)', effective.length],
    ['Total Hadir', totals.Hadir],
    ['Total Terlambat', totals.Terlambat],
    ['Total Izin', totals.Izin],
    ['Total Sakit', totals.Sakit],
    ['Total Alpa', totals.Alpa],
    ['Rata-rata kehadiran', `${avgPct}%`],
  ];
  const tallyCols: Col[] = [
    { key: 'H', header: 'H', width: 5, align: 'center', pdfWidth: 20 },
    { key: 'T', header: 'T', width: 5, align: 'center', pdfWidth: 20 },
    { key: 'I', header: 'I', width: 5, align: 'center', pdfWidth: 20 },
    { key: 'S', header: 'S', width: 5, align: 'center', pdfWidth: 20 },
    { key: 'A', header: 'A', width: 5, align: 'center', pdfWidth: 20 },
  ];
  const tallyOf = (r: MatrixRow) => ({ H: r.tally.Hadir, T: r.tally.Terlambat, I: r.tally.Izin, S: r.tally.Sakit, A: r.tally.Alpa });

  if (p.type === 'monthly') {
    const dates = datesBetween(p.from, p.to);
    const [y, m] = dateParts(p.from);
    const dayCols: Col[] = dates.map((d) => ({ key: d, header: String(dateParts(d)[2]), width: 3.6, align: 'center', pdfWidth: 15 }));
    return {
      title: 'REKAP ABSENSI BULANAN',
      subtitle: `${MONTHS_ID[m - 1]} ${y} · ${clsLabel}`,
      fileBase: `rekap-bulanan-${p.from.slice(0, 7)}${clsFile}`,
      landscape: true,
      cols: [
        { key: 'no', header: 'No', width: 4, align: 'center', pdfWidth: 18 },
        { key: 'nis', header: 'NIS', width: 12, pdfWidth: 48 },
        { key: 'name', header: 'Nama Siswa', width: 26, pdfWidth: 112 },
        ...(p.className ? [] : [{ key: 'cls', header: 'Kelas', width: 11, pdfWidth: 44 } as Col]),
        ...dayCols,
        ...tallyCols,
        { key: 'pct', header: '%', width: 7, align: 'center', pdfWidth: 28 },
      ],
      rows: rows.map((r, i) => ({
        no: i + 1, nis: r.nis, name: r.name, cls: r.cls,
        ...Object.fromEntries(dates.map((d) => [d, r.byDate.has(d) ? CODE[r.byDate.get(d)!] : ''])),
        ...tallyOf(r), pct: r.pct,
      })),
      colorCols: new Set(dates),
      shadeCols: new Set(dates.filter((d) => dayOfWeekUtc(d) === 0 || dayOfWeekUtc(d) === 6)),
      summary,
      legend: 'H = Hadir, T = Terlambat, I = Izin, S = Sakit, A = Alpa. Kolom abu-abu = Sabtu/Minggu. % = (H + T) ÷ hari efektif.',
    };
  }

  return {
    title: 'REKAP ABSENSI PERIODE',
    subtitle: `${fmtDate(p.from)} – ${fmtDate(p.to)} · ${clsLabel}`,
    fileBase: `rekap-periode-${p.from}_${p.to}${clsFile}`,
    landscape: false,
    cols: [
      { key: 'no', header: 'No', width: 5, align: 'center', pdfWidth: 22 },
      { key: 'nis', header: 'NIS', width: 13, pdfWidth: 58 },
      { key: 'name', header: 'Nama Siswa', width: 30, pdfWidth: 140 },
      { key: 'cls', header: 'Kelas', width: 12, pdfWidth: 56 },
      ...tallyCols,
      { key: 'late', header: 'Telat (mnt)', width: 11, align: 'center', pdfWidth: 46 },
      { key: 'pct', header: 'Kehadiran %', width: 12, align: 'center', pdfWidth: 52 },
    ],
    rows: rows.map((r, i) => ({ no: i + 1, nis: r.nis, name: r.name, cls: r.cls, ...tallyOf(r), late: r.lateMinutes, pct: r.pct })),
    colorCols: new Set(),
    shadeCols: new Set(),
    summary,
    legend: 'H = Hadir, T = Terlambat, I = Izin, S = Sakit, A = Alpa. Telat (mnt) = total menit keterlambatan setelah batas terlambat. Kehadiran % = (H + T) ÷ hari efektif.',
  };
}

// ------------------------------------------------------------------ entry
export async function renderReport(p: ReportParams): Promise<{ body: Buffer; fileName: string; contentType: string }> {
  const settings = await loadSettings();
  const m = await buildModel(p);
  if (p.format === 'csv') return { body: renderCsvBuffer(m), fileName: `${m.fileBase}.csv`, contentType: 'text/csv; charset=utf-8' };
  if (p.format === 'pdf') return { body: await renderPdfBuffer(m, p, settings.schoolName, settings.department), fileName: `${m.fileBase}.pdf`, contentType: 'application/pdf' };
  return {
    body: await renderXlsxBuffer(m, p, settings.schoolName, settings.department),
    fileName: `${m.fileBase}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
