import { useEffect, useState } from 'react';
import { CalendarDays, CalendarRange, Download, FileSpreadsheet, FileText, FileType2, X } from 'lucide-react';
import { getLocalDateKey, reportExportUrl, type ReportFormat, type ReportType } from '../lib/dataService';

interface Props {
  classOptions: string[];
  initialDate: string;
  initialClass: string;
  onClose: () => void;
}

const SIG_KEY = 'absensi.report.signatures';
interface Signatures { principal: string; principalNip: string; homeroom: string; homeroomNip: string }
function loadSig(): Signatures {
  try {
    return { principal: '', principalNip: '', homeroom: '', homeroomNip: '', ...JSON.parse(localStorage.getItem(SIG_KEY) || '{}') };
  } catch {
    return { principal: '', principalNip: '', homeroom: '', homeroomNip: '' };
  }
}

const TYPES: Array<{ id: ReportType; label: string; hint: string; icon: typeof CalendarDays }> = [
  { id: 'daily', label: 'Harian', hint: 'Semua siswa pada satu tanggal, termasuk yang belum tercatat.', icon: CalendarDays },
  { id: 'monthly', label: 'Rekap Bulanan', hint: 'Matriks H/T/I/S/A per tanggal dalam satu bulan + total & persentase.', icon: FileSpreadsheet },
  { id: 'period', label: 'Rekap Periode', hint: 'Total per siswa untuk rentang tanggal bebas (mis. satu semester) + menit terlambat.', icon: CalendarRange },
];
const FORMATS: Array<{ id: ReportFormat; label: string; hint: string; icon: typeof FileText }> = [
  { id: 'xlsx', label: 'Excel', hint: '.xlsx berwarna, siap diolah', icon: FileSpreadsheet },
  { id: 'pdf', label: 'PDF', hint: 'Siap cetak + tanda tangan', icon: FileText },
  { id: 'csv', label: 'CSV', hint: 'Data mentah', icon: FileType2 },
];

const inputCls = 'w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]';

