import { useState } from 'react';
import { KeyRound, Loader2, X } from 'lucide-react';
import { changePassword, PASSWORD_MIN, validatePassword } from '../lib/auth';

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const pwErr = validatePassword(next);
    if (pwErr) return setError(pwErr);
    if (next !== confirm) return setError('Konfirmasi password baru tidak sama.');
    setSaving(true);
    try {
      await changePassword(current, next);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti password.');
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    'w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-slate-900/50" onClick={onClose} />
      <div className="relative w-full max-w-sm bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-700" /> Ganti Password
          </h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-500 hover:text-slate-900" aria-label="Tutup">
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4">
            <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
              Password berhasil diganti. Sesi login di perangkat lain otomatis dikeluarkan.
            </p>
            <button type="button" onClick={onClose} className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg">
              Selesai
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {error && <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>}
            <input type="password" autoComplete="current-password" required placeholder="Password lama" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputCls} />
            <input type="password" autoComplete="new-password" required placeholder={`Password baru (min. ${PASSWORD_MIN}, huruf & angka)`} value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} />
            <input type="password" autoComplete="new-password" required placeholder="Ulangi password baru" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} />
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Simpan Password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
