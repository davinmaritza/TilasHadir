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
    'w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
    >
      <div className="fixed inset-0 bg-slate-900/50" onClick={onClose} />
      <div className="relative w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="change-password-title" className="text-base font-semibold text-[#242426] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#2362E4]" /> Ganti Password
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4">
            <p role="status" className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              Password berhasil diganti. Sesi login di perangkat lain otomatis dikeluarkan.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#2362E4] hover:bg-[#0D3AD5] rounded-xl transition-colors"
            >
              Selesai
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {error && (
              <div role="alert" className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
                {error}
              </div>
            )}
            <div className="space-y-1">
              <label htmlFor="cp-current" className="block text-xs font-medium text-slate-700">
                Password lama
              </label>
              <input
                id="cp-current"
                type="password"
                autoComplete="current-password"
                required
                placeholder="Password lama"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cp-next" className="block text-xs font-medium text-slate-700">
                Password baru (min. {PASSWORD_MIN} karakter, huruf &amp; angka)
              </label>
              <input
                id="cp-next"
                type="password"
                autoComplete="new-password"
                required
                placeholder={`Minimal ${PASSWORD_MIN} karakter`}
                value={next}
                onChange={(e) => setNext(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cp-confirm" className="block text-xs font-medium text-slate-700">
                Konfirmasi password baru
              </label>
              <input
                id="cp-confirm"
                type="password"
                autoComplete="new-password"
                required
                placeholder="Ulangi password baru"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-60 rounded-xl transition-colors"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Simpan Password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
