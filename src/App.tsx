/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Loader2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { AdminSubTab } from './components/AdminView';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { AppShell } from './components/layout/AppShell';
import { LoginView } from './components/layout/LoginView';
import { NewsTicker } from './components/NewsTicker';
import { useSchoolData } from './hooks/useSchoolData';
import { disconnectRealtime, onRealtimeStatus, onUnauthorized } from './lib/api';
import {
  fetchAuthStatus,
  fetchCurrentUser,
  login,
  logout,
  setupFirstAdmin,
} from './lib/auth';
import { ensureAttendanceFrom, getLocalDateKey, isUserBootstrappedAdmin } from './lib/dataService';
import type { AttendanceScanMode, NavTab, SessionUser, UserProfile } from './types/attendance';

const CameraAttendanceView = lazy(() =>
  import('./components/CameraAttendanceView').then((m) => ({ default: m.CameraAttendanceView }))
);
const TvKioskView = lazy(() =>
  import('./components/TvKioskView').then((m) => ({ default: m.TvKioskView }))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const AdminView = lazy(() =>
  import('./components/AdminView').then((m) => ({ default: m.AdminView }))
);

function ViewLoader() {
  return (
    <div className="flex items-center justify-center py-24 text-sm text-slate-500 gap-2">
      <Loader2 className="w-4 h-4 animate-spin text-[#2362E4]" />
      Memuat halaman...
    </div>
  );
}

function mapAuthErrorMessage(err: unknown): string {
  return err instanceof Error && err.message
    ? err.message
    : 'Gagal masuk ke sistem. Periksa kembali username dan password.';
}

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [realtimeOnline, setRealtimeOnline] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    typeof window !== 'undefined' && window.location.hash === '#tv' ? 'tv' : 'kiosk'
  );
  const [adminInitialSubTab, setAdminInitialSubTab] = useState<AdminSubTab>('students');
  const [scanMode, setScanMode] = useState<AttendanceScanMode>('check_in');

  const {
    students,
    attendance,
    settings,
    newsItems,
    galleryPhotos,
    displayItems,
    dataLoading,
    dataError,
    resetData,
  } = useSchoolData(user);

  function resetSessionState() {
    setUser(null);
    setProfile(null);
    resetData();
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
          if (mounted) setNeedsSetup(status.needsSetup);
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
  }, [user]);

  const isBootAdmin = isUserBootstrappedAdmin(user);
  const isAdminUser = isBootAdmin || profile?.role === 'admin';

  useEffect(() => {
    if (!isAdminUser && activeTab === 'admin') {
      setActiveTab('kiosk');
    }
  }, [isAdminUser, activeTab]);

  // Mode Layar TV bisa dibuka langsung lewat URL .../#tv
  useEffect(() => {
    const want = activeTab === 'tv' ? '#tv' : '';
    if (window.location.hash !== want) {
      history.replaceState(null, '', want || window.location.pathname + window.location.search);
    }
  }, [activeTab]);

  async function handleSignIn(username: string, password: string) {
    try {
      const nextUser = await login(username, password);
      setNeedsSetup(false);
      setActiveTab('kiosk');
      setUser(nextUser);
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err));
      throw err;
    }
  }

  async function handleSetupAdmin(displayName: string, password: string) {
    try {
      const nextUser = await setupFirstAdmin(displayName, password);
      setNeedsSetup(false);
      setActiveTab('kiosk');
      setUser(nextUser);
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err));
      throw err;
    }
  }

  async function handleLogout() {
    await logout();
    resetSessionState();
    setActiveTab('kiosk');
  }

  function handleSelectNav(tab: NavTab, mode?: AttendanceScanMode) {
    if (tab === 'admin' && !isAdminUser) return;
    if (tab === 'admin') setAdminInitialSubTab('students');
    setActiveTab(tab);
    if (mode) setScanMode(mode);
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F9F9FA] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#2362E4]" />
          <span>Menyiapkan TilasHadir...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        needsSetup={needsSetup}
        authError={authError}
        onClearError={() => setAuthError(null)}
        onSignIn={handleSignIn}
        onSetupAdmin={handleSetupAdmin}
      />
    );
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

  const todayKey = getLocalDateKey();
  const activeStudentCount = students.filter((s) => s.active).length;
  const todayPresentCount = attendance.filter(
    (r) => r.dateKey === todayKey && (r.status === 'Hadir' || r.status === 'Terlambat')
  ).length;

  return (
    <AppShell
      user={user}
      profile={profile}
      settings={settings}
      isBootAdmin={isBootAdmin}
      isAdminUser={isAdminUser}
      activeTab={activeTab}
      scanMode={scanMode}
      realtimeOnline={realtimeOnline}
      dataError={dataError}
      onSelectNav={handleSelectNav}
      onChangeScanMode={setScanMode}
      onOpenChangePassword={() => setShowChangePassword(true)}
      onLogout={handleLogout}
      footer={
        <NewsTicker
          settings={settings}
          activeStudentCount={activeStudentCount}
          todayPresentCount={todayPresentCount}
          newsItems={newsItems}
        />
      }
    >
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

      {showChangePassword && <ChangePasswordModal onClose={() => setShowChangePassword(false)} />}
    </AppShell>
  );
}
