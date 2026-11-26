import { useMemo, useState } from 'react';
import { Check, Edit3, Loader2, LogOut, Trash2 } from 'lucide-react';
import {
  deleteAttendanceRecord,
  getAttendanceWindowStart,
  getLocalDateKey,
  getLocalTimeStr,
  markAbsentStudents,
  recordManualCheckOut,
  saveManualAttendance,
  updateAttendanceStatus,
} from '../../lib/dataService';
import type { AttendanceRecord, AttendanceStatus, Student } from '../../types/attendance';
import { StatusIndicator } from '../StatusIndicator';
import type { AdminFeedback } from './AdminStudentsTab';

interface AdminAttendanceTabProps {
  students: Student[];
  attendance: AttendanceRecord[];
  onFeedback: (feedback: AdminFeedback | null) => void;
}

/** Tab pencatatan absensi manual, tandai alpa massal, dan penyuntingan log kehadiran. */
export function AdminAttendanceTab({
  students,
  attendance,
  onFeedback,
}: AdminAttendanceTabProps) {
  const [manualStudentId, setManualStudentId] = useState('');
  const [manualDate, setManualDate] = useState(getLocalDateKey());
  const [manualStatus, setManualStatus] = useState<AttendanceStatus>('Hadir');
  const [manualCheckOutTime, setManualCheckOutTime] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [savingManual, setSavingManual] = useState(false);
  const [markingAbsent, setMarkingAbsent] = useState(false);

  const [editingAttId, setEditingAttId] = useState<string | null>(null);
  const [editingAttStatus, setEditingAttStatus] = useState<AttendanceStatus>('Hadir');
  const [editingAttCheckOut, setEditingAttCheckOut] = useState('');
  const [editingAttNotes, setEditingAttNotes] = useState('');

  const studentSearchOptions = useMemo(
    () => students.filter((s) => s.active),
    [students]
  );

  async function handleSaveManualAttendance(e: React.FormEvent) {
    e.preventDefault();
    const target = students.find((s) => s.id === manualStudentId);
    if (!target) {
      onFeedback({ type: 'err', text: 'Pilih siswa terlebih dahulu.' });
      return;
    }

    setSavingManual(true);
    onFeedback(null);
    try {
      await saveManualAttendance({
        student: target,
        dateKey: manualDate,
        timeStr: getLocalTimeStr(),
        checkOutTimeStr: manualCheckOutTime,
        status: manualStatus,
        notes: manualNotes,
      });
      onFeedback({
        type: 'ok',
        text: `Absensi manual ${target.name} (${manualStatus}) berhasil disimpan.`,
      });
      setManualNotes('');
      setManualCheckOutTime('');
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan absensi manual.',
      });
    } finally {
      setSavingManual(false);
    }
  }

  async function handleQuickCheckOutRow(rec: AttendanceRecord) {
    onFeedback(null);
    try {
      const nowStr = getLocalTimeStr();
      await recordManualCheckOut(rec.id, nowStr);
      onFeedback({
        type: 'ok',
        text: `Absen pulang ${rec.studentName} dicatat pukul ${nowStr}.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat absen pulang.',
      });
    }
  }

  async function handleUpdateAttendanceRow(id: string) {
    onFeedback(null);
    try {
      await updateAttendanceStatus(
        id,
        editingAttStatus,
        editingAttNotes,
        editingAttCheckOut
      );
      setEditingAttId(null);
      onFeedback({ type: 'ok', text: 'Status kehadiran diperbarui.' });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui absensi.',
      });
    }
  }

  async function handleDeleteAttendanceRow(id: string) {
    onFeedback(null);
    try {
      await deleteAttendanceRecord(id);
      onFeedback({ type: 'ok', text: 'Catatan absensi dihapus.' });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus catatan absensi.',
      });
    }
  }

  async function handleMarkAbsent() {
    const date = manualDate || getLocalDateKey();
    if (!window.confirm(`Tandai "Alpa" untuk semua siswa aktif yang belum punya catatan absensi pada ${date}?`)) return;
    onFeedback(null);
    setMarkingAbsent(true);
    try {
      const count = await markAbsentStudents(date);
      onFeedback({ type: 'ok', text: `${count} siswa ditandai Alpa untuk tanggal ${date}.` });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menandai Alpa.' });
    } finally {
      setMarkingAbsent(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSaveManualAttendance}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
      >
        <h2 className="text-base font-semibold text-[#242426]">
          Catat atau Ubah Absensi Manual (Masuk / Pulang / Izin / Sakit)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Siswa
            </label>
            <select
              required
              value={manualStudentId}
              onChange={(e) => setManualStudentId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            >
              <option value="">Pilih siswa...</option>
              {studentSearchOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.className} — {s.name} ({s.nis})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Tanggal
            </label>
            <input
              type="date"
              required
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Status Kehadiran
            </label>
            <select
              value={manualStatus}
              onChange={(e) => setManualStatus(e.target.value as AttendanceStatus)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            >
              <option value="Hadir">Hadir</option>
              <option value="Terlambat">Terlambat</option>
              <option value="Izin">Izin</option>
              <option value="Sakit">Sakit</option>
              <option value="Alpa">Alpa</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Jam Pulang (Opsional)
            </label>
            <input
              type="text"
              value={manualCheckOutTime}
              onChange={(e) => setManualCheckOutTime(e.target.value)}
              placeholder="Contoh: 15:00:00"
              maxLength={8}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Keterangan
            </label>
            <input
              type="text"
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Surat dokter / izin wali..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingManual}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors"
          >
            {savingManual ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            Simpan Absensi Manual
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-sm font-semibold text-[#242426] tabular-nums">
            Riwayat Absensi sejak {getAttendanceWindowStart()} ({attendance.length})
          </h2>
          <button
            type="button"
            onClick={handleMarkAbsent}
            disabled={markingAbsent}
            title="Isi status Alpa untuk siswa aktif yang belum absen pada tanggal di form input manual"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            {markingAbsent && <Loader2 className="w-3 h-3 animate-spin" />}
            Tandai Alpa ({manualDate})
          </button>
        </div>

        {attendance.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada riwayat absensi tersimpan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F9F9FA] text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Jam Masuk</th>
                  <th className="py-3 px-4">Jam Pulang</th>
                  <th className="py-3 px-4">Nama Siswa</th>
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Keterangan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {attendance.map((rec) => {
                  const isEditing = editingAttId === rec.id;
                  return (
                    <tr key={rec.id} className="hover:bg-[#F9F9FA]">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                        {rec.dateKey}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                        {rec.timeStr}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-[#2362E4] font-medium">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editingAttCheckOut}
                            onChange={(e) => setEditingAttCheckOut(e.target.value)}
                            placeholder="HH:MM:SS"
                            maxLength={8}
                            className="w-24 px-2 py-1 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
                          />
                        ) : (
                          rec.checkOutTimeStr || '—'
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-[#242426]">
                        {rec.studentName}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                        {rec.className}
                      </td>
                      <td className="py-2.5 px-4">
                        {isEditing ? (
                          <select
                            value={editingAttStatus}
                            onChange={(e) =>
                              setEditingAttStatus(e.target.value as AttendanceStatus)
                            }
                            className="px-2 py-1 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
                          >
                            <option value="Hadir">Hadir</option>
                            <option value="Terlambat">Terlambat</option>
                            <option value="Izin">Izin</option>
                            <option value="Sakit">Sakit</option>
                            <option value="Alpa">Alpa</option>
                          </select>
                        ) : (
                          <StatusIndicator status={rec.status} />
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editingAttNotes}
                            onChange={(e) => setEditingAttNotes(e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
                          />
                        ) : (
                          rec.notes || '—'
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleUpdateAttendanceRow(rec.id)}
                                className="px-2.5 py-1 text-xs font-medium text-white bg-[#2362E4] rounded-lg hover:bg-[#0D3AD5]"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAttId(null)}
                                className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <>
                              {!rec.checkOutTimeStr && rec.timeStr && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickCheckOutRow(rec)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#2362E4] bg-[#2362E4]/10 hover:bg-[#2362E4]/15 border border-[#A1D1F8] rounded-lg transition-colors whitespace-nowrap"
                                >
                                  <LogOut className="w-3 h-3" />
                                  Catat Pulang
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAttId(rec.id);
                                  setEditingAttStatus(rec.status);
                                  setEditingAttCheckOut(rec.checkOutTimeStr || '');
                                  setEditingAttNotes(rec.notes || '');
                                }}
                                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg"
                                aria-label="Edit status absensi"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAttendanceRow(rec.id)}
                                className="p-2 text-slate-500 hover:text-red-600 rounded-lg"
                                aria-label="Hapus catatan absensi"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
