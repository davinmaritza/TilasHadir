/**
 * Laporan absensi: Harian, Rekap Bulanan (matriks), Rekap Periode — format XLSX, PDF, CSV.
 */
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { sql } from './db';
import { loadSettings } from './routes/content';
import { badRequest, schoolNow } from './util';

export type ReportType = 'daily' | 'monthly' | 'period';
export type ReportFormat = 'xlsx' | 'pdf' | 'csv';
type Status = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit' | 'Alpa';

export interface ReportParams {
  type: ReportType;
  format: ReportFormat;
  /** daily: tanggal; monthly: YYYY-MM; period: from..to */
  from: string;
  to: string;
  className: string | null;
  principal: string;
  principalNip: string;
  homeroom: string;
  homeroomNip: string;
  generatedBy: string;
}

const STATUSES: Status[] = ['Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa'];
const CODE: Record<Status, string> = { Hadir: 'H', Terlambat: 'T', Izin: 'I', Sakit: 'S', Alpa: 'A' };
const COLOR: Record<string, string> = {
  H: 'DCFCE7', T: 'FEF3C7', I: 'DBEAFE', S: 'EDE9FE', A: 'FEE2E2', Hadir: 'DCFCE7', Terlambat: 'FEF3C7',
  Izin: 'DBEAFE', Sakit: 'EDE9FE', Alpa: 'FEE2E2', 'Belum tercatat': 'F1F5F9',
};
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const LOGO = path.resolve(import.meta.dir, 'assets', 'logo.jpg');

