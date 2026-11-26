import {
  BarChart3,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  Tv,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import emblemUrl from '../../assets/images/smkn13_emblem_1794751053221.jpg';
import { authEmailToUsername } from '../../lib/auth';
import type {
  AttendanceScanMode,
  NavTab,
  SchoolSettings,
  SessionUser,
  UserProfile,
} from '../../types/attendance';
import { TelkomselByuLogo } from '../TelkomselByuLogo';

interface NavItem {
  key: string;
  tab: NavTab;
  mode?: AttendanceScanMode;
  label: string;
  icon: typeof BarChart3;
}

interface AppShellProps {
  user: SessionUser;
  profile: UserProfile | null;
  settings: SchoolSettings;
  isBootAdmin: boolean;
  isAdminUser: boolean;
  activeTab: NavTab;
  scanMode: AttendanceScanMode;
  realtimeOnline: boolean;
  dataError: string | null;
  onSelectNav: (tab: NavTab, mode?: AttendanceScanMode) => void;
  onChangeScanMode: (mode: AttendanceScanMode) => void;
  onOpenChangePassword: () => void;
  onLogout: () => void;
  footer: ReactNode;
  children: ReactNode;
}

export function AppShell({
  user,
  profile,
  settings,
  isBootAdmin,
  isAdminUser,
  activeTab,
  scanMode,
  realtimeOnline,
  dataError,
  onSelectNav,
  onChangeScanMode,
  onOpenChangePassword,
  onLogout,
  footer,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: NavItem[] = [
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

  const displayUsername = authEmailToUsername(user.email);
  const roleLabel = isBootAdmin
    ? 'Administrator Utama'
    : isAdminUser
      ? 'Admin Sekolah'
      : 'Guru Pengajar';

  function renderNavList(closeDrawer: boolean) {
    return navItems.map((item) => {
      const Icon = item.icon;
      const active =
        activeTab === item.tab && (item.mode === undefined || scanMode === item.mode);
      return (
        <button
          key={item.key}
          type="button"
          onClick={() => {
            onSelectNav(item.tab, item.mode);
            if (closeDrawer) setMobileMenuOpen(false);
          }}
          className={`w-full min-h-[42px] flex items-center gap-3 px-3 py-2.5 text-[13px] font-medium rounded-xl transition-all whitespace-nowrap ${
            active
              ? 'bg-[#2362E4] text-white shadow-md shadow-blue-900/30'
              : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
          }`}
        >
          <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
          <span>{item.label}</span>
        </button>
      );
    });
  }

  return (
    <div className="min-h-[100dvh] bg-[#F0F2F8] flex">
      {/* Desktop Left Sidebar — dark premium */}
      <aside className="hidden lg:flex lg:w-[244px] lg:flex-col bg-[#0F172A] shrink-0">
        {/* Logo area */}
        <div className="h-[64px] px-5 flex items-center gap-3 border-b border-white/[0.08]">
          <div className="w-9 h-9 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
            <img
              src={emblemUrl}
              alt="SMKN 13 Bandung"
              className="w-full h-full object-contain rounded-lg"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate leading-none">TilasHadir</div>
            <div className="text-[11px] text-slate-400 truncate mt-1">{settings.schoolName}</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Menu utama">
          <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            Menu
          </div>
          {renderNavList(false)}
        </nav>

        {/* User card */}
        <div className="px-3 pb-4 space-y-2 border-t border-white/[0.08] pt-3">
          <div className="p-3 rounded-2xl bg-white/[0.06] space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-[#2362E4]/40 flex items-center justify-center shrink-0">
                <span className="text-[11px] font-bold text-blue-200">
                  {(profile?.displayName || user.displayName || displayUsername || 'G')[0].toUpperCase()}
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {profile?.displayName || user.displayName || displayUsername || 'Guru RPL'}
                </div>
                <div className="text-[11px] text-blue-300 truncate">{roleLabel}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 pt-0.5 text-[11px] text-slate-400">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  realtimeOnline ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
                aria-hidden="true"
              />
              {realtimeOnline ? 'Realtime aktif' : 'Menyambungkan...'}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenChangePassword}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] rounded-xl transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Ganti Password
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 rounded-xl transition-colors whitespace-nowrap"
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
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-[#0F172A] flex flex-col z-10 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div className="h-16 px-5 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white p-1 flex items-center justify-center">
                  <img
                    src={emblemUrl}
                    alt="SMKN 13 Bandung"
                    className="w-full h-full object-contain rounded-md"
                  />
                </div>
                <span className="text-sm font-bold text-white">TilasHadir</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-300 hover:text-white rounded-lg min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
                aria-label="Tutup menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto overscroll-y-contain px-3 py-4 space-y-1">{renderNavList(true)}</nav>
            <div className="px-3 pb-4 space-y-2 border-t border-white/[0.08] pt-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenChangePassword();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white bg-white/[0.08] rounded-xl"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Ganti Password
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/15 rounded-xl"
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
        <header className="min-h-[64px] pt-[env(safe-area-inset-top)] px-4 sm:px-6 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 sm:gap-6 shrink-0 shadow-sm shadow-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-xl min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline text-xs">
                TilasHadir · {settings.schoolName}
              </span>
              <span aria-hidden="true" className="text-slate-300 hidden sm:inline text-xs">
                /
              </span>
              <span className="font-semibold text-[#0F172A] truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <span className="sm:hidden inline-flex">
              <TelkomselByuLogo size="md" />
            </span>
            <span className="hidden sm:inline-flex">
              <TelkomselByuLogo size="lg" />
            </span>
            {activeTab === 'kiosk' && scanMode === 'check_in' ? (
              <button
                type="button"
                onClick={() => onChangeScanMode('check_out')}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  <span className="hidden sm:inline">Pindah ke </span>Absen Pulang
                </span>
              </button>
            ) : activeTab === 'kiosk' && scanMode === 'check_out' ? (
              <button
                type="button"
                onClick={() => onChangeScanMode('check_in')}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-[#2362E4] hover:bg-[#1a52c8] rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>
                  <span className="hidden sm:inline">Pindah ke </span>Absen Masuk
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSelectNav('kiosk', 'check_out')}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  <span className="hidden sm:inline">Buka </span>Absen Pulang
                </span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto space-y-5">
          {dataError && (
            <div
              role="alert"
              className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-sm text-rose-700"
            >
              Terjadi kendala sinkronisasi database: {dataError}
            </div>
          )}
          {children}
        </main>

        {footer}
      </div>
    </div>
  );
}
