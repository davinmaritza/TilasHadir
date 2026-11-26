import { badRequest, schoolNow } from './util';

export type ReportType = 'daily' | 'monthly' | 'period';
export type ReportFormat = 'xlsx' | 'pdf' | 'csv';
export type AttendanceReportStatus = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit' | 'Alpa';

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

export const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
export const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function dateParts(key: string): [number, number, number] {
  return key.split('-').map(Number) as [number, number, number];
}

export function dayOfWeekUtc(key: string): number {
  return new Date(`${key}T00:00:00Z`).getUTCDay();
}

export function fmtDate(key: string): string {
  const [y, m, d] = dateParts(key);
  return `${d} ${MONTHS_ID[m - 1]} ${y}`;
}

export function fmtDateLong(key: string): string {
  return `${DAYS_ID[dayOfWeekUtc(key)]}, ${fmtDate(key)}`;
}

/** Hasilkan seluruh tanggal YYYY-MM-DD secara inklusif antara `from` dan `to`. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 864e5) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/** Hitung frekuensi kemunculan tiap status pada baris laporan. */
export function summaryOf(rows: Array<{ status: string }>): Record<string, number> {
  const c: Record<string, number> = {};
  rows.forEach((r) => {
    c[r.status] = (c[r.status] ?? 0) + 1;
  });
  return c;
}

/** Parse parameter query `/api/reports/export` beserta validasi rentang tanggal. */
export function parseReportQuery(
  q: Record<string, unknown>,
  generatedBy: string,
  todayOverride?: string
): ReportParams {
  const s = (k: string, max = 80) =>
    typeof q[k] === 'string' ? (q[k] as string).trim().slice(0, max) : '';
  const type = (['daily', 'monthly', 'period'] as const).find((t) => t === q.type) ?? 'daily';
  const format = (['xlsx', 'pdf', 'csv'] as const).find((f) => f === q.format) ?? 'xlsx';
  const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const today = todayOverride ?? schoolNow().dateKey;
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
    if (datesBetween(from, to).length > 400) {
      throw badRequest('Rentang periode maksimal 400 hari.');
    }
  }

  const cls = s('className', 30);
  return {
    type,
    format,
    from,
    to,
    className: cls && cls !== 'Semua' ? cls : null,
    principal: s('principal'),
    principalNip: s('principalNip', 30),
    homeroom: s('homeroom'),
    homeroomNip: s('homeroomNip', 30),
    generatedBy,
  };
}
