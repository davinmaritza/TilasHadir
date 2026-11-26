/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BarChart3,
  Camera,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  Tv,
  User as UserIcon,
  X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { AdminSubTab } from './components/AdminView';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { NewsTicker } from './components/NewsTicker';
import { TelkomselByuLogo } from './components/TelkomselByuLogo';
import { onRealtimeStatus, onUnauthorized, disconnectRealtime } from './lib/api';
import {
  BOOTSTRAPPED_ADMIN_USERNAME,
  PASSWORD_MIN,
  authEmailToUsername,
  fetchAuthStatus,
  fetchCurrentUser,
  login,
  logout,
  setupFirstAdmin,
  validatePassword,
} from './lib/auth';
import {
  ensureAttendanceFrom,
  getLocalDateKey,
  isUserBootstrappedAdmin,
  subscribeAttendance,
  subscribeDisplay,
  subscribeGallery,
  subscribeNews,
  subscribeSettings,
  subscribeStudents,
} from './lib/dataService';
import emblemUrl from './assets/images/smkn13_emblem_1794751053221.jpg';
import bannerUrl from './assets/images/rpl_lab_banner_1794751054812.jpg';
import type {
  AttendanceRecord,
  AttendanceScanMode,
  DisplayItem,
  GalleryPhoto,
  NavTab,
  NewsItem,
  SchoolSettings,
  SessionUser,
  Student,
  UserProfile,
} from './types/attendance';

// Code-splitting: halaman berat (face-api, panel admin) hanya diunduh saat dibuka
const CameraAttendanceView = lazy(() =>
  import('./components/CameraAttendanceView').then((m) => ({ default: m.CameraAttendanceView }))
);
const TvKioskView = lazy(() => import('./components/TvKioskView').then((m) => ({ default: m.TvKioskView })));
const DashboardView = lazy(() => import('./components/DashboardView').then((m) => ({ default: m.DashboardView })));
const AdminView = lazy(() => import('./components/AdminView').then((m) => ({ default: m.AdminView })));

function ViewLoader() {
  return (
    <div className="flex items-center justify-center py-24 text-sm text-slate-500 gap-2">
      <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
      Memuat halaman...
    </div>
  );
}

const DEFAULT_SETTINGS: SchoolSettings = {
  id: 'default',
  schoolName: 'SMKN 13 Bandung',
  department: 'Rekayasa Perangkat Lunak (RPL)',
  entryTime: '07:00',
  lateCutoffTime: '07:15',
  exitTime: '15:00',
  tvBoardStart: '08:00',
  tvBoardTheme: 'light',
  tvBoardEnabled: false,
  faceThreshold: 0.5,
  autoSaveEnabled: true,
  ownerId: '',
};