export function ExportReportDialog({ classOptions, initialDate, initialClass, onClose }: Props) {
  const today = getLocalDateKey();
  const [type, setType] = useState<ReportType>('daily');
  const [format, setFormat] = useState<ReportFormat>('xlsx');
  const [date, setDate] = useState(initialDate);
  const [month, setMonth] = useState(initialDate.slice(0, 7));
  const [from, setFrom] = useState(`${initialDate.slice(0, 7)}-01`);
  const [to, setTo] = useState(initialDate);
  const [cls, setCls] = useState(initialClass);
  const [sig, setSig] = useState<Signatures>(loadSig);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function setPreset(p: 'week' | 'month' | 'sem1' | 'sem2') {
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    if (p === 'week') {
      const d = new Date(`${today}T00:00:00`);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      setFrom(getLocalDateKey(d));
      setTo(today);
    } else if (p === 'month') {
      setFrom(`${today.slice(0, 7)}-01`);
      setTo(today);
    } else if (p === 'sem1') {
      const sy = m >= 7 ? y : y - 1;
      setFrom(`${sy}-07-01`);
      setTo(`${sy}-12-31`);
    } else {
      const sy = m >= 7 ? y + 1 : y;
      setFrom(`${sy}-01-01`);
      setTo(`${sy}-06-30`);
    }
  }

  const url = reportExportUrl({
    type,
    format,
    date: type === 'daily' ? date : undefined,
    month: type === 'monthly' ? month : undefined,
    from: type === 'period' ? from : undefined,
    to: type === 'period' ? to : undefined,
    className: cls !== 'Semua' ? cls : undefined,
    ...(format !== 'csv' ? sig : {}),
  });

  function download() {
    try {
      localStorage.setItem(SIG_KEY, JSON.stringify(sig));
    } catch {
      /* abaikan */
    }
    const a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="export-title" className="text-base font-semibold text-[#242426]">Export Laporan Absensi</h2>
            <p className="text-xs text-slate-500">Pilih jenis laporan, periode, kelas, dan format file.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-700 mb-2">Jenis laporan</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setType(t.id)}
                  aria-pressed={type === t.id}
                  className={`text-left p-3 rounded-xl border transition-colors ${type === t.id ? 'border-[#2362E4] bg-[#2362E4]/5 ring-1 ring-[#2362E4]' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#242426]">
                    <t.icon className="w-4 h-4 text-[#2362E4]" /> {t.label}
                  </span>
                  <span className="block mt-1 text-[11px] leading-snug text-slate-500">{t.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {type === 'daily' && (
              <div className="space-y-1.5">
                <label htmlFor="ex-date" className="block text-xs font-medium text-slate-700">Tanggal</label>
                <input id="ex-date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} font-mono`} />
              </div>
            )}
            {type === 'monthly' && (
              <div className="space-y-1.5">
                <label htmlFor="ex-month" className="block text-xs font-medium text-slate-700">Bulan</label>
                <input id="ex-month" type="month" max={today.slice(0, 7)} value={month} onChange={(e) => setMonth(e.target.value)} className={`${inputCls} font-mono`} />
              </div>
            )}
            {type === 'period' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="ex-from" className="block text-xs font-medium text-slate-700">Dari tanggal</label>
                  <input id="ex-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} font-mono`} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ex-to" className="block text-xs font-medium text-slate-700">Sampai tanggal</label>
                  <input id="ex-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} font-mono`} />
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                  {([['week', 'Minggu ini'], ['month', 'Bulan ini'], ['sem1', 'Semester Ganjil'], ['sem2', 'Semester Genap']] as const).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setPreset(k)} className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg">
                      {l}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <label htmlFor="ex-class" className="block text-xs font-medium text-slate-700">Kelas</label>
              <select id="ex-class" value={cls} onChange={(e) => setCls(e.target.value)} className={inputCls}>
                {classOptions.map((c) => (
                  <option key={c} value={c}>{c === 'Semua' ? 'Semua Kelas' : c}</option>
                ))}
              </select>
            </div>
          </div>

          <fieldset>
            <legend className="text-xs font-semibold text-slate-700 mb-2">Format file</legend>
            <div className="grid grid-cols-3 gap-2">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id)}
                  aria-pressed={format === f.id}
                  className={`p-3 rounded-xl border text-left transition-colors ${format === f.id ? 'border-[#2362E4] bg-[#2362E4]/5 ring-1 ring-[#2362E4]' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#242426]">
                    <f.icon className={`w-4 h-4 ${f.id === 'xlsx' ? 'text-emerald-700' : f.id === 'pdf' ? 'text-red-600' : 'text-slate-500'}`} /> {f.label}
                  </span>
                  <span className="block mt-0.5 text-[11px] text-slate-500">{f.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {format !== 'csv' && (
            <details className="rounded-xl border border-slate-200">
              <summary className="px-3 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                Tanda tangan (opsional, tersimpan di browser ini)
              </summary>
              <div className="px-3 pb-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {([
                  ['principal', 'Nama Kepala Sekolah'],
                  ['principalNip', 'NIP Kepala Sekolah'],
                  ['homeroom', cls !== 'Semua' ? `Nama Wali Kelas ${cls}` : 'Nama Petugas / Wali Kelas'],
                  ['homeroomNip', 'NIP Wali Kelas / Petugas'],
                ] as const).map(([k, l]) => (
                  <div key={k} className="space-y-1">
                    <label htmlFor={`ex-${k}`} className="block text-[11px] font-medium text-slate-600">{l}</label>
                    <input id={`ex-${k}`} value={sig[k]} maxLength={80} onChange={(e) => setSig((s) => ({ ...s, [k]: e.target.value }))} className={inputCls} />
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 bg-[#F9F9FA] flex items-center justify-end gap-2 rounded-b-2xl">
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors">
            Batal
          </button>
          <button type="button" onClick={download} className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2362E4] hover:bg-[#0D3AD5] rounded-xl transition-colors">
            <Download className="w-4 h-4" /> Unduh {FORMATS.find((f) => f.id === format)!.label}
          </button>
        </div>
      </div>
    </div>
  );
}