const dParts = (key: string) => key.split('-').map(Number) as [number, number, number];
const dow = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay();
export const fmtDate = (key: string) => {
  const [y, m, d] = dParts(key);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const fmtDateLong = (key: string) => `${DAYS[dow(key)]}, ${fmtDate(key)}`;
function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 864e5) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}
const safeCell = (v: unknown) => {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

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
interface Col { key: string; header: string; width: number; align?: 'left' | 'center' | 'right'; pdfWidth?: number }
interface ReportModel {
  title: string;
  subtitle: string;
  fileBase: string;
  landscape: boolean;
  cols: Col[];
  rows: Array<Record<string, string | number>>;
  /** kolom yang diwarnai menurut kode status */
  colorCols: Set<string>;
  shadeCols: Set<string>;
  summary: Array<[string, string | number]>;
  legend: string;
}

function summaryOf(rows: Array<{ status: string }>) {
  const c: Record<string, number> = {};
  rows.forEach((r) => (c[r.status] = (c[r.status] ?? 0) + 1));
  return c;
}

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
    const [y, m] = dParts(p.from);
    const dayCols: Col[] = dates.map((d) => ({ key: d, header: String(dParts(d)[2]), width: 3.6, align: 'center', pdfWidth: 15 }));
    return {
      title: 'REKAP ABSENSI BULANAN',
      subtitle: `${MONTHS[m - 1]} ${y} · ${clsLabel}`,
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
      shadeCols: new Set(dates.filter((d) => dow(d) === 0 || dow(d) === 6)),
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

// ------------------------------------------------------------------ CSV
function toCsv(m: ReportModel): Buffer {
  const cell = (v: unknown) => {
    const s = safeCell(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [m.title, m.subtitle, '', m.cols.map((c) => cell(c.header)).join(',')];
  for (const r of m.rows) lines.push(m.cols.map((c) => cell(r[c.key])).join(','));
  lines.push('', ...m.summary.map(([k, v]) => `${cell(k)},${cell(v)}`), '', cell(m.legend));
  return Buffer.from('﻿' + lines.join('\r\n'), 'utf8');
}

// ------------------------------------------------------------------ XLSX
async function toXlsx(m: ReportModel, p: ReportParams, schoolName: string, department: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sistem Absensi Wajah';
  wb.created = new Date();
  const ws = wb.addWorksheet('Laporan', {
    pageSetup: { paperSize: 9, orientation: m.landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
    headerFooter: { oddFooter: `&L${m.title}&R Halaman &P dari &N` },
  });
  const n = m.cols.length;
  const border = { style: 'thin' as const, color: { argb: 'FFCBD5E1' } };
  const allBorders = { top: border, left: border, bottom: border, right: border };
  let logoWidthCols = 0;
  if (existsSync(LOGO)) {
    const id = wb.addImage({ buffer: readFileSync(LOGO) as unknown as ExcelJS.Buffer, extension: 'jpeg' });
    ws.addImage(id, { tl: { col: 0, row: 0 }, ext: { width: 58, height: 58 } });
    logoWidthCols = 1;
  }
  const head = (row: number, text: string, size: number, bold = true, color = 'FF0F172A') => {
    ws.mergeCells(row, 1 + logoWidthCols, row, n);
    const c = ws.getCell(row, 1 + logoWidthCols);
    c.value = text;
    c.font = { name: 'Calibri', size, bold, color: { argb: color } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  };
  head(1, schoolName.toUpperCase(), 14);
  head(2, department, 10, false, 'FF475569');
  head(3, m.title, 13, true, 'FF1D4ED8');
  head(4, m.subtitle, 10, false, 'FF334155');
  ws.getRow(1).height = 20;
  ws.getRow(4).height = 16;

  const hr = 6;
  const header = ws.getRow(hr);
  m.cols.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = allBorders;
    ws.getColumn(i + 1).width = c.width;
  });
  header.height = 22;

  m.rows.forEach((r, ri) => {
    const row = ws.getRow(hr + 1 + ri);
    m.cols.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      const v = r[c.key];
      cell.value = typeof v === 'number' ? v : safeCell(v);
      cell.alignment = { horizontal: c.align || 'left', vertical: 'middle' };
      cell.border = allBorders;
      cell.font = { size: 10 };
      const code = String(v ?? '');
      if (m.colorCols.has(c.key) && COLOR[code]) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + COLOR[code] } };
      } else if (m.shadeCols.has(c.key)) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      } else if (ri % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      if (c.key === 'pct' && typeof v === 'number') cell.numFmt = '0.0"%"';
    });
  });
  const last = hr + m.rows.length;
  ws.views = [{ state: 'frozen', xSplit: Math.min(3, n), ySplit: hr }];
  ws.autoFilter = { from: { row: hr, column: 1 }, to: { row: Math.max(hr, last), column: n } };

  let y = last + 2;
  ws.getCell(y, 2).value = m.legend;
  ws.getCell(y, 2).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
  y += 2;
  // tanda tangan
  const sigCol = Math.max(2, n - 3);
  const sig = (col: number, lines: string[]) => lines.forEach((t, i) => {
    const c = ws.getCell(y + i, col);
    c.value = t;
    c.font = { size: 10, bold: i === 4 };
  });
  sig(2, ['Mengetahui,', 'Kepala Sekolah', '', '', p.principal || '(..................................)', p.principalNip ? `NIP. ${p.principalNip}` : '']);
  sig(sigCol, [`Bandung, ${fmtDate(schoolNow().dateKey)}`, p.className ? `Wali Kelas ${p.className}` : 'Petugas', '', '', p.homeroom || '(..................................)', p.homeroomNip ? `NIP. ${p.homeroomNip}` : '']);

  // sheet ringkasan
  const ss = wb.addWorksheet('Ringkasan');
  ss.getColumn(1).width = 30;
  ss.getColumn(2).width = 18;
  ss.getCell('A1').value = m.title;
  ss.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF1D4ED8' } };
  ss.getCell('A2').value = m.subtitle;
  m.summary.forEach(([k, v], i) => {
    ss.getCell(4 + i, 1).value = k;
    ss.getCell(4 + i, 2).value = v;
    ss.getCell(4 + i, 1).border = allBorders;
    ss.getCell(4 + i, 2).border = allBorders;
    ss.getCell(4 + i, 2).alignment = { horizontal: 'right' };
  });
  ss.getCell(5 + m.summary.length, 1).value = `Dibuat ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} oleh ${p.generatedBy}`;
  ss.getCell(5 + m.summary.length, 1).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ------------------------------------------------------------------ PDF