function mapAuthErrorMessage(err: unknown): string {
  return err instanceof Error && err.message
    ? err.message
    : 'Gagal masuk ke sistem. Periksa kembali username dan password.';
}

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [realtimeOnline, setRealtimeOnline] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Username & Password Form State
  const [loginMode, setLoginMode] = useState<'signin' | 'setup_admin'>('signin');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [setupDisplayName, setSetupDisplayName] = useState('Administrator SMKN 13');
  const [setupPasswordConfirm, setSetupPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [settings, setSettings] = useState<SchoolSettings>(DEFAULT_SETTINGS);
  const [newsItems, setNewsItems] = useState<NewsItem[]>([]);
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>([]);
  const [displayItems, setDisplayItems] = useState<DisplayItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    typeof window !== 'undefined' && window.location.hash === '#tv' ? 'tv' : 'kiosk'
  );
  const [adminInitialSubTab, setAdminInitialSubTab] = useState<AdminSubTab>('students');
  const [scanMode, setScanMode] = useState<AttendanceScanMode>('check_in');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  function resetSessionState() {
    setUser(null);
    setProfile(null);
    setStudents([]);
    setAttendance([]);
    setSettings(DEFAULT_SETTINGS);
    setNewsItems([]);
    setGalleryPhotos([]);
    setDisplayItems([]);
    setDataLoading(false);
    disconnectRealtime();
  }

  useEffect(() => {
    let mounted = true;
    onUnauthorized(() => {
      if (!mounted) return;
      resetSessionState();
      setAuthError('Sesi Anda berakhir. Silakan masuk kembali.');
    });
    const unsubStatus = onRealtimeStatus(setRealtimeOnline);

    (async () => {
      try {
        const current = await fetchCurrentUser();
        if (!mounted) return;
        if (current) {
          setUser(current);
        } else {
          const status = await fetchAuthStatus().catch(() => ({ needsSetup: false }));
          if (mounted) {
            setNeedsSetup(status.needsSetup);
            if (status.needsSetup) setLoginMode('setup_admin');
          }
        }
      } catch (err) {
        if (mounted) setAuthError(err instanceof Error ? err.message : 'Server tidak dapat dihubungi.');
      } finally {
        if (mounted) setAuthLoading(false);
      }
    })();

    return () => {
      mounted = false;
      onUnauthorized(null);
      unsubStatus();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    setProfile({ uid: user.uid, displayName: user.displayName, role: user.role });
    setDataLoading(true);
    setDataError(null);

    const unsubStudents = subscribeStudents(
      user,
      (list) => {
        setStudents(list);
        setDataLoading(false);
      },
      (err) => {
        setDataError(err.message);
        setDataLoading(false);
      }
    );


    const unsubAttendance = subscribeAttendance(
      user,
      (list) => {
        setAttendance(list);
      },
      (err) => {
        setDataError(err.message);
      }
    );

    const unsubSettings = subscribeSettings(
      user,
      (cfg) => {
        if (cfg) setSettings(cfg);
      },
      (err) => {
        setDataError(err.message);
      }
    );

    const unsubNews = subscribeNews(
      user,
      (items) => {
        setNewsItems(items);
      },
      (err) => {
        setDataError(err.message);
      }
    );

    const unsubGallery = subscribeGallery(
      user,
      (items) => {
        setGalleryPhotos(items);
      },
      (err) => {
        setDataError(err.message);
      }
    );

    const unsubDisplay = subscribeDisplay(setDisplayItems, (err) => setDataError(err.message));

    return () => {
      unsubDisplay();
      unsubStudents();
      unsubAttendance();
      unsubSettings();
      unsubNews();
      unsubGallery();
    };
  }, [user]);

  const isBootAdmin = isUserBootstrappedAdmin(user);
  const isAdminUser = isBootAdmin || profile?.role === 'admin';

  useEffect(() => {
    if (!isAdminUser && activeTab === 'admin') {
      setActiveTab('kiosk');
    }
  }, [isAdminUser, activeTab]);

  // Mode Layar TV bisa dibuka langsung lewat URL .../#tv (praktis untuk TV yang auto-start)
  useEffect(() => {
    const want = activeTab === 'tv' ? '#tv' : '';
    if (window.location.hash !== want) {
      history.replaceState(null, '', want || window.location.pathname + window.location.search);
    }
  }, [activeTab]);

  async function handleUsernameLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);

    if (loginMode === 'setup_admin') {
      const pwErr = validatePassword(passwordInput);
      if (pwErr) {
        setAuthError(pwErr);
        return;
      }
      if (passwordInput !== setupPasswordConfirm) {
        setAuthError('Konfirmasi password tidak sama.');
        return;
      }
    } else if (!usernameInput.trim() || !passwordInput) {
      setAuthError('Masukkan username dan password.');
      return;
    }

    setSigningIn(true);
    try {
      const nextUser =
        loginMode === 'setup_admin'
          ? await setupFirstAdmin(setupDisplayName.trim().slice(0, 80) || 'Administrator', passwordInput)
          : await login(usernameInput, passwordInput);
      setPasswordInput('');
      setSetupPasswordConfirm('');
      setNeedsSetup(false);
      setLoginMode('signin');
      setActiveTab('kiosk');
      setUser(nextUser);
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err));
    } finally {
      setSigningIn(false);
    }
  }

  async function handleLogout() {
    await logout();
    resetSessionState();
    setActiveTab('kiosk');
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
          <span>Menyiapkan Sistem Absensi SMKN 13 Bandung...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-6 p-8 lg:p-10 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <img
                    src={emblemUrl}
                    alt="Lambang SMKN 13 Bandung"
                    className="w-11 h-11 rounded-lg object-contain border border-slate-200 bg-white p-1"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      SMKN 13 Bandung
                    </div>
                  </div>
                </div>
                <TelkomselByuLogo size="md" />
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
                  Sistem Absensi Siswa Berbasis Pengenalan Wajah
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {loginMode === 'signin'
                    ? 'Masuk menggunakan username dan password akun Admin atau Guru untuk mengakses kamera absensi dan laporan kehadiran.'
                    : 'Aktivasi awal akun Administrator utama sekolah menggunakan username "admin".'}
                </p>
              </div>
            </div>

            <form onSubmit={handleUsernameLogin} className="space-y-4">
              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed">
                  {authError}
                </div>
              )}

              {loginMode === 'setup_admin' ? (
                <>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Username Admin Utama
                    </label>
                    <input
                      type="text"
                      value={BOOTSTRAPPED_ADMIN_USERNAME}
                      disabled
                      className="w-full px-3 py-2.5 text-sm font-mono bg-slate-100 border border-slate-300 rounded-lg text-slate-700"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Nama Tampilan
                    </label>
                    <input
                      type="text"
                      required
                      value={setupDisplayName}
                      onChange={(e) => setSetupDisplayName(e.target.value)}
                      placeholder="Administrator SMKN 13"
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-username"
                      type="text"
                      required
                      autoComplete="username"
                      value={usernameInput}
                      onChange={(e) => setUsernameInput(e.target.value)}
                      placeholder="Contoh: admin atau guru.rpl"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={loginMode === 'setup_admin' ? PASSWORD_MIN : 1}
                    autoComplete={
                      loginMode === 'setup_admin' ? 'new-password' : 'current-password'
                    }
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder={loginMode === 'setup_admin' ? `Minimal ${PASSWORD_MIN} karakter, huruf & angka` : 'Password'}
                    className="w-full pl-9 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {loginMode === 'setup_admin' && (
                <div className="space-y-1.5">
                  <label htmlFor="login-password-confirm" className="block text-xs font-medium text-slate-700">
                    Ulangi Password
                  </label>
                  <input
                    id="login-password-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={setupPasswordConfirm}
                    onChange={(e) => setSetupPasswordConfirm(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                {signingIn && <Loader2 className="w-4 h-4 animate-spin" />}
                {loginMode === 'setup_admin' ? 'Aktifkan Akun Admin' : 'Masuk'}
              </button>

              {needsSetup && (
              <div className="pt-1 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setPasswordInput('');
                    setSetupPasswordConfirm('');
                    setLoginMode((prev) =>
                      prev === 'signin' ? 'setup_admin' : 'signin'
                    );
                  }}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  {loginMode === 'signin'
                    ? 'Baru pertama kali? Aktivasi Akun Admin Pertama'
                    : 'Sudah punya akun? Kembali ke halaman Masuk'}
                </button>
              </div>
              )}
            </form>
          </div>

          <div className="md:col-span-6 relative min-h-[260px] bg-slate-900">
            <img
              src={bannerUrl}
              alt="Laboratorium Rekayasa Perangkat Lunak SMKN 13 Bandung"
              className="w-full h-full object-cover opacity-85"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/30 to-transparent flex items-end p-6">
              <div className="space-y-1 text-white">
                <div className="text-xs text-slate-300">
                  Pemindaian Otomatis · Laporan Harian · Panel Admin
                </div>
                <div className="text-sm font-medium">
                  Laboratorium Rekayasa Perangkat Lunak
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    key: string;
    tab: NavTab;
    mode?: AttendanceScanMode;
    label: string;
    icon: typeof Camera;
  }> = [
    { key: 'kiosk_in', tab: 'kiosk', mode: 'check_in', label: 'Absen Masuk', icon: LogIn },
    { key: 'kiosk_out', tab: 'kiosk', mode: 'check_out', label: 'Absen Pulang', icon: LogOut },
    { key: 'tv', tab: 'tv', label: 'Mode Layar TV', icon: Tv },
    { key: 'dashboard', tab: 'dashboard', label: 'Dashboard Laporan', icon: BarChart3 },
    ...(isAdminUser
      ? [{ key: 'admin', tab: 'admin' as NavTab, label: 'Halaman Admin', icon: ShieldCheck }]
      : []),
  ];

  const activeLabel =
    activeTab === 'kiosk'
      ? scanMode === 'check_out'
        ? 'Absen Pulang'
        : 'Absen Masuk'
      : navItems.find((item) => item.tab === activeTab)?.label || 'Absen Masuk';

  const todayKey = getLocalDateKey();
  const activeStudentCount = students.filter((s) => s.active).length;
  const todayPresentCount = attendance.filter(
    (r) =>
      r.dateKey === todayKey &&
      (r.status === 'Hadir' || r.status === 'Terlambat')
  ).length;
  const displayUsername = authEmailToUsername(user.email);

  function handleSelectNav(tab: NavTab, mode?: AttendanceScanMode) {
    if (tab === 'admin' && !isAdminUser) {
      return;
    }
    if (tab === 'admin') {
      setAdminInitialSubTab('students');
    }
    setActiveTab(tab);
    if (mode) setScanMode(mode);
  }

  if (activeTab === 'tv') {
    return (
      <Suspense fallback={<ViewLoader />}>
        <TvKioskView
          students={students}
          attendance={attendance}
          settings={settings}
          galleryPhotos={galleryPhotos}
          newsItems={newsItems}
          displayItems={displayItems}
          isAdminUser={isAdminUser}
          scanMode={scanMode}
          onChangeScanMode={setScanMode}
          onExit={() => setActiveTab('kiosk')}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-3">
          <img
            src={emblemUrl}
            alt="SMKN 13 Bandung"
            className="w-8 h-8 rounded-md object-contain border border-slate-200 p-0.5 shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">
              SMKN 13 Bandung
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              Sistem Absensi Wajah
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Menu utama">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              activeTab === item.tab &&
              (item.mode === undefined || scanMode === item.mode);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectNav(item.tab, item.mode)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? item.mode === 'check_out'
                      ? 'bg-sky-50 text-sky-800'
                      : 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active
                      ? item.mode === 'check_out'
                        ? 'text-sky-700'
                        : 'text-blue-700'
                      : 'text-slate-500'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {profile?.displayName || user.displayName || displayUsername || 'Guru RPL'}
            </div>
            <div className="text-[11px] font-medium text-slate-600 truncate">
              {isBootAdmin
                ? 'Administrator Utama'
                : isAdminUser
                  ? 'Admin Sekolah'
                  : 'Guru Pengajar'}
            </div>
            {displayUsername && (
              <div className="text-[10px] font-mono text-slate-500 truncate">
                @{displayUsername}
              </div>
            )}
            {!isAdminUser && (
              <div className="text-[10px] text-slate-500 truncate">
                Akses: Halaman Absen &amp; Laporan
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
            <span
              className={`w-1.5 h-1.5 rounded-full ${realtimeOnline ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`}
              aria-hidden="true"
            />
            {realtimeOnline ? 'Sinkron realtime aktif' : 'Menyambungkan ulang...'}
          </div>
          <button
            type="button"
            onClick={() => setShowChangePassword(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Ganti Password
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar Akun
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white border-r border-slate-200 flex flex-col z-10">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                SMKN 13 Bandung
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
                aria-label="Tutup menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  activeTab === item.tab &&
                  (item.mode === undefined || scanMode === item.mode);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      handleSelectNav(item.tab, item.mode);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? item.mode === 'check_out'
                          ? 'bg-sky-50 text-sky-800'
                          : 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowChangePassword(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Ganti Password
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar Akun
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="h-16 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-3 sm:gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline">
                {settings.schoolName}
              </span>
              <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {activeLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <span className="sm:hidden inline-flex">
              <TelkomselByuLogo size="md" />
            </span>
            <span className="hidden sm:inline-flex">
              <TelkomselByuLogo size="lg" />
            </span>
            {activeTab === 'kiosk' && scanMode === 'check_in' ? (
              <button
                type="button"
                onClick={() => setScanMode('check_out')}
                className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  <span className="hidden sm:inline">Pindah ke </span>Absen Pulang
                </span>
              </button>
            ) : activeTab === 'kiosk' && scanMode === 'check_out' ? (
              <button
                type="button"
                onClick={() => setScanMode('check_in')}
                className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>
                  <span className="hidden sm:inline">Pindah ke </span>Absen Masuk
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSelectNav('kiosk', 'check_out')}
                className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  <span className="hidden sm:inline">Buka </span>Absen Pulang
                </span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {dataError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              Terjadi kendala sinkronisasi database: {dataError}
            </div>
          )}

          <Suspense fallback={<ViewLoader />}>
          {activeTab === 'kiosk' && (
            <CameraAttendanceView
              students={students}
              attendance={attendance}
              settings={settings}
              galleryPhotos={galleryPhotos}
              scanMode={scanMode}
              isAdminUser={isAdminUser}
              onChangeScanMode={setScanMode}
              onNavigateAdmin={() => handleSelectNav('admin')}
              onNavigateAdminGallery={() => {
                if (!isAdminUser) return;
                setAdminInitialSubTab('gallery');
                setActiveTab('admin');
              }}
              onNavigateDashboard={() => handleSelectNav('dashboard')}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              students={students}
              attendance={attendance}
              settings={settings}
              loading={dataLoading}
              onEnsureDate={(d) => void ensureAttendanceFrom(d)}
              onNavigateKiosk={() => handleSelectNav('kiosk')}
            />
          )}

          {isAdminUser && activeTab === 'admin' && (
            <AdminView
              ownerId={user.uid}
              isBootAdmin={isBootAdmin}
              students={students}
              attendance={attendance}
              settings={settings}
              newsItems={newsItems}
              galleryPhotos={galleryPhotos}
              displayItems={displayItems}
              initialSubTab={adminInitialSubTab}
            />
          )}
          </Suspense>
        </main>

        {showChangePassword && <ChangePasswordModal onClose={() => setShowChangePassword(false)} />}

        <NewsTicker
          settings={settings}
          activeStudentCount={activeStudentCount}
          todayPresentCount={todayPresentCount}
          newsItems={newsItems}
        />
      </div>
    </div>
  );
}
