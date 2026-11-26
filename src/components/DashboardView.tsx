import { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Download,
  LogOut,
  Search,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { getLocalDateKey } from '../lib/dataService';
import type {
  AttendanceRecord,
  AttendanceStatus,
  SchoolSettings,
  Student,
} from '../types/attendance';
import { ExportReportDialog } from './ExportReportDialog';
import { StatusIndicator } from './StatusIndicator';
import { TelkomselByuLogo } from './TelkomselByuLogo';

interface DashboardViewProps {
  students: Student[];
  attendance: AttendanceRecord[];
  settings: SchoolSettings;
  loading: boolean;
  onEnsureDate?: (dateKey: string) => void;
  onNavigateKiosk: () => void;
}

type StatusFilter = 'Semua' | AttendanceStatus | 'Belum Absen';
const STATUS_FILTERS: StatusFilter[] = [
  'Semua',
  'Hadir',
  'Terlambat',
  'Izin',
  'Sakit',
  'Alpa',
  'Belum Absen',
];

function formatMethodLabel(method: AttendanceRecord['method']): string {
  switch (method) {
    case 'face_webcam':
      return 'Kamera Wajah';
    case 'face_photo':
      return 'Unggah Foto';
    case 'manual_admin':
      return 'Input Admin';
  }
}

export function DashboardView({
  students,
  attendance,
  settings,
  loading,
  onEnsureDate,
  onNavigateKiosk,
}: DashboardViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(getLocalDateKey());
  const [selectedClass, setSelectedClass] = useState<string>('Semua');
  const [selectedStatus, setSelectedStatus] = useState<StatusFilter>('Semua');
  const [exportOpen, setExportOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const activeStudents = useMemo(() => students.filter((s) => s.active), [students]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => set.add(s.className));
    attendance.forEach((a) => set.add(a.className));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [students, attendance]);

  const dateRecords = useMemo(
    () => attendance.filter((r) => r.dateKey === selectedDate),
    [attendance, selectedDate]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateRecords.filter((rec) => {
      if (selectedClass !== 'Semua' && rec.className !== selectedClass) return false;
      if (selectedStatus === 'Belum Absen') return false;
      if (selectedStatus !== 'Semua' && rec.status !== selectedStatus) return false;
      if (
        q &&
        !rec.studentName.toLowerCase().includes(q) &&
        !rec.nis.toLowerCase().includes(q) &&
        !rec.className.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [dateRecords, selectedClass, selectedStatus, searchQuery]);

  const notYetStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const recorded = new Set(dateRecords.map((r) => r.studentId));
    return activeStudents
      .filter((s) => !recorded.has(s.id))
      .filter((s) => selectedClass === 'Semua' || s.className === selectedClass)
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
      )
      .sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
  }, [activeStudents, dateRecords, selectedClass, searchQuery]);

  const metrics = useMemo(() => {
    const relevantStudents =
      selectedClass === 'Semua'
        ? activeStudents
        : activeStudents.filter((s) => s.className === selectedClass);

    const relevantRecords =
      selectedClass === 'Semua'
        ? dateRecords
        : dateRecords.filter((r) => r.className === selectedClass);

    const hadirCount = relevantRecords.filter((r) => r.status === 'Hadir').length;
    const terlambatCount = relevantRecords.filter((r) => r.status === 'Terlambat').length;
    const izinSakitCount = relevantRecords.filter(
      (r) => r.status === 'Izin' || r.status === 'Sakit'
    ).length;
    const alpaCount = relevantRecords.filter((r) => r.status === 'Alpa').length;
    const checkedOutCount = relevantRecords.filter((r) => Boolean(r.checkOutTimeStr)).length;
    const presentCount = hadirCount + terlambatCount;
    const totalCount = relevantStudents.length;
    const rate = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

    return {
      totalStudents: totalCount,
      hadirCount,
      terlambatCount,
      izinSakitCount,
      alpaCount,
      checkedOutCount,
      presentCount,
      rate,
    };
  }, [activeStudents, dateRecords, selectedClass]);

  const classBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { className: string; total: number; hadir: number; terlambat: number }
    >();

    activeStudents.forEach((s) => {
      const current = map.get(s.className) || {
        className: s.className,
        total: 0,
        hadir: 0,
        terlambat: 0,
      };
      current.total += 1;
      map.set(s.className, current);
    });

    dateRecords.forEach((r) => {
      const current = map.get(r.className) || {
        className: r.className,
        total: 0,
        hadir: 0,
        terlambat: 0,
      };
      if (r.status === 'Hadir') current.hadir += 1;
      if (r.status === 'Terlambat') current.terlambat += 1;
      map.set(r.className, current);
    });

    return Array.from(map.values()).sort((a, b) => a.className.localeCompare(b.className));
  }, [activeStudents, dateRecords]);

  const pctDenominator = Math.max(1, metrics.totalStudents);
  const hadirPct = Math.min(100, (metrics.hadirCount / pctDenominator) * 100);
  const terlambatPct = Math.min(100 - hadirPct, (metrics.terlambatCount / pctDenominator) * 100);
  const izinPct = Math.min(
    100 - hadirPct - terlambatPct,
    (metrics.izinSakitCount / pctDenominator) * 100
  );

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-sm shadow-slate-100">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="shrink-0">
            <TelkomselByuLogo size="lg" />
          </div>
          <div className="hidden sm:block h-10 w-px bg-slate-100 shrink-0" aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span>{settings.schoolName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Masuk {settings.entryTime} / Pulang {settings.exitTime}
              </span>
            </div>
            <h1 className="text-xl font-bold text-[#0F172A]">Dashboard Kehadiran Siswa</h1>
            <p className="text-xs text-slate-500">
              Pantau kehadiran harian siswa per kelas dan unduh rekap Excel atau PDF.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            type="date"
            value={selectedDate}
            max={getLocalDateKey()}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              onEnsureDate?.(e.target.value);
            }}
            aria-label="Pilih tanggal laporan"
            className="min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2362E4] shadow-xs"
          />

          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            aria-label="Filter kelas"
            className="min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2362E4] shadow-xs"
          >
            {classOptions.map((cls) => (
              <option key={cls} value={cls}>
                {cls === 'Semua' ? 'Semua Kelas' : cls}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2362E4] hover:bg-[#1a52c8] active:bg-[#0D3AD5] rounded-xl transition-colors whitespace-nowrap shrink-0 shadow-md shadow-blue-200/50"
          >
            <Download className="w-4 h-4" />
            Unduh Laporan
          </button>
        </div>
      </div>

      {/* Hero Attendance Rate + KPI Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Attendance rate hero card */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#2362E4] to-[#1a52c8] rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-lg shadow-blue-200/50 overflow-hidden relative">
          {/* Decorative circle */}
          <div className="absolute -top-8 -right-8 w-40 h-40 rounded-full bg-white/[0.07] pointer-events-none" />
          <div className="absolute -bottom-6 -right-6 w-32 h-32 rounded-full bg-white/[0.06] pointer-events-none" />

          <div className="flex items-start justify-between gap-4 relative">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-50">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-200" />
                Tingkat Kehadiran
              </div>
              <div className="text-5xl font-bold font-mono tabular-nums text-white">
                {metrics.rate}%
              </div>
              <p className="text-xs text-blue-100 font-mono tabular-nums">
                {metrics.presentCount} dari {metrics.totalStudents} siswa hadir
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateKiosk}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2362E4] bg-white hover:bg-blue-50 rounded-xl transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Camera className="w-3.5 h-3.5" />
              Buka Kiosk
            </button>
          </div>

          <div className="space-y-2 relative">
            <div className="h-2 w-full bg-white/20 rounded-full overflow-hidden flex">
              {hadirPct > 0 && (
                <div
                  className="h-full bg-emerald-400 transition-all duration-500"
                  style={{ width: `${hadirPct}%` }}
                  title={`Hadir: ${metrics.hadirCount}`}
                />
              )}
              {terlambatPct > 0 && (
                <div
                  className="h-full bg-amber-300 transition-all duration-500"
                  style={{ width: `${terlambatPct}%` }}
                  title={`Terlambat: ${metrics.terlambatCount}`}
                />
              )}
              {izinPct > 0 && (
                <div
                  className="h-full bg-sky-300 transition-all duration-500"
                  style={{ width: `${izinPct}%` }}
                  title={`Izin/Sakit: ${metrics.izinSakitCount}`}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-blue-50 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Hadir {metrics.hadirCount}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-300" />
                Terlambat {metrics.terlambatCount}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-300" />
                Izin/Sakit {metrics.izinSakitCount}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-300" />
                Alpa {metrics.alpaCount}
              </span>
            </div>
          </div>
        </div>

        {/* 2×2 KPI Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 flex items-start justify-between gap-3 shadow-sm shadow-slate-100">
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-600">Total Siswa Aktif</div>
              <div className="text-3xl font-bold font-mono tabular-nums text-[#0F172A]">
                {metrics.totalStudents}
              </div>
              <div className="text-xs text-slate-500">
                {selectedClass === 'Semua' ? 'Seluruh kelas' : `Kelas ${selectedClass}`}
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#2362E4] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 flex items-start justify-between gap-3 shadow-sm shadow-slate-100">
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-600">Hadir Tepat Waktu</div>
              <div className="text-3xl font-bold font-mono tabular-nums text-emerald-700">
                {metrics.hadirCount}
              </div>
              <div className="text-xs text-slate-500 font-mono">
                +{metrics.terlambatCount} terlambat
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 flex items-start justify-between gap-3 shadow-sm shadow-slate-100">
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-600">Sudah Absen Pulang</div>
              <div className="text-3xl font-bold font-mono tabular-nums text-sky-700">
                {metrics.checkedOutCount}
              </div>
              <div className="text-xs text-slate-500 font-mono">
                Pulang {settings.exitTime}
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <LogOut className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 flex items-start justify-between gap-3 shadow-sm shadow-slate-100">
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-600">Belum Tercatat</div>
              <div className="text-3xl font-bold font-mono tabular-nums text-amber-700">
                {notYetStudents.length}
              </div>
              <div className="text-xs text-slate-500 font-mono">
                {selectedDate}
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Class Breakdown Strip */}
      {classBreakdown.length > 0 && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm shadow-slate-100">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Rekapitulasi per Kelas
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {selectedDate}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {classBreakdown.map((item) => {
              const present = item.hadir + item.terlambat;
              const pct = item.total > 0 ? Math.round((present / item.total) * 100) : 0;
              return (
                <div
                  key={item.className}
                  className="p-4 rounded-2xl bg-[#F8FAFF] border border-slate-200/60 space-y-3 hover:border-[#2362E4]/30 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#0F172A]">{item.className}</span>
                    <span className="font-mono tabular-nums text-[#2362E4] font-semibold">
                      {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2362E4] rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {present}/{item.total} · Hadir {item.hadir} · Terlambat {item.terlambat}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filterable Attendance Table */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm shadow-slate-100">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-50 border border-slate-200/60 rounded-xl">
            {STATUS_FILTERS.map((st) => {
              const active = selectedStatus === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSelectedStatus(st)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#2362E4] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#0F172A] hover:bg-white'
                  }`}
                >
                  {st}
                  {st === 'Belum Absen' && (
                    <span
                      className={`ml-1.5 font-mono text-[10px] ${
                        active ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {notYetStudents.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari NIS atau nama siswa..."
              aria-label="Cari NIS atau nama siswa"
              className="w-full min-h-[40px] pl-10 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-11 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : selectedStatus === 'Belum Absen' ? (
          notYetStudents.length === 0 ? (
            <div className="p-14 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center mx-auto">
                <UserCheck className="w-7 h-7 text-emerald-500" />
              </div>
              <p className="text-sm font-semibold text-[#0F172A]">
                Semua siswa sudah tercatat pada {selectedDate}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4">NIS</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 text-sm">
                  {notYetStudents.map((s, i) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">{i + 1}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600">
                        {s.nis}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#0F172A]">{s.name}</td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{s.className}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-full">
                          <UserX className="w-3 h-3" /> Belum tercatat
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredRecords.length === 0 ? (
          <div className="p-14 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto">
              <Users className="w-7 h-7 text-slate-400" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#0F172A]">
                Belum ada laporan yang sesuai filter
              </p>
              <p className="text-xs text-slate-500">
                Aktifkan kamera absensi untuk merekam wajah siswa pada tanggal {selectedDate}.
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateKiosk}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2362E4] hover:bg-[#1a52c8] rounded-xl transition-colors"
            >
              <Camera className="w-4 h-4" />
              Buka Kamera Absensi
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">NIS</th>
                  <th className="py-3 px-4">Nama Siswa</th>
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Jam Masuk</th>
                  <th className="py-3 px-4">Jam Pulang</th>
                  <th className="py-3 px-4">Metode</th>
                  <th className="py-3 px-4 text-right">Akurasi</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 text-sm">
                {filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600">
                      {rec.nis}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#0F172A]">{rec.studentName}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{rec.className}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700">
                      {rec.timeStr}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-sky-700 font-medium">
                      {rec.checkOutTimeStr || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {formatMethodLabel(rec.method)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 text-right">
                      {rec.confidence}%
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={rec.status} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">
                      {rec.notes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {exportOpen && (
        <ExportReportDialog
          classOptions={classOptions}
          initialDate={selectedDate}
          initialClass={selectedClass}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  );
}
