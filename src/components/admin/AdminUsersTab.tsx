import { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  authEmailToUsername,
  createAccount,
  PASSWORD_MIN,
  usernameToAuthEmail,
  validatePassword,
} from '../../lib/auth';
import {
  deleteUserAccount,
  resetUserPassword,
  subscribeAllUsers,
  syncAuthorizedTeacherEmails,
  updateUserRole,
} from '../../lib/dataService';
import type {
  AttendanceRecord,
  GalleryPhoto,
  NewsItem,
  Student,
  UserProfile,
  UserRole,
} from '../../types/attendance';
import type { AdminFeedback } from './AdminStudentsTab';

const MAX_TEACHERS = 200;

interface AdminUsersTabProps {
  ownerId: string;
  isBootAdmin: boolean;
  settingId: string;
  students: Student[];
  attendance: AttendanceRecord[];
  newsItems: NewsItem[];
  galleryPhotos: GalleryPhoto[];
  authorizedTeachers: string[];
  onFeedback: (feedback: AdminFeedback | null) => void;
}

/** Tab manajemen akun Guru, daftar akses terotorisasi, dan role pengguna (Boot Admin). */
export function AdminUsersTab({
  ownerId,
  isBootAdmin,
  settingId,
  students,
  attendance,
  newsItems,
  galleryPhotos,
  authorizedTeachers,
  onFeedback,
}: AdminUsersTabProps) {
  const [newGuruUsername, setNewGuruUsername] = useState('');
  const [newGuruDisplayName, setNewGuruDisplayName] = useState('');
  const [newGuruPassword, setNewGuruPassword] = useState('');
  const [showNewGuruPass, setShowNewGuruPass] = useState(false);
  const [creatingGuru, setCreatingGuru] = useState(false);

  const [teacherEmailInput, setTeacherEmailInput] = useState('');
  const [savingTeachers, setSavingTeachers] = useState(false);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);

  useEffect(() => {
    if (!isBootAdmin) return;
    const unsub = subscribeAllUsers(
      (list) => setAllUsers(list),
      (err) => onFeedback({ type: 'err', text: err.message })
    );
    return () => unsub();
  }, [isBootAdmin, onFeedback]);

  async function handleCreateGuruAccount(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);

    const cleanUsername = newGuruUsername.trim().toLowerCase();
    const mappedEmail = usernameToAuthEmail(cleanUsername);
    if (!mappedEmail) {
      onFeedback({
        type: 'err',
        text: 'Masukkan username Guru yang valid (huruf, angka, titik, atau garis bawah).',
      });
      return;
    }
    const pwErr = validatePassword(newGuruPassword);
    if (pwErr) {
      onFeedback({ type: 'err', text: pwErr });
      return;
    }

    setCreatingGuru(true);
    try {
      const created = await createAccount({
        usernameOrEmail: cleanUsername,
        password: newGuruPassword,
        displayName: newGuruDisplayName.trim() || cleanUsername,
      });

      const nextEmails = authorizedTeachers.includes(created.email)
        ? authorizedTeachers
        : [...authorizedTeachers, created.email];

      await syncAuthorizedTeacherEmails({
        settingId,
        emails: nextEmails,
        students,
        attendance,
        newsItems,
        galleryPhotos,
      });

      setNewGuruUsername('');
      setNewGuruDisplayName('');
      setNewGuruPassword('');
      onFeedback({
        type: 'ok',
        text: `Akun Guru "${created.username}" berhasil dibuat. Guru kini bisa masuk menggunakan username "${created.username}" dan password tersebut.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat akun Guru.';
      if (msg.includes('sudah terdaftar')) {
        onFeedback({
          type: 'err',
          text: `${msg} Gunakan form otorisasi di bawah jika hanya ingin mengaktifkan kembali akses guru tersebut.`,
        });
      } else {
        onFeedback({ type: 'err', text: msg });
      }
    } finally {
      setCreatingGuru(false);
    }
  }

  async function handleAddTeacherEmail(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);
    const emailClean = usernameToAuthEmail(teacherEmailInput);
    if (!emailClean || !emailClean.includes('@') || emailClean.length < 5) {
      onFeedback({ type: 'err', text: 'Masukkan username atau email guru yang valid.' });
      return;
    }
    if (authorizedTeachers.includes(emailClean)) {
      onFeedback({
        type: 'err',
        text: `Akun ${authEmailToUsername(emailClean)} sudah terdaftar sebagai Guru.`,
      });
      return;
    }

    setSavingTeachers(true);
    try {
      await syncAuthorizedTeacherEmails({
        settingId,
        emails: [...authorizedTeachers, emailClean],
        students,
        attendance,
        newsItems,
        galleryPhotos,
      });
      setTeacherEmailInput('');
      onFeedback({
        type: 'ok',
        text: `Akses role Guru diberikan untuk ${authEmailToUsername(emailClean)}. Akun tersebut hanya dapat membuka halaman Absen dan Dashboard Laporan.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan akses guru.',
      });
    } finally {
      setSavingTeachers(false);
    }
  }

  async function handleRemoveTeacherEmail(emailToRemove: string) {
    onFeedback(null);
    setSavingTeachers(true);
    try {
      await syncAuthorizedTeacherEmails({
        settingId,
        emails: authorizedTeachers.filter((em) => em !== emailToRemove),
        students,
        attendance,
        newsItems,
        galleryPhotos,
      });
      onFeedback({
        type: 'ok',
        text: `Akses guru untuk ${authEmailToUsername(emailToRemove)} telah dicabut.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencabut akses guru.',
      });
    } finally {
      setSavingTeachers(false);
    }
  }

  async function handleToggleUserRole(target: UserProfile, nextRole: UserRole) {
    onFeedback(null);
    setUpdatingRoleUid(target.uid);
    try {
      await updateUserRole(target, nextRole, ownerId);
      onFeedback({
        type: 'ok',
        text: `Role ${target.displayName} diubah menjadi ${
          nextRole === 'admin' ? 'Admin' : 'Guru'
        }.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah role pengguna.',
      });
    } finally {
      setUpdatingRoleUid(null);
    }
  }

  async function handleResetPassword(target: UserProfile) {
    const pw = window.prompt(`Password baru untuk ${target.displayName} (min. ${PASSWORD_MIN} karakter, huruf & angka):`);
    if (!pw) return;
    const pwErr = validatePassword(pw);
    if (pwErr) {
      onFeedback({ type: 'err', text: pwErr });
      return;
    }
    onFeedback(null);
    setUpdatingRoleUid(target.uid);
    try {
      await resetUserPassword(target.uid, pw);
      onFeedback({ type: 'ok', text: `Password ${target.displayName} berhasil direset. Sesi login lamanya dikeluarkan.` });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal reset password.' });
    } finally {
      setUpdatingRoleUid(null);
    }
  }

  async function handleDeleteUser(target: UserProfile) {
    if (!window.confirm(`Hapus akun ${target.displayName} (@${target.username})? Tindakan ini tidak dapat dibatalkan.`)) return;
    onFeedback(null);
    setUpdatingRoleUid(target.uid);
    try {
      await deleteUserAccount(target.uid);
      onFeedback({ type: 'ok', text: `Akun ${target.displayName} dihapus.` });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menghapus akun.' });
    } finally {
      setUpdatingRoleUid(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Create Guru Username & Password Account */}
      <form
        onSubmit={handleCreateGuruAccount}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-w-3xl"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#242426]">
            Buat Akun Guru Baru (Username &amp; Password)
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Buat akun login langsung untuk Guru tanpa perlu Google. Akun dengan role <strong>Guru</strong> hanya dapat membuka halaman <strong>Absen Masuk</strong>, <strong>Absen Pulang</strong>, dan <strong>Dashboard Laporan</strong>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Username Guru
            </label>
            <input
              type="text"
              required
              value={newGuruUsername}
              onChange={(e) => setNewGuruUsername(e.target.value)}
              placeholder="Contoh: guru.rpl"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Nama Lengkap Guru
            </label>
            <input
              type="text"
              required
              value={newGuruDisplayName}
              onChange={(e) => setNewGuruDisplayName(e.target.value)}
              placeholder="Contoh: Budi Santoso, S.Kom"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Password (min. {PASSWORD_MIN} karakter, huruf &amp; angka)
            </label>
            <div className="relative">
              <input
                type={showNewGuruPass ? 'text' : 'password'}
                required
                minLength={PASSWORD_MIN}
                value={newGuruPassword}
                onChange={(e) => setNewGuruPassword(e.target.value)}
                placeholder="Password login"
                className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
              />
              <button
                type="button"
                onClick={() => setShowNewGuruPass((prev) => !prev)}
                aria-label={showNewGuruPass ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showNewGuruPass ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creatingGuru || authorizedTeachers.length >= MAX_TEACHERS}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap"
          >
            {creatingGuru ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            Buat Akun &amp; Beri Akses Guru
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 max-w-3xl">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#242426]">
              Daftar Guru Terotorisasi (Akses Data Sekolah)
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {authorizedTeachers.length}/{MAX_TEACHERS} akun terdaftar
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Tambahkan username atau email akun Guru yang sudah ada agar dapat memindai absensi siswa dan melihat Dashboard Laporan sekolah ini.
          </p>
        </div>

        <form onSubmit={handleAddTeacherEmail} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            value={teacherEmailInput}
            onChange={(e) => setTeacherEmailInput(e.target.value)}
            placeholder="Masukkan username atau email Guru (contoh: guru.rpl)"
            className="flex-1 px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2362E4]"
          />
          <button
            type="submit"
            disabled={savingTeachers || authorizedTeachers.length >= MAX_TEACHERS}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            {savingTeachers ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserCheck className="w-4 h-4" />
            )}
            Otorisasi Username
          </button>
        </form>

        {authorizedTeachers.length === 0 ? (
          <div className="p-6 text-center bg-[#F9F9FA] border border-slate-200 rounded-xl text-xs text-slate-500">
            Belum ada akun Guru yang terdaftar. Gunakan formulir "Buat Akun Guru Baru" di atas untuk membuat akun Guru pertama.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
            {authorizedTeachers.map((email) => (
              <div
                key={email}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#242426] truncate">
                    {authEmailToUsername(email)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Role Guru · Akses Absen &amp; Dashboard Laporan
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingTeachers}
                  onClick={() => handleRemoveTeacherEmail(email)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Akses
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {isBootAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden max-w-3xl">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#242426] tabular-nums">
                Daftar Akun Pengguna Login ({allUsers.length})
              </h2>
              <p className="text-xs text-slate-500">
                Kelola hak akses antara Admin (akses penuh) dan Guru (hanya Absen &amp; Dashboard Laporan).
              </p>
            </div>
          </div>

          {allUsers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada akun lain yang masuk ke sistem.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F9F9FA] text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama Akun</th>
                    <th className="py-3 px-4">Username</th>
                    <th className="py-3 px-4">Role Saat Ini</th>
                    <th className="py-3 px-4 text-right">Ubah Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allUsers.map((u) => {
                    const isSelf = u.uid === ownerId;
                    const isTargetAdmin = u.role === 'admin';
                    return (
                      <tr key={u.uid} className="hover:bg-[#F9F9FA]">
                        <td className="py-3 px-4 font-medium text-[#242426]">
                          {u.displayName}
                          {isSelf && (
                            <span className="ml-2 text-xs text-slate-500">(Anda)</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-500">
                          @{u.username}
                          {u.active === false && <span className="ml-2 text-amber-700">(nonaktif)</span>}
                          <div className="text-[10px] text-slate-400">
                            {u.lastLoginAt ? `Login terakhir ${new Date(u.lastLoginAt).toLocaleString('id-ID')}` : 'Belum pernah login'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              isTargetAdmin ? 'text-[#2362E4]' : 'text-emerald-700'
                            }`}
                          >
                            <Shield className="w-3.5 h-3.5" />
                            {isTargetAdmin ? 'Admin' : 'Guru'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isSelf ? (
                            <span className="text-xs text-slate-400">
                              Administrator Utama
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={updatingRoleUid === u.uid}
                              onClick={() =>
                                handleToggleUserRole(
                                  u,
                                  isTargetAdmin ? 'teacher' : 'admin'
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                            >
                              {updatingRoleUid === u.uid && (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              )}
                              {isTargetAdmin ? 'Jadikan Guru' : 'Jadikan Admin'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={updatingRoleUid === u.uid}
                            onClick={() => handleResetPassword(u)}
                            className="ml-2 inline-flex items-center px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
                          >
                            Reset Password
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={updatingRoleUid === u.uid}
                              onClick={() => handleDeleteUser(u)}
                              className="ml-2 inline-flex items-center px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-50 rounded-lg whitespace-nowrap"
                            >
                              Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