function toPdf(m: ReportModel, p: ReportParams, schoolName: string, department: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: m.landscape ? 'landscape' : 'portrait', margin: 30, bufferPages: true, info: { Title: `${m.title} - ${m.subtitle}`, Author: schoolName } });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const L = doc.page.margins.left;
    const W = doc.page.width - L - doc.page.margins.right;
    const bottom = () => doc.page.height - doc.page.margins.bottom - 18;

    // kop
    const hasLogo = existsSync(LOGO);
    if (hasLogo) doc.image(LOGO, L, 26, { width: 46, height: 46 });
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f172a').text(schoolName.toUpperCase(), L, 30, { width: W, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor('#475569').text(department, L, 48, { width: W, align: 'center' });
    doc.moveTo(L, 78).lineTo(L + W, 78).lineWidth(1.5).strokeColor('#0f172a').stroke();
    doc.moveTo(L, 81).lineTo(L + W, 81).lineWidth(0.5).stroke();
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#1d4ed8').text(m.title, L, 90, { width: W, align: 'center' });
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(m.subtitle, L, 106, { width: W, align: 'center' });

    // lebar kolom: pakai pdfWidth, skala agar pas
    const raw = m.cols.map((c) => c.pdfWidth ?? 40);
    const scale = W / raw.reduce((a, b) => a + b, 0);
    const widths = raw.map((w) => w * scale);
    const fontSize = m.landscape && m.cols.length > 20 ? 6.6 : 8;
    const rowH = fontSize + 7;
    let y = 126;

    const drawHeader = () => {
      let x = L;
      doc.rect(L, y, W, rowH + 2).fill('#1d4ed8');
      doc.font('Helvetica-Bold').fontSize(fontSize).fillColor('#ffffff');
      m.cols.forEach((c, i) => {
        doc.text(c.header, x + 2, y + 4, { width: widths[i] - 4, align: 'center', lineBreak: false, ellipsis: true });
        x += widths[i];
      });
      y += rowH + 2;
    };
    drawHeader();
    doc.font('Helvetica').fontSize(fontSize);
    m.rows.forEach((r, ri) => {
      if (y + rowH > bottom()) {
        doc.addPage();
        y = doc.page.margins.top;
        drawHeader();
        doc.font('Helvetica').fontSize(fontSize);
      }
      let x = L;
      if (ri % 2 === 1) doc.rect(L, y, W, rowH).fill('#f8fafc');
      m.cols.forEach((c, i) => {
        const v = String(r[c.key] ?? '');
        if (m.colorCols.has(c.key) && COLOR[v]) doc.rect(x, y, widths[i], rowH).fill('#' + COLOR[v]);
        else if (m.shadeCols.has(c.key)) doc.rect(x, y, widths[i], rowH).fill('#e2e8f0');
        doc.fillColor('#0f172a').text(c.key === 'pct' && v ? `${v}%` : v, x + 2, y + 3.5, { width: widths[i] - 4, align: c.align || 'left', lineBreak: false, ellipsis: true });
        x += widths[i];
      });
      doc.moveTo(L, y + rowH).lineTo(L + W, y + rowH).lineWidth(0.3).strokeColor('#cbd5e1').stroke();
      y += rowH;
    });
    doc.rect(L, 126, W, y - 126).lineWidth(0.5).strokeColor('#94a3b8').stroke();

    // ringkasan + keterangan + tanda tangan (pindah halaman bila tidak muat)
    const needed = 14 + Math.ceil(m.summary.length / 3) * 13 + 30 + 95;
    if (y + needed > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      y = doc.page.margins.top;
    } else y += 12;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text('Ringkasan', L, y);
    y += 13;
    const colW = W / 3;
    m.summary.forEach(([k, v], i) => {
      const cx = L + (i % 3) * colW;
      const cy = y + Math.floor(i / 3) * 13;
      doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(`${k}:`, cx, cy, { width: colW * 0.65, lineBreak: false });
      doc.font('Helvetica-Bold').fillColor('#0f172a').text(String(v), cx + colW * 0.62, cy, { width: colW * 0.33, lineBreak: false });
    });
    y += Math.ceil(m.summary.length / 3) * 13 + 4;
    doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#64748b').text(m.legend, L, y, { width: W });
    y = doc.y + 16;

    const sigW = 200;
    const sigBlock = (x: number, lines: string[], name: string, nip: string) => {
      doc.font('Helvetica').fontSize(9).fillColor('#0f172a');
      lines.forEach((t, i) => doc.text(t, x, y + i * 12, { width: sigW, align: 'center' }));
      doc.font('Helvetica-Bold').text(name || '(.......................................)', x, y + 66, { width: sigW, align: 'center', underline: Boolean(name) });
      if (nip) doc.font('Helvetica').text(`NIP. ${nip}`, x, y + 78, { width: sigW, align: 'center' });
    };
    sigBlock(L + 10, ['Mengetahui,', 'Kepala Sekolah'], p.principal, p.principalNip);
    sigBlock(L + W - sigW - 10, [`Bandung, ${fmtDate(schoolNow().dateKey)}`, p.className ? `Wali Kelas ${p.className}` : 'Petugas'], p.homeroom, p.homeroomNip);

    // footer nomor halaman
    const range = doc.bufferedPageRange();
    const stamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      // Footer ditulis di area margin: matikan margin bawah sementara agar pdfkit tidak menambah halaman kosong.
      const mb = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const fy = doc.page.height - mb + 8;
      doc.font('Helvetica').fontSize(7).fillColor('#94a3b8');
      doc.text(`${m.title} · ${m.subtitle} · dicetak ${stamp} oleh ${p.generatedBy}`, L, fy, { width: W * 0.8, lineBreak: false });
      doc.text(`Hal. ${i + 1}/${range.count}`, L, fy, { width: W, align: 'right', lineBreak: false });
      doc.page.margins.bottom = mb;
    }
    doc.end();
  });
}

