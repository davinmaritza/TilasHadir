import { describe, expect, test } from 'bun:test';
import ExcelJS from 'exceljs';
import {
  renderCsvBuffer,
  renderPdfBuffer,
  renderXlsxBuffer,
  type ReportModel,
} from '../../server/reportRenderers';
import {
  datesBetween,
  fmtDate,
  fmtDateLong,
  parseReportQuery,
  summaryOf,
  type ReportParams,
} from '../../server/reportUtils';
import { HttpError } from '../../server/util';

describe('server/reportUtils', () => {
  test('formats Indonesian dates and enumerates inclusive date ranges', () => {
    expect(fmtDate('2026-11-26')).toBe('26 November 2026');
    expect(fmtDateLong('2026-11-26')).toBe('Kamis, 26 November 2026');
    expect(datesBetween('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  test('parseReportQuery resolves daily, monthly (leap & non-leap), and period bounds', () => {
    const daily = parseReportQuery(
      { type: 'daily', format: 'pdf', className: 'Semua' },
      'Operator',
      '2026-11-26'
    );
    expect(daily.type).toBe('daily');
    expect(daily.format).toBe('pdf');
    expect(daily.from).toBe('2026-11-26');
    expect(daily.to).toBe('2026-11-26');
    expect(daily.className).toBeNull();

    const leapFeb = parseReportQuery(
      { type: 'monthly', month: '2024-02', className: 'XI RPL 1' },
      'Operator',
      '2026-11-26'
    );
    expect(leapFeb.from).toBe('2024-02-01');
    expect(leapFeb.to).toBe('2024-02-29');
    expect(leapFeb.className).toBe('XI RPL 1');

    const nonLeapFeb = parseReportQuery(
      { type: 'monthly', month: '2026-02' },
      'Operator',
      '2026-11-26'
    );
    expect(nonLeapFeb.to).toBe('2026-02-28');

    const swapped = parseReportQuery(
      { type: 'period', from: '2026-11-20', to: '2026-11-10', format: 'csv' },
      'Operator',
      '2026-11-26'
    );
    expect(swapped.from).toBe('2026-11-10');
    expect(swapped.to).toBe('2026-11-20');
    expect(swapped.format).toBe('csv');
  });

  test('parseReportQuery rejects ranges over 400 days and summaryOf tallies statuses', () => {
    expect(() =>
      parseReportQuery(
        { type: 'period', from: '2025-01-01', to: '2026-11-26' },
        'Operator',
        '2026-11-26'
      )
    ).toThrow(HttpError);

    expect(
      summaryOf([
        { status: 'Hadir' },
        { status: 'Hadir' },
        { status: 'Terlambat' },
        { status: 'Alpa' },
      ])
    ).toEqual({ Hadir: 2, Terlambat: 1, Alpa: 1 });
  });
});

describe('server/reportRenderers (CSV, XLSX, PDF generation)', () => {
  const sampleDailyModel: ReportModel = {
    title: 'LAPORAN ABSENSI HARIAN',
    subtitle: 'Kamis, 26 November 2026 · Kelas XI RPL 1',
    fileBase: 'absensi-harian-2026-11-26-XI_RPL_1',
    landscape: false,
    cols: [
      { key: 'no', header: 'No', width: 5, align: 'center', pdfWidth: 22 },
      { key: 'nis', header: 'NIS', width: 13, pdfWidth: 58 },
      { key: 'name', header: 'Nama Siswa', width: 30, pdfWidth: 130 },
      { key: 'cls', header: 'Kelas', width: 12, pdfWidth: 55 },
      { key: 'status', header: 'Status', width: 15, align: 'center', pdfWidth: 64 },
      { key: 'notes', header: 'Keterangan', width: 28, pdfWidth: 80 },
    ],
    rows: [
      { no: 1, nis: '24251001', name: 'Siti, "RPL"', cls: 'XI RPL 1', status: 'Hadir', notes: '=SUM(1,1)' },
      { no: 2, nis: '24251002', name: 'Aditya Pratama', cls: 'XI RPL 1', status: 'Terlambat', notes: 'Hujan' },
    ],
    colorCols: new Set(['status']),
    shadeCols: new Set(),
    summary: [
      ['Jumlah siswa', 2],
      ['Persentase kehadiran', '100%'],
    ],
    legend: 'Jam masuk resmi 07:00.',
  };

  const params: ReportParams = {
    type: 'daily',
    format: 'xlsx',
    from: '2026-11-26',
    to: '2026-11-26',
    className: 'XI RPL 1',
    principal: 'Kepala Sekolah Test',
    principalNip: '19800101',
    homeroom: 'Wali Kelas Test',
    homeroomNip: '19900202',
    generatedBy: 'QA Runner',
  };

  test('renderCsvBuffer emits UTF-8 BOM, escapes quotes, and neutralizes formula injection', () => {
    const buf = renderCsvBuffer(sampleDailyModel);
    const text = buf.toString('utf8');
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text).toContain('"Siti, ""RPL"""');
    expect(text).toContain("'=SUM(1,1)");
    expect(text).toContain('Persentase kehadiran,100%');
  });

  test('renderXlsxBuffer generates valid workbook readable by ExcelJS with TilasHadir creator', async () => {
    const buf = await renderXlsxBuffer(
      sampleDailyModel,
      params,
      'SMKN 13 Bandung',
      'Rekayasa Perangkat Lunak'
    );
    expect(buf.subarray(0, 2).toString('utf8')).toBe('PK');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.creator).toBe('TilasHadir');
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Laporan', 'Ringkasan']);

    const laporan = wb.getWorksheet('Laporan')!;
    expect(String(laporan.getCell('B1').value)).toBe('SMKN 13 BANDUNG');
    expect(laporan.getCell('C7').value).toBe('Siti, "RPL"');
    expect(laporan.getCell('F7').value).toBe("'=SUM(1,1)");
  });

  test('renderPdfBuffer generates multi-page portrait and 31-day landscape PDFs with school logo', async () => {
    const portraitRows = Array.from({ length: 42 }, (_, i) => ({
      no: i + 1,
      nis: `242510${String(i + 1).padStart(2, '0')}`,
      name: `Siswa Uji ${i + 1}`,
      cls: 'XI RPL 1',
      status: i % 5 === 0 ? 'Terlambat' : 'Hadir',
      notes: '',
    }));
    const dailyPdf = await renderPdfBuffer(
      { ...sampleDailyModel, rows: portraitRows },
      { ...params, format: 'pdf' },
      'SMKN 13 Bandung',
      'Rekayasa Perangkat Lunak'
    );
    expect(dailyPdf.subarray(0, 7).toString('utf8')).toBe('%PDF-1.');
    expect(dailyPdf.subarray(-20).toString('utf8')).toContain('%%EOF');
    expect(dailyPdf.byteLength).toBeGreaterThan(2000);

    const dayKeys = datesBetween('2026-10-01', '2026-10-31');
    const monthlyModel: ReportModel = {
      title: 'REKAP ABSENSI BULANAN',
      subtitle: 'Oktober 2026 · Kelas XI RPL 1',
      fileBase: 'rekap-bulanan-2026-10-XI_RPL_1',
      landscape: true,
      cols: [
        { key: 'no', header: 'No', width: 4, align: 'center', pdfWidth: 18 },
        { key: 'nis', header: 'NIS', width: 12, pdfWidth: 48 },
        { key: 'name', header: 'Nama Siswa', width: 26, pdfWidth: 112 },
        ...dayKeys.map((d, idx) => ({
          key: d,
          header: String(idx + 1),
          width: 3.6,
          align: 'center' as const,
          pdfWidth: 15,
        })),
        { key: 'pct', header: '%', width: 7, align: 'center', pdfWidth: 28 },
      ],
      rows: [
        {
          no: 1,
          nis: '24251001',
          name: 'Aditya Pratama',
          ...Object.fromEntries(dayKeys.map((d) => [d, 'H'])),
          pct: 100,
        },
      ],
      colorCols: new Set(dayKeys),
      shadeCols: new Set([dayKeys[2], dayKeys[3]]),
      summary: [['Rata-rata kehadiran', '100%']],
      legend: 'H = Hadir.',
    };
    const monthlyPdf = await renderPdfBuffer(
      monthlyModel,
      { ...params, type: 'monthly', format: 'pdf' },
      'SMKN 13 Bandung',
      'Rekayasa Perangkat Lunak'
    );
    expect(monthlyPdf.subarray(0, 7).toString('utf8')).toBe('%PDF-1.');
    expect(monthlyPdf.subarray(-20).toString('utf8')).toContain('%%EOF');
  });
});
