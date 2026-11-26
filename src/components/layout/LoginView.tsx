import { Eye, EyeOff, Loader2, Lock, ScanFace, User as UserIcon } from 'lucide-react';
import { useState } from 'react';
import bannerUrl from '../../assets/images/rpl_lab_banner_1794751054812.jpg';
import emblemUrl from '../../assets/images/smkn13_emblem_1794751053221.jpg';
import { BOOTSTRAPPED_ADMIN_USERNAME, PASSWORD_MIN, validatePassword } from '../../lib/auth';
import { TelkomselByuLogo } from '../TelkomselByuLogo';

interface LoginViewProps {
  needsSetup: boolean;
  authError: string | null;
  onClearError: () => void;
  onSignIn: (username: string, password: string) => Promise<void>;
  onSetupAdmin: (displayName: string, password: string) => Promise<void>;
}

export function LoginView({
  needsSetup,
  authError,
  onClearError,
  onSignIn,
  onSetupAdmin,
}: LoginViewProps) {
  const [loginMode, setLoginMode] = useState<'signin' | 'setup_admin'>(
    needsSetup ? 'setup_admin' : 'signin'
  );
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [setupDisplayName, setSetupDisplayName] = useState('Administrator SMKN 13');
  const [setupPasswordConfirm, setSetupPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const displayError = localError || authError;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    onClearError();

    if (loginMode === 'setup_admin') {
      const pwErr = validatePassword(passwordInput);
      if (pwErr) {
        setLocalError(pwErr);
        return;
      }
      if (passwordInput !== setupPasswordConfirm) {
        setLocalError('Konfirmasi password tidak sama.');
        return;
      }
    } else if (!usernameInput.trim() || !passwordInput) {
      setLocalError('Masukkan username dan password.');
      return;
    }

    setSigningIn(true);
    try {
      if (loginMode === 'setup_admin') {
        await onSetupAdmin(setupDisplayName.trim().slice(0, 80) || 'Administrator', passwordInput);
      } else {
        await onSignIn(usernameInput, passwordInput);
      }
      setPasswordInput('');
      setSetupPasswordConfirm('');
    } catch {
      // Parent handles authError state
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-slate-50 via-blue-50/30 to-slate-100 flex items-center justify-center p-4 sm:p-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-4xl bg-white border border-slate-200/80 rounded-3xl shadow-xl shadow-slate-200/60 overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Left: Form */}
        <div className="md:col-span-6 p-6 sm:p-9 flex flex-col gap-7 min-w-0">
          {/* Brand */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-white border border-slate-200/80 p-1 flex items-center justify-center shadow-xs shrink-0">
                <img
                  src={emblemUrl}
                  alt="Lambang SMKN 13 Bandung"
                  className="w-full h-full object-contain rounded-lg"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-[#0F172A]">TilasHadir</span>
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#2362E4]/10 text-[#2362E4] rounded-md leading-none">
                    v2
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 leading-none mt-0.5">SMKN 13 Bandung</div>
              </div>
            </div>
            <TelkomselByuLogo size="md" />
          </div>

          {/* Headline */}
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#2362E4]/10 text-[#2362E4] text-[11px] font-semibold tracking-wide">
              <ScanFace className="w-3.5 h-3.5" />
              Presensi Wajah Sekolah
            </div>
            <h1 className="text-[26px] font-bold tracking-tight text-[#0F172A] leading-tight">
              {loginMode === 'signin' ? (
                <>Selamat datang<br /><span className="text-[#2362E4]">kembali</span></>
              ) : (
                'Aktivasi Admin Utama'
              )}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {loginMode === 'signin'
                ? 'Masuk dengan akun Admin atau Guru untuk mengelola presensi wajah siswa.'
                : 'Aktivasi akun Administrator utama menggunakan username "admin".'}
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4 flex-1">
            {displayError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 leading-relaxed"
              >
                <span className="mt-0.5 w-4 h-4 shrink-0 inline-flex items-center justify-center rounded-full bg-rose-100 text-rose-600 font-bold text-[10px]">!</span>
                <span>{displayError}</span>
              </div>
            )}

            {loginMode === 'setup_admin' ? (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="setup-admin-username" className="block text-xs font-semibold text-slate-600 tracking-wide uppercase">
                    Username Admin
                  </label>
                  <input
                    id="setup-admin-username"
                    type="text"
                    value={BOOTSTRAPPED_ADMIN_USERNAME}
                    disabled
                    className="w-full px-4 py-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-2xl text-slate-600"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="setup-display-name" className="block text-xs font-semibold text-slate-600 tracking-wide uppercase">
                    Nama Tampilan
                  </label>
                  <input
                    id="setup-display-name"
                    type="text"
                    required
                    value={setupDisplayName}
                    onChange={(e) => setSetupDisplayName(e.target.value)}
                    placeholder="Administrator SMKN 13"
                    className="w-full px-4 py-3 text-sm bg-white border border-slate-200 rounded-2xl text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2362E4] focus:border-transparent transition-shadow"
                  />
                </div>
              </>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="login-username" className="block text-xs font-semibold text-slate-600 tracking-wide uppercase">
                  Username
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="admin atau guru.rpl"
                    className="w-full pl-11 pr-4 py-3 text-sm bg-white border border-slate-200 rounded-2xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2362E4] focus:border-transparent transition-shadow"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-xs font-semibold text-slate-600 tracking-wide uppercase">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={loginMode === 'setup_admin' ? PASSWORD_MIN : 1}
                  autoComplete={loginMode === 'setup_admin' ? 'new-password' : 'current-password'}
                  enterKeyHint={loginMode === 'setup_admin' ? 'next' : 'done'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={
                    loginMode === 'setup_admin'
                      ? `Min. ${PASSWORD_MIN} karakter, huruf & angka`
                      : '••••••••'
                  }
                  className="w-full pl-11 pr-12 py-3 text-sm bg-white border border-slate-200 rounded-2xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2362E4] focus:border-transparent transition-shadow"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-xl transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginMode === 'setup_admin' && (
              <div className="space-y-1.5">
                <label htmlFor="login-password-confirm" className="block text-xs font-semibold text-slate-600 tracking-wide uppercase">
                  Ulangi Password
                </label>
                <input
                  id="login-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={setupPasswordConfirm}
                  onChange={(e) => setSetupPasswordConfirm(e.target.value)}
                  className="w-full px-4 py-3 text-sm bg-white border border-slate-200 rounded-2xl text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2362E4] focus:border-transparent transition-shadow"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-semibold text-white bg-[#2362E4] hover:bg-[#1a52c8] active:bg-[#0D3AD5] active:scale-[0.98] disabled:opacity-60 rounded-2xl shadow-md shadow-blue-200/60 transition-all duration-150 mt-2"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ScanFace className="w-4 h-4" />
              )}
              {loginMode === 'setup_admin' ? 'Aktifkan Akun Admin' : 'Masuk ke TilasHadir'}
            </button>

            {needsSetup && (
              <div className="pt-2 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setLocalError(null);
                    onClearError();
                    setPasswordInput('');
                    setSetupPasswordConfirm('');
                    setLoginMode((prev) => (prev === 'signin' ? 'setup_admin' : 'signin'));
                  }}
                  className="text-xs font-medium text-[#2362E4] hover:text-[#0D3AD5] hover:underline py-1 transition-colors"
                >
                  {loginMode === 'signin'
                    ? 'Baru pertama kali? Aktivasi Akun Admin Pertama'
                    : 'Sudah punya akun? Kembali ke halaman Masuk'}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Right: Banner */}
        <div className="md:col-span-6 relative min-h-[320px] bg-[#0a1628] overflow-hidden flex flex-col">
          {/* Decorative gradient orbs */}
          <div className="absolute top-0 right-0 w-72 h-72 bg-[#2362E4]/20 rounded-full blur-3xl -translate-y-1/3 translate-x-1/4 pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-56 h-56 bg-sky-500/15 rounded-full blur-3xl translate-y-1/3 -translate-x-1/4 pointer-events-none" />
          <img
            src={bannerUrl}
            alt="Laboratorium Rekayasa Perangkat Lunak SMKN 13 Bandung"
            className="absolute inset-0 w-full h-full object-cover opacity-30"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-[#0a1628]/70 via-[#0a1628]/40 to-[#2362E4]/25" />

          <div className="relative z-10 flex-1 flex flex-col justify-between gap-8 p-7 sm:p-8">
            {/* Feature pills */}
            <div className="flex flex-wrap gap-2">
              {['Kiosk Wajah', 'Laporan Excel & PDF', 'Realtime SSE', 'Panel Admin'].map((f) => (
                <span
                  key={f}
                  className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm text-[11px] font-medium text-white border border-white/20"
                >
                  {f}
                </span>
              ))}
            </div>

            <div className="space-y-6">
              {/* Capability highlights (truthful, concrete) */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                {[
                  { label: 'Pendaftaran Wajah', value: '3 Sudut' },
                  { label: 'Ekspor Laporan', value: 'Excel & PDF' },
                  { label: 'Layar Kiosk & TV', value: 'Realtime' },
                ].map((stat) => (
                  <div key={stat.label} className="bg-white/12 backdrop-blur-sm rounded-2xl p-3 border border-white/15">
                    <div className="text-sm sm:text-base font-bold text-white leading-snug">{stat.value}</div>
                    <div className="text-[11px] text-slate-200 font-medium mt-0.5">{stat.label}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <div className="text-[11px] text-blue-200 font-semibold tracking-widest uppercase">
                  SMKN 13 Bandung · Lab RPL
                </div>
                <div className="text-xl font-bold text-white leading-snug">
                  Catat kehadiran siswa lewat kamera lab, langsung tersinkron ke laporan.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
