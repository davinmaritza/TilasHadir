import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { updateSchoolSettings } from '../../lib/dataService';
import type { SchoolSettings } from '../../types/attendance';
import type { AdminFeedback } from './AdminStudentsTab';

interface AdminSettingsTabProps {
  settings: SchoolSettings;
  onFeedback: (feedback: AdminFeedback | null) => void;
}

/** Tab pengaturan identitas sekolah, jam operasional, layar TV, dan threshold face recognition. */
export function AdminSettingsTab({ settings, onFeedback }: AdminSettingsTabProps) {
  const [schoolName, setSchoolName] = useState(settings.schoolName);
  const [department, setDepartment] = useState(settings.department);
  const [entryTime, setEntryTime] = useState(settings.entryTime);
  const [lateCutoffTime, setLateCutoffTime] = useState(settings.lateCutoffTime);
  const [exitTime, setExitTime] = useState(settings.exitTime || '15:00');
  const [tvBoardStart, setTvBoardStart] = useState(settings.tvBoardStart ?? '08:00');
  const [tvBoardEnabled, setTvBoardEnabled] = useState(settings.tvBoardEnabled ?? false);
  const [tvBoardTheme, setTvBoardTheme] = useState<'light' | 'blue'>(settings.tvBoardTheme ?? 'light');
  const [faceThreshold, setFaceThreshold] = useState(settings.faceThreshold);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(settings.autoSaveEnabled);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSchoolName(settings.schoolName);
    setDepartment(settings.department);
    setEntryTime(settings.entryTime);
    setLateCutoffTime(settings.lateCutoffTime);
    setExitTime(settings.exitTime || '15:00');
    setTvBoardStart(settings.tvBoardStart ?? '08:00');
    setTvBoardTheme(settings.tvBoardTheme ?? 'light');
    setTvBoardEnabled(settings.tvBoardEnabled ?? false);
    setFaceThreshold(settings.faceThreshold);
    setAutoSaveEnabled(settings.autoSaveEnabled);
  }, [settings]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    onFeedback(null);
    try {
      await updateSchoolSettings(settings.id, {
        schoolName,
        department,
        entryTime,
        lateCutoffTime,
        exitTime,
        tvBoardStart,
        tvBoardTheme,
        tvBoardEnabled,
        faceThreshold,
        autoSaveEnabled,
      });
      onFeedback({ type: 'ok', text: 'Pengaturan sekolah & kamera absensi disimpan.' });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <form
      onSubmit={handleSaveSettings}
      className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl space-y-5"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[#242426]">
          Konfigurasi Sekolah &amp; Parameter Face Recognition
        </h2>
        <p className="text-xs text-slate-500">
          Atur jadwal keterlambatan dan ambang sensitivitas pencocokan wajah di kamera.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700">
            Nama Sekolah
          </label>
          <input
            type="text"
            required
            value={schoolName}
            onChange={(e) => setSchoolName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700">
            Kompetensi Keahlian / Jurusan
          </label>
          <input
            type="text"
            required
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700">
            Jam Masuk Resmi
          </label>
          <input
            type="time"
            required
            value={entryTime}
            onChange={(e) => setEntryTime(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700">
            Batas Jam Terlambat
          </label>
          <input
            type="time"
            required
            value={lateCutoffTime}
            onChange={(e) => setLateCutoffTime(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700">
            Jam Pulang Resmi
          </label>
          <input
            type="time"
            required
            value={exitTime}
            onChange={(e) => setExitTime(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <label
            className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-[#F9F9FA] cursor-pointer"
            htmlFor="tv-board-enabled"
          >
            <input
              id="tv-board-enabled"
              type="checkbox"
              checked={tvBoardEnabled}
              onChange={(e) => setTvBoardEnabled(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-[#2362E4] focus:ring-[#2362E4]"
            />
            <span>
              <span className="block text-xs font-semibold text-[#242426]">
                Layar TV: Aktifkan Papan Info Penuh (idle tahap 2)
              </span>
              <span className="block text-[11px] text-slate-500">
                Bila aktif, setelah 1 menit tanpa siswa (dan mulai jam di bawah) TV menampilkan jadwal, pengumuman, agenda, dan sponsor layar penuh. Bila mati, TV idle hanya sampai galeri.
              </span>
            </span>
          </label>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700" htmlFor="tv-board-start">
            Layar TV: Papan Info Penuh Mulai Jam
          </label>
          <input
            id="tv-board-start"
            type="time"
            value={tvBoardStart}
            onChange={(e) => setTvBoardStart(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
          <p className="text-[11px] text-slate-500">
            Dari jam ini sampai jam pulang, Layar TV mode Masuk langsung menampilkan papan info. Absen wajah tetap berjalan. Kosongkan untuk mematikan.
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700" htmlFor="tv-board-theme">
            Layar TV: Tema Papan Info
          </label>
          <select
            id="tv-board-theme"
            value={tvBoardTheme}
            onChange={(e) => setTvBoardTheme(e.target.value === 'blue' ? 'blue' : 'light')}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          >
            <option value="light">Putih (selaras tampilan web)</option>
            <option value="blue">Biru (glass)</option>
          </select>
        </div>
      </div>

      <div className="space-y-2 pt-2 border-t border-slate-200">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-slate-700">
            Ambang Jarak Euclidean Face Recognition (lebih kecil = lebih ketat)
          </label>
          <span className="text-xs font-mono tabular-nums font-semibold text-[#242426]">
            {faceThreshold.toFixed(2)}
          </span>
        </div>
        <input
          type="range"
          min="0.35"
          max="0.65"
          step="0.01"
          value={faceThreshold}
          onChange={(e) => setFaceThreshold(Number(e.target.value))}
          className="w-full accent-[#2362E4]"
        />
        <div className="flex justify-between text-[11px] text-slate-500">
          <span>0.35 (Sangat Ketat)</span>
          <span>0.50 (Disarankan)</span>
          <span>0.65 (Toleran)</span>
        </div>
      </div>

      <label className="flex items-center gap-3 pt-2 cursor-pointer">
        <input
          type="checkbox"
          checked={autoSaveEnabled}
          onChange={(e) => setAutoSaveEnabled(e.target.checked)}
          className="rounded border-slate-300 text-[#2362E4] focus:ring-[#2362E4]"
        />
        <span className="text-sm text-slate-700">
          Simpan absensi otomatis begitu kamera mengenali wajah siswa
        </span>
      </label>

      <div className="pt-2 flex justify-end">
        <button
          type="submit"
          disabled={savingSettings}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors"
        >
          {savingSettings ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Check className="w-4 h-4" />
          )}
          Simpan Pengaturan
        </button>
      </div>
    </form>
  );
}
