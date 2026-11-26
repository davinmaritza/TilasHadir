import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { fmtDate, type ReportParams } from './reportUtils';
import { csvCell, safeCell, schoolNow } from './util';

export const STATUS_COLORS: Record<string, string> = {
  H: 'DCFCE7',
  T: 'FEF3C7',
  I: 'DBEAFE',
  S: 'EDE9FE',
  A: 'FEE2E2',
  Hadir: 'DCFCE7',
  Terlambat: 'FEF3C7',
  Izin: 'DBEAFE',
  Sakit: 'EDE9FE',
  Alpa: 'FEE2E2',
  'Belum tercatat': 'F1F5F9',
};

const LOGO = path.resolve(import.meta.dir, 'assets', 'logo.jpg');

export interface Col {
  key: string;
  header: string;
  width: number;
  align?: 'left' | 'center' | 'right';
  pdfWidth?: number;
}

export interface ReportModel {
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

/** Render model laporan ke CSV UTF-8 + BOM dengan proteksi formula injection. */
export function renderCsvBuffer(m: ReportModel): Buffer {
  const lines = [m.title, m.subtitle, '', m.cols.map((c) => csvCell(c.header)).join(',')];
  for (const r of m.rows) lines.push(m.cols.map((c) => csvCell(r[c.key])).join(','));
  lines.push('', ...m.summary.map(([k, v]) => `${csvCell(k)},${csvCell(v)}`), '', csvCell(m.legend));
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}

/** Render model laporan ke workbook XLSX dengan kop sekolah, tanda tangan, dan ringkasan. */
export async function renderXlsxBuffer(
  m: ReportModel,
  p: ReportParams,
  schoolName: string,
  department: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TilasHadir';
  wb.created = new Date();
  const ws = wb.addWorksheet('Laporan', {
    pageSetup: {
      paperSize: 9,
      orientation: m.landscape ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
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
      if (m.colorCols.has(c.key) && STATUS_COLORS[code]) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + STATUS_COLORS[code] } };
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
  const sigCol = Math.max(2, n - 3);
  const sig = (col: number, lines: string[]) =>
    lines.forEach((t, i) => {
      const c = ws.getCell(y + i, col);
      c.value = t;
      c.font = { size: 10, bold: i === 4 };
    });
  sig(2, [
    'Mengetahui,',
    'Kepala Sekolah',
    '',
    '',
    p.principal || '(..................................)',
    p.principalNip ? `NIP. ${p.principalNip}` : '',
  ]);
  sig(sigCol, [
    `Bandung, ${fmtDate(schoolNow().dateKey)}`,
    p.className ? `Wali Kelas ${p.className}` : 'Petugas',
    '',
    '',
    p.homeroom || '(..................................)',
    p.homeroomNip ? `NIP. ${p.homeroomNip}` : '',
  ]);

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
  ss.getCell(5 + m.summary.length, 1).value =
    `Dibuat ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} oleh ${p.generatedBy}`;
  ss.getCell(5 + m.summary.length, 1).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Render model laporan ke dokumen PDF A4 siap cetak dengan kop, tabel multipage, dan footer. */
export function renderPdfBuffer(
  m: ReportModel,
  p: ReportParams,
  schoolName: string,
  department: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: m.landscape ? 'landscape' : 'portrait',
      margin: 30,
      bufferPages: true,
      info: { Title: `${m.title} - ${m.subtitle}`, Author: schoolName, Creator: 'TilasHadir' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const L = doc.page.margins.left;
    const W = doc.page.width - L - doc.page.margins.right;
    const bottom = () => doc.page.height - doc.page.margins.bottom - 18;

    const hasLogo = existsSync(LOGO);
    if (hasLogo) doc.image(LOGO, L, 26, { width: 46, height: 46 });
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f172a').text(schoolName.toUpperCase(), L, 30, { width: W, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor('#475569').text(department, L, 48, { width: W, align: 'center' });
    doc.moveTo(L, 78).lineTo(L + W, 78).lineWidth(1.5).strokeColor('#0f172a').stroke();
    doc.moveTo(L, 81).lineTo(L + W, 81).lineWidth(0.5).stroke();
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#1d4ed8').text(m.title, L, 90, { width: W, align: 'center' });
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(m.subtitle, L, 106, { width: W, align: 'center' });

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
        if (m.colorCols.has(c.key) && STATUS_COLORS[v]) doc.rect(x, y, widths[i], rowH).fill('#' + STATUS_COLORS[v]);
        else if (m.shadeCols.has(c.key)) doc.rect(x, y, widths[i], rowH).fill('#e2e8f0');
        doc.fillColor('#0f172a').text(c.key === 'pct' && v ? `${v}%` : v, x + 2, y + 3.5, {
          width: widths[i] - 4,
          align: c.align || 'left',
          lineBreak: false,
          ellipsis: true,
        });
        x += widths[i];
      });
      doc.moveTo(L, y + rowH).lineTo(L + W, y + rowH).lineWidth(0.3).strokeColor('#cbd5e1').stroke();
      y += rowH;
    });
    doc.rect(L, 126, W, y - 126).lineWidth(0.5).strokeColor('#94a3b8').stroke();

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
      doc.font('Helvetica-Bold').text(name || '(.......................................)', x, y + 66, {
        width: sigW,
        align: 'center',
        underline: Boolean(name),
      });
      if (nip) doc.font('Helvetica').text(`NIP. ${nip}`, x, y + 78, { width: sigW, align: 'center' });
    };
    sigBlock(L + 10, ['Mengetahui,', 'Kepala Sekolah'], p.principal, p.principalNip);
    sigBlock(
      L + W - sigW - 10,
      [`Bandung, ${fmtDate(schoolNow().dateKey)}`, p.className ? `Wali Kelas ${p.className}` : 'Petugas'],
      p.homeroom,
      p.homeroomNip
    );

    const range = doc.bufferedPageRange();
    const stamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      const mb = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const fy = doc.page.height - mb + 8;
      doc.font('Helvetica').fontSize(7).fillColor('#94a3b8');
      doc.text(`${m.title} · ${m.subtitle} · dicetak ${stamp} oleh ${p.generatedBy}`, L, fy, {
        width: W * 0.8,
        lineBreak: false,
      });
      doc.text(`Hal. ${i + 1}/${range.count}`, L, fy, { width: W, align: 'right', lineBreak: false });
      doc.page.margins.bottom = mb;
    }
    doc.end();
  });
}
