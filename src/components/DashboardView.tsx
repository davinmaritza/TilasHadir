import { useMemo, useState } from 'react';
import { Camera, Download, Search, UserX, Users } from 'lucide-react';
import { getLocalDateKey } from '../lib/dataService';
import { ExportReportDialog } from './ExportReportDialog';
import type {
  AttendanceRecord,
  AttendanceStatus,
  SchoolSettings,
  Student,
} from '../types/attendance';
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

  const activeStudents = useMemo(
    () => students.filter((s) => s.active),
    [students]
  );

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

  /** Siswa aktif yang belum punya catatan absensi pada tanggal terpilih. */
  const notYetStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const recorded = new Set(dateRecords.map((r) => r.studentId));
    return activeStudents
      .filter((s) => !recorded.has(s.id))
      .filter((s) => selectedClass === 'Semua' || s.className === selectedClass)
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q) || s.className.toLowerCase().includes(q))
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
    const checkedOutCount = relevantRecords.filter((r) => Boolean(r.checkOutTimeStr)).length;
    const presentCount = hadirCount + terlambatCount;
    const totalCount = relevantStudents.length;
    const rate = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

    return {
      totalStudents: totalCount,
      hadirCount,
      terlambatCount,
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

    return Array.from(map.values()).sort((a, b) =>
      a.className.localeCompare(b.className)
    );
  }, [activeStudents, dateRecords]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="shrink-0">
            <TelkomselByuLogo size="lg" />
          </div>
          <div className="hidden sm:block h-10 w-px bg-slate-200 shrink-0" aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span>{settings.schoolName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Masuk {settings.entryTime} / Pulang {settings.exitTime}
              </span>
            </div>
            <h1 className="text-xl font-semibold text-slate-900">
              Dashboard Laporan Kehadiran Siswa
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <input
            type="date"
            value={selectedDate}
            max={getLocalDateKey()}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              onEnsureDate?.(e.target.value);
            }}
            aria-label="Pilih tanggal laporan"
            className="px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
          />

          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            aria-label="Filter kelas"
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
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
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Export Laporan (Excel / PDF)
          </button>
        </div>
      </div>

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Total Siswa Aktif</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.totalStudents}
          </div>
          <div className="text-xs text-slate-500">
            {selectedClass === 'Semua' ? 'Seluruh kelas terdaftar' : `Kelas ${selectedClass}`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Hadir Tepat Waktu</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {metrics.hadirCount}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Terlambat: {metrics.terlambatCount} siswa
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Sudah Absen Pulang</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-sky-700">
            {metrics.checkedOutCount}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Jadwal pulang pukul {settings.exitTime}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Persentase Kehadiran</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-blue-700">
            {metrics.rate}%
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.presentCount} dari {metrics.totalStudents} siswa hadir
          </div>
        </div>
      </div>

      {/* Class Breakdown Strip */}
      {classBreakdown.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Rekapitulasi Kehadiran per Kelas
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Tanggal {selectedDate}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {classBreakdown.map((item) => {
              const present = item.hadir + item.terlambat;
              const pct = item.total > 0 ? Math.round((present / item.total) * 100) : 0;
              return (
                <div key={item.className} className="space-y-2 py-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{item.className}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {present}/{item.total} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-700 transition-all duration-300"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    Hadir {item.hadir} · Terlambat {item.terlambat}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filterable Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setSelectedStatus(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedStatus === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
                {st === 'Belum Absen' && (
                  <span className="ml-1 font-mono text-[10px] text-slate-400">{notYetStudents.length}</span>
                )}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari NIS atau nama siswa..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : selectedStatus === 'Belum Absen' ? (
          notYetStudents.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Users className="w-10 h-10 text-emerald-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">Semua siswa sudah tercatat pada {selectedDate}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4">NIS</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {notYetStudents.map((s, i) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{i + 1}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">{s.nis}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{s.className}</td>
                      <td className="py-2.5 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-full">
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
          <div className="p-12 text-center space-y-3">
            <Users className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800">
                Belum ada laporan kehadiran yang sesuai filter
              </p>
              <p className="text-xs text-slate-500">
                Aktifkan kamera absensi untuk merekam wajah siswa pada tanggal {selectedDate} secara otomatis.
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateKiosk}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              <Camera className="w-4 h-4" />
              Buka Kamera Absensi
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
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
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRecords.map((rec) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                      {rec.nis}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {rec.studentName}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {rec.className}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                      {rec.timeStr}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-sky-700 font-medium">
                      {rec.checkOutTimeStr || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {formatMethodLabel(rec.method)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700 text-right">
                      {rec.confidence}%
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusIndicator status={rec.status} />
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-500 max-w-xs truncate">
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