// ------------------------------------------------------------------ entry
export function parseReportQuery(q: Record<string, unknown>, generatedBy: string): ReportParams {
  const s = (k: string, max = 80) => (typeof q[k] === 'string' ? (q[k] as string).trim().slice(0, max) : '');
  const type = (['daily', 'monthly', 'period'] as const).find((t) => t === q.type) ?? 'daily';
  const format = (['xlsx', 'pdf', 'csv'] as const).find((f) => f === q.format) ?? 'xlsx';
  const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const today = schoolNow().dateKey;
  let from = today;
  let to = today;
  if (type === 'daily') {
    from = to = DATE.test(s('date')) ? s('date') : today;
  } else if (type === 'monthly') {
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(s('month')) ? s('month') : today.slice(0, 7);
    const [y, m] = month.split('-').map(Number);
    from = `${month}-01`;
    to = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
  } else {
    from = DATE.test(s('from')) ? s('from') : `${today.slice(0, 7)}-01`;
    to = DATE.test(s('to')) ? s('to') : today;
    if (from > to) [from, to] = [to, from];
    if (datesBetween(from, to).length > 400) throw badRequest('Rentang periode maksimal 400 hari.');
  }
  const cls = s('className', 30);
  return {
    type, format, from, to,
    className: cls && cls !== 'Semua' ? cls : null,
    principal: s('principal'), principalNip: s('principalNip', 30),
    homeroom: s('homeroom'), homeroomNip: s('homeroomNip', 30),
    generatedBy,
  };
}

export async function renderReport(p: ReportParams): Promise<{ body: Buffer; fileName: string; contentType: string }> {
  const settings = await loadSettings();
  const m = await buildModel(p);
  if (p.format === 'csv') return { body: toCsv(m), fileName: `${m.fileBase}.csv`, contentType: 'text/csv; charset=utf-8' };
  if (p.format === 'pdf') return { body: await toPdf(m, p, settings.schoolName, settings.department), fileName: `${m.fileBase}.pdf`, contentType: 'application/pdf' };
  return {
    body: await toXlsx(m, p, settings.schoolName, settings.department),
    fileName: `${m.fileBase}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
