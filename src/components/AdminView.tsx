import { useEffect, useMemo, useState } from 'react';
import {
  Database,
  Images,
  MonitorPlay,
  Newspaper,
  Settings,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { normalizeTeacherEmails } from '../lib/dataService';
import type {
  AttendanceRecord,
  DisplayItem,
  GalleryPhoto,
  NewsItem,
  SchoolSettings,
  Student,
} from '../types/attendance';
import { AdminDisplayContent } from './AdminDisplayContent';
import { FaceEnrollModal } from './FaceEnrollModal';
import { AdminAttendanceTab } from './admin/AdminAttendanceTab';
import { AdminGalleryTab } from './admin/AdminGalleryTab';
import { AdminNewsTab } from './admin/AdminNewsTab';
import { AdminSettingsTab } from './admin/AdminSettingsTab';
import { AdminStudentsTab, type AdminFeedback } from './admin/AdminStudentsTab';
import { AdminUsersTab } from './admin/AdminUsersTab';

export type AdminSubTab =
  | 'students'
  | 'attendance'
  | 'settings'
  | 'news'
  | 'gallery'
  | 'display'
  | 'users';

interface AdminViewProps {
  ownerId: string;
  isBootAdmin: boolean;
  students: Student[];
  attendance: AttendanceRecord[];
  settings: SchoolSettings;
  newsItems: NewsItem[];
  galleryPhotos: GalleryPhoto[];
  displayItems?: DisplayItem[];
  initialSubTab?: AdminSubTab;
}

const ADMIN_TABS: ReadonlyArray<{
  id: AdminSubTab;
  label: string;
  icon: LucideIcon;
}> = [
  { id: 'students', label: 'Data Siswa & Wajah', icon: UserPlus },
  { id: 'attendance', label: 'Kelola Log Absensi', icon: Database },
  { id: 'settings', label: 'Pengaturan Kamera & Jam', icon: Settings },
  { id: 'news', label: 'Kelola Berita', icon: Newspaper },
  { id: 'gallery', label: 'Galeri Kegiatan', icon: Images },
  { id: 'display', label: 'Konten Layar TV', icon: MonitorPlay },
  { id: 'users', label: 'Kelola Guru & Role', icon: Users },
];

/** Container panel admin yang mengoordinasikan tab siswa, log, pengaturan, konten, dan pengguna. */
export function AdminView({
  ownerId,
  isBootAdmin,
  students,
  attendance,
  settings,
  newsItems,
  galleryPhotos,
  displayItems = [],
  initialSubTab,
}: AdminViewProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>(initialSubTab || 'students');
  const [feedback, setFeedback] = useState<AdminFeedback | null>(null);
  const [enrollTarget, setEnrollTarget] = useState<Student | null>(null);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const authorizedTeachers = useMemo(
    () => normalizeTeacherEmails(settings.authorizedTeacherEmails),
    [settings.authorizedTeacherEmails]
  );

  return (
    <div className="space-y-6">
      {/* Header + Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500">
            Panel Pengelola · {settings.schoolName}
          </div>
          <h1 className="text-xl font-semibold text-[#242426]">
            Halaman Admin Sistem Absensi
          </h1>
        </div>

        <div
          role="tablist"
          aria-label="Navigasi modul admin"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#F9F9FA] border border-slate-200 rounded-xl shrink-0"
        >
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#2362E4] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#242426] hover:bg-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`p-4 rounded-2xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {subTab === 'students' && (
        <AdminStudentsTab
          ownerId={ownerId}
          students={students}
          authorizedTeachers={authorizedTeachers}
          onOpenEnroll={setEnrollTarget}
          onFeedback={setFeedback}
        />
      )}

      {subTab === 'attendance' && (
        <AdminAttendanceTab
          students={students}
          attendance={attendance}
          onFeedback={setFeedback}
        />
      )}

      {subTab === 'settings' && (
        <AdminSettingsTab settings={settings} onFeedback={setFeedback} />
      )}

      {subTab === 'news' && (
        <AdminNewsTab
          ownerId={ownerId}
          newsItems={newsItems}
          authorizedTeachers={authorizedTeachers}
          onFeedback={setFeedback}
        />
      )}

      {subTab === 'gallery' && (
        <AdminGalleryTab
          ownerId={ownerId}
          galleryPhotos={galleryPhotos}
          authorizedTeachers={authorizedTeachers}
          onFeedback={setFeedback}
        />
      )}

      {subTab === 'display' && <AdminDisplayContent items={displayItems} />}

      {subTab === 'users' && (
        <AdminUsersTab
          ownerId={ownerId}
          isBootAdmin={isBootAdmin}
          settingId={settings.id}
          students={students}
          attendance={attendance}
          newsItems={newsItems}
          galleryPhotos={galleryPhotos}
          authorizedTeachers={authorizedTeachers}
          onFeedback={setFeedback}
        />
      )}

      {enrollTarget && (
        <FaceEnrollModal
          student={enrollTarget}
          onClose={() => setEnrollTarget(null)}
          onSuccess={(name) =>
            setFeedback({
              type: 'ok',
              text: `Wajah ${name} berhasil didaftarkan dan siap dikenali oleh kamera absensi.`,
            })
          }
        />
      )}
    </div>
  );
}
