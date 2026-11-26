import { Loader2, LogOut, UserCheck, Users } from 'lucide-react';
import type { AttendanceRecord } from '../../types/attendance';
import { StatusIndicator } from '../StatusIndicator';

interface KioskTodayListProps {
  todayKey: string;
  todayRecords: AttendanceRecord[];
  checkedOutCount: number;
  checkingOutId: string | null;
  onQuickCheckOut: (record: AttendanceRecord) => void;
  onNavigateDashboard: () => void;
}

export function KioskTodayList({
  todayKey,
  todayRecords,
  checkedOutCount,
  checkingOutId,
  onQuickCheckOut,
  onNavigateDashboard,
}: KioskTodayListProps) {
  return (
    <section
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
      aria-label="Log Catatan Absensi Hari Ini"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[#2362E4]" />
          <h2 className="text-sm font-semibold text-[#242426]">
            Log Catatan Kehadiran Hari Ini
          </h2>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Masuk {todayRecords.filter((r) => Boolean(r.timeStr)).length} · Pulang{' '}
            {checkedOutCount}
          </span>
          <button
            type="button"
            onClick={onNavigateDashboard}
            className="text-xs font-semibold text-[#2362E4] hover:underline whitespace-nowrap"
          >
            Buka Laporan Lengkap
          </button>
        </div>
      </div>

      {todayRecords.length === 0 ? (
        <div className="p-8 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-700">Belum ada absensi hari ini</p>
          <p className="text-xs text-slate-500">
            Arahkan wajah siswa ke kamera untuk mencatat absen masuk atau pulang tanggal {todayKey}.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F9F9FA] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Siswa</th>
                <th className="px-4 py-3">NIS</th>
                <th className="px-4 py-3">Kelas</th>
                <th className="px-4 py-3">Jam Masuk</th>
                <th className="px-4 py-3">Jam Pulang</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {todayRecords.slice(0, 20).map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-5 py-3 font-medium text-[#242426] whitespace-nowrap">
                    {rec.studentName}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                    {rec.nis}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                    {rec.className}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                    {rec.timeStr}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-xs whitespace-nowrap">
                    <span
                      className={
                        rec.checkOutTimeStr ? 'text-sky-700 font-medium' : 'text-slate-400'
                      }
                    >
                      {rec.checkOutTimeStr || 'Belum pulang'}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusIndicator status={rec.status} />
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    {!rec.checkOutTimeStr && rec.timeStr ? (
                      <button
                        type="button"
                        onClick={() => onQuickCheckOut(rec)}
                        disabled={checkingOutId === rec.id}
                        className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {checkingOutId === rec.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <LogOut className="w-3 h-3" />
                        )}
                        Absen Pulang
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Selesai</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-5 py-2.5 border-t border-slate-200 bg-[#F9F9FA] flex items-center justify-between text-xs text-slate-500">
        <span className="font-mono tabular-nums">Tanggal: {todayKey}</span>
        <span>
          Menampilkan {Math.min(todayRecords.length, 20)} dari {todayRecords.length} catatan hari
          ini
        </span>
      </div>
    </section>
  );
}
