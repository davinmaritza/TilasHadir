import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Images,
  Loader2,
  MonitorPlay,
  LogOut,
  Newspaper,
  Plus,
  ScanFace,
  Settings,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  authEmailToUsername,
  createAccount,
  PASSWORD_MIN,
  usernameToAuthEmail,
  validatePassword,
} from '../lib/auth';
import { getEnrolledAngleCount } from '../lib/faceRecognition';
import {
  createGalleryPhoto,
  createNewsItem,
  createStudent,
  deleteAttendanceRecord,
  deleteGalleryPhoto,
  deleteNewsItem,
  deleteStudentById,
  getLocalDateKey,
  getLocalTimeStr,
  deleteUserAccount,
  getAttendanceWindowStart,
  importStudentsBatch,
  markAbsentStudents,
  normalizeTeacherEmails,
  resetUserPassword,
  recordManualCheckOut,
  saveManualAttendance,
  seedSampleNews,
  seedSampleRplStudents,
  subscribeAllUsers,
  syncAuthorizedTeacherEmails,
  updateAttendanceStatus,
  updateGalleryPhoto,
  updateNewsItem,
  updateSchoolSettings,
  updateStudentProfile,
  updateUserRole,
} from '../lib/dataService';
import type {
  AttendanceRecord,
  AttendanceStatus,
  DisplayItem,
  GalleryPhoto,
  NewsItem,
  SchoolSettings,
  Student,
  UserProfile,
  UserRole,
} from '../types/attendance';
import { FaceEnrollModal } from './FaceEnrollModal';
import { StatusIndicator } from './StatusIndicator';
import { AdminDisplayContent } from './AdminDisplayContent';

const MAX_TEACHERS = 200;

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

const CLASS_PRESETS = [
  'X PPLG 1',
  'X PPLG 2',
  'XI RPL 1',
  'XI RPL 2',
  'XII RPL 1',
  'XII RPL 2',
];

interface ParsedImportRow {
  rowNumber: number;
  nis: string;
  name: string;
  status: 'valid' | 'duplicate_db' | 'duplicate_file' | 'invalid';
  reason?: string;
}

function defaultMajorForClass(className: string): string {
  return className.toUpperCase().includes('PPLG')
    ? 'Pengembangan Perangkat Lunak dan Gim'
    : 'Rekayasa Perangkat Lunak';
}

async function compressGalleryImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('File bukan gambar yang valid.'));
    image.src = dataUrl;
  });

  let maxDim = 960;
  let quality = 0.8;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');
    ctx.drawImage(img, 0, 0, width, height);
    const out = canvas.toDataURL('image/jpeg', quality);
    if (out.length <= 320000) {
      return out;
    }
    quality = Math.max(0.45, quality - 0.1);
    maxDim = Math.round(maxDim * 0.82);
  }

  throw new Error('Ukuran gambar terlalu besar setelah dikompresi. Pilih gambar lain.');
}

function parseImportRows(
  rawText: string,
  existingStudents: Student[]
): ParsedImportRow[] {
  const existingNisSet = new Set(
    existingStudents.map((s) => s.nis.trim().toUpperCase())
  );
  const seenBatchNis = new Set<string>();
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const rows: ParsedImportRow[] = [];
  let rowIndex = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    let delimiter = ',';
    if (trimmed.includes('\t')) delimiter = '\t';
    else if (trimmed.includes(';')) delimiter = ';';

    const parts = trimmed
      .split(delimiter)
      .map((cell) => cell.replace(/^"(.*)"$/, '$1').trim());

    if (rowIndex === 0) {
      const firstLower = (parts[0] || '').toLowerCase();
      const secondLower = (parts[1] || '').toLowerCase();
      if (
        firstLower === 'nis' ||
        firstLower === 'no' ||
        firstLower === 'nomor' ||
        secondLower === 'nis' ||
        secondLower.includes('nama')
      ) {
        rowIndex += 1;
        continue;
      }
    }
    rowIndex += 1;

    let rawNis = parts[0] || '';
    let rawName = parts[1] || '';

    // Support 3-column sheet exports: No, NIS, Nama Lengkap
    if (
      parts.length >= 3 &&
      /^\d{1,3}$/.test(rawNis) &&
      parts[1] &&
      parts[2]
    ) {
      rawNis = parts[1];
      rawName = parts[2];
    }

    const cleanNis = rawNis.replace(/[^0-9A-Za-z-]/g, '').slice(0, 20);
    const cleanName = rawName.replace(/\s+/g, ' ').trim().slice(0, 80);
    const nisKey = cleanNis.toUpperCase();

    if (cleanNis.length < 4 || !/^[0-9A-Za-z-]+$/.test(cleanNis)) {
      rows.push({
        rowNumber: rowIndex,
        nis: cleanNis || rawNis || '—',
        name: cleanName || rawName || '—',
        status: 'invalid',
        reason: 'NIS minimal 4 karakter (huruf/angka/tanda hubung)',
      });
      continue;
    }

    if (cleanName.length < 2) {
      rows.push({
        rowNumber: rowIndex,
        nis: cleanNis,
        name: cleanName || '—',
        status: 'invalid',
        reason: 'Nama siswa minimal 2 karakter',
      });
      continue;
    }

    if (existingNisSet.has(nisKey)) {
      rows.push({
        rowNumber: rowIndex,
        nis: cleanNis,
        name: cleanName,
        status: 'duplicate_db',
        reason: 'NIS sudah terdaftar di sistem',
      });
      continue;
    }

    if (seenBatchNis.has(nisKey)) {
      rows.push({
        rowNumber: rowIndex,
        nis: cleanNis,
        name: cleanName,
        status: 'duplicate_file',
        reason: 'NIS ganda di daftar impor',
      });
      continue;
    }

    seenBatchNis.add(nisKey);
    rows.push({
      rowNumber: rowIndex,
      nis: cleanNis,
      name: cleanName,
      status: 'valid',
    });
  }

  return rows;
}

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
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Add / Edit Student State
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [formNis, setFormNis] = useState('');
  const [formName, setFormName] = useState('');
  const [formClass, setFormClass] = useState('XI RPL 1');
  const [formMajor, setFormMajor] = useState('Rekayasa Perangkat Lunak');
  const [formActive, setFormActive] = useState(true);
  const [savingStudent, setSavingStudent] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [studentClassFilter, setStudentClassFilter] = useState('Semua');

  // Bulk Import Per Class State
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importClassPreset, setImportClassPreset] = useState('XI RPL 1');
  const [importCustomClass, setImportCustomClass] = useState('');
  const [importMajor, setImportMajor] = useState('Rekayasa Perangkat Lunak');
  const [importRawText, setImportRawText] = useState('');
  const [importingClass, setImportingClass] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  // Face Enroll Modal
  const [enrollTarget, setEnrollTarget] = useState<Student | null>(null);

  // Manual Attendance Form State
  const [manualStudentId, setManualStudentId] = useState('');
  const [manualDate, setManualDate] = useState(getLocalDateKey());
  const [manualStatus, setManualStatus] = useState<AttendanceStatus>('Hadir');
  const [manualCheckOutTime, setManualCheckOutTime] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  // Edit Attendance Row
  const [editingAttId, setEditingAttId] = useState<string | null>(null);
  const [editingAttStatus, setEditingAttStatus] = useState<AttendanceStatus>('Hadir');
  const [editingAttCheckOut, setEditingAttCheckOut] = useState('');
  const [editingAttNotes, setEditingAttNotes] = useState('');

  // Settings State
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

  // News Management State
  const [editingNews, setEditingNews] = useState<NewsItem | null>(null);
  const [newsTitle, setNewsTitle] = useState('Info Sekolah');
  const [newsContent, setNewsContent] = useState('');
  const [newsOrder, setNewsOrder] = useState(1);
  const [newsActive, setNewsActive] = useState(true);
  const [savingNews, setSavingNews] = useState(false);
  const [seedingNews, setSeedingNews] = useState(false);

  // Gallery Management State
  const [editingGallery, setEditingGallery] = useState<GalleryPhoto | null>(null);
  const [galleryTitle, setGalleryTitle] = useState('');
  const [galleryCaption, setGalleryCaption] = useState('');
  const [galleryImageUrl, setGalleryImageUrl] = useState('');
  const [galleryOrder, setGalleryOrder] = useState(1);
  const [galleryActive, setGalleryActive] = useState(true);
  const [savingGallery, setSavingGallery] = useState(false);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const galleryFileRef = useRef<HTMLInputElement | null>(null);

  // Guru & Role Management State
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

  useEffect(() => {
    if (!isBootAdmin || subTab !== 'users') return;
    const unsub = subscribeAllUsers(
      (list) => setAllUsers(list),
      (err) => setFeedback({ type: 'err', text: err.message })
    );
    return () => unsub();
  }, [isBootAdmin, subTab]);

  const authorizedTeachers = useMemo(
    () => normalizeTeacherEmails(settings.authorizedTeacherEmails),
    [settings.authorizedTeacherEmails]
  );

  const studentClassOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => set.add(s.className));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [students]);

  const displayedStudents = useMemo(
    () =>
      studentClassFilter === 'Semua'
        ? students
        : students.filter((s) => s.className === studentClassFilter),
    [students, studentClassFilter]
  );

  const studentSearchOptions = useMemo(
    () => students.filter((s) => s.active),
    [students]
  );

  const resolvedImportClass =
    importClassPreset === '__custom__'
      ? importCustomClass.trim().slice(0, 30)
      : importClassPreset;

  const parsedImportRows = useMemo(
    () => parseImportRows(importRawText, students),
    [importRawText, students]
  );

  const validImportRows = useMemo(
    () => parsedImportRows.filter((r) => r.status === 'valid'),
    [parsedImportRows]
  );

  function openAddStudent() {
    setEditingStudent(null);
    setFormNis('');
    setFormName('');
    setFormClass('XI RPL 1');
    setFormMajor('Rekayasa Perangkat Lunak');
    setFormActive(true);
    setShowImportPanel(false);
    setShowStudentForm(true);
  }

  function openEditStudent(s: Student) {
    setEditingStudent(s);
    setFormNis(s.nis);
    setFormName(s.name);
    setFormClass(s.className);
    setFormMajor(s.major);
    setFormActive(s.active);
    setShowImportPanel(false);
    setShowStudentForm(true);
  }

  function toggleImportPanel() {
    setShowStudentForm(false);
    setEditingStudent(null);
    setShowImportPanel((prev) => !prev);
  }

  function handleSelectImportClass(nextClass: string) {
    setImportClassPreset(nextClass);
    if (nextClass !== '__custom__') {
      setImportMajor(defaultMajorForClass(nextClass));
    }
  }

  function handleDownloadCsvTemplate() {
    const targetCls = resolvedImportClass || 'XI RPL 1';
    const content = [
      'NIS,Nama Lengkap',
      '25261001,Ahmad Fauzan Pratama',
      '25261002,Siti Nurhaliza Putri',
      '25261003,Raka Aditya Ramadhan',
    ].join('\n');
    const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `template-import-siswa-${targetCls.toLowerCase().replace(/\s+/g, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleImportFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportRawText(text);
      setFeedback(null);
    } catch {
      setFeedback({ type: 'err', text: 'Gagal membaca file CSV/TXT yang dipilih.' });
    } finally {
      if (importFileRef.current) importFileRef.current.value = '';
    }
  }

  async function handleExecuteImport(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (resolvedImportClass.length < 2) {
      setFeedback({ type: 'err', text: 'Nama kelas tujuan minimal 2 karakter.' });
      return;
    }
    if (importMajor.trim().length < 2) {
      setFeedback({ type: 'err', text: 'Nama kompetensi keahlian minimal 2 karakter.' });
      return;
    }
    if (validImportRows.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Tidak ada baris siswa yang valid dan siap diimpor.',
      });
      return;
    }

    setImportingClass(true);
    try {
      const count = await importStudentsBatch(
        ownerId,
        validImportRows.map((row) => ({
          nis: row.nis,
          name: row.name,
          className: resolvedImportClass,
          major: importMajor.trim(),
        })),
        authorizedTeachers
      );
      const skipped = parsedImportRows.length - count;
      setFeedback({
        type: 'ok',
        text: `Berhasil mengimpor ${count} siswa ke kelas ${resolvedImportClass}${
          skipped > 0 ? ` (${skipped} baris duplikat/tidak valid dilewati)` : ''
        }.`,
      });
      setImportRawText('');
      setStudentClassFilter(resolvedImportClass);
      setShowImportPanel(false);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengimpor daftar siswa.',
      });
    } finally {
      setImportingClass(false);
    }
  }

  async function handleSaveStudent(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (formNis.trim().length < 4 || formName.trim().length < 2) {
      setFeedback({ type: 'err', text: 'NIS minimal 4 karakter dan nama minimal 2 karakter.' });
      return;
    }

    setSavingStudent(true);
    try {
      if (editingStudent) {
        await updateStudentProfile(editingStudent.id, {
          nis: formNis,
          name: formName,
          className: formClass,
          major: formMajor,
          active: formActive,
        });
        setFeedback({ type: 'ok', text: `Data siswa ${formName} berhasil diperbarui.` });
      } else {
        await createStudent(ownerId, {
          nis: formNis,
          name: formName,
          className: formClass,
          major: formMajor,
          active: formActive,
          authorizedTeacherEmails: authorizedTeachers,
        });
        setFeedback({
          type: 'ok',
          text: `Siswa ${formName} ditambahkan. Silakan klik "Daftarkan Wajah" untuk merekam biometrik wajah.`,
        });
      }
      setShowStudentForm(false);
      setEditingStudent(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data siswa.',
      });
    } finally {
      setSavingStudent(false);
    }
  }

  async function handleDeleteStudent(s: Student) {
    setFeedback(null);
    try {
      await deleteStudentById(s.id);
      setFeedback({ type: 'ok', text: `Siswa ${s.name} dihapus dari daftar.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus siswa.',
      });
    }
  }

  async function handleSeedSample() {
    setSeeding(true);
    setFeedback(null);
    try {
      const count = await seedSampleRplStudents(ownerId, authorizedTeachers);
      setFeedback({
        type: 'ok',
        text: `${count} data contoh siswa Jurusan RPL SMKN 13 Bandung berhasil ditambahkan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan data contoh.',
      });
    } finally {
      setSeeding(false);
    }
  }

  async function handleSaveManualAttendance(e: React.FormEvent) {
    e.preventDefault();
    const target = students.find((s) => s.id === manualStudentId);
    if (!target) {
      setFeedback({ type: 'err', text: 'Pilih siswa terlebih dahulu.' });
      return;
    }

    setSavingManual(true);
    setFeedback(null);
    try {
      await saveManualAttendance({
        student: target,
        dateKey: manualDate,
        timeStr: getLocalTimeStr(),
        checkOutTimeStr: manualCheckOutTime,
        status: manualStatus,
        notes: manualNotes,
      });
      setFeedback({
        type: 'ok',
        text: `Absensi manual ${target.name} (${manualStatus}) berhasil disimpan.`,
      });
      setManualNotes('');
      setManualCheckOutTime('');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan absensi manual.',
      });
    } finally {
      setSavingManual(false);
    }
  }

  async function handleQuickCheckOutRow(rec: AttendanceRecord) {
    setFeedback(null);
    try {
      const nowStr = getLocalTimeStr();
      await recordManualCheckOut(rec.id, nowStr);
      setFeedback({
        type: 'ok',
        text: `Absen pulang ${rec.studentName} dicatat pukul ${nowStr}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat absen pulang.',
      });
    }
  }

  async function handleUpdateAttendanceRow(id: string) {
    setFeedback(null);
    try {
      await updateAttendanceStatus(
        id,
        editingAttStatus,
        editingAttNotes,
        editingAttCheckOut
      );
      setEditingAttId(null);
      setFeedback({ type: 'ok', text: 'Status kehadiran diperbarui.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui absensi.',
      });
    }
  }

  async function handleDeleteAttendanceRow(id: string) {
    setFeedback(null);
    try {
      await deleteAttendanceRecord(id);
      setFeedback({ type: 'ok', text: 'Catatan absensi dihapus.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus catatan absensi.',
      });
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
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
      setFeedback({ type: 'ok', text: 'Pengaturan sekolah & kamera absensi disimpan.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  }

  function resetNewsForm() {
    setEditingNews(null);
    setNewsTitle('Info Sekolah');
    setNewsContent('');
    setNewsOrder(newsItems.length + 1);
    setNewsActive(true);
  }

  function startEditNews(item: NewsItem) {
    setEditingNews(item);
    setNewsTitle(item.title);
    setNewsContent(item.content);
    setNewsOrder(item.order);
    setNewsActive(item.active);
  }

  async function handleSaveNews(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (newsTitle.trim().length < 2) {
      setFeedback({ type: 'err', text: 'Judul atau label berita minimal 2 karakter.' });
      return;
    }
    if (newsContent.trim().length < 5) {
      setFeedback({ type: 'err', text: 'Isi teks berita minimal 5 karakter.' });
      return;
    }

    setSavingNews(true);
    try {
      if (editingNews) {
        await updateNewsItem(editingNews.id, {
          title: newsTitle,
          content: newsContent,
          active: newsActive,
          order: newsOrder,
        });
        setFeedback({ type: 'ok', text: 'Berita running text berhasil diperbarui.' });
      } else {
        await createNewsItem(ownerId, {
          title: newsTitle,
          content: newsContent,
          active: newsActive,
          order: newsOrder,
          authorizedTeacherEmails: authorizedTeachers,
        });
        setFeedback({
          type: 'ok',
          text: 'Berita baru berhasil ditambahkan dan tampil pada running text bagian bawah.',
        });
      }
      resetNewsForm();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan berita.',
      });
    } finally {
      setSavingNews(false);
    }
  }

  async function handleToggleNewsActive(item: NewsItem) {
    setFeedback(null);
    try {
      await updateNewsItem(item.id, {
        title: item.title,
        content: item.content,
        active: !item.active,
        order: item.order,
      });
      setFeedback({
        type: 'ok',
        text: `Berita "${item.title}" ${!item.active ? 'ditampilkan' : 'disembunyikan'} di running text.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status berita.',
      });
    }
  }

  async function handleDeleteNews(item: NewsItem) {
    setFeedback(null);
    try {
      await deleteNewsItem(item.id);
      if (editingNews?.id === item.id) resetNewsForm();
      setFeedback({ type: 'ok', text: `Berita "${item.title}" telah dihapus.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus berita.',
      });
    }
  }

  async function handleSeedSampleNews() {
    setSeedingNews(true);
    setFeedback(null);
    try {
      const count = await seedSampleNews(ownerId, authorizedTeachers);
      setFeedback({
        type: 'ok',
        text: `${count} berita contoh sekolah berhasil ditambahkan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan berita contoh.',
      });
    } finally {
      setSeedingNews(false);
    }
  }

  function resetGalleryForm() {
    setEditingGallery(null);
    setGalleryTitle('');
    setGalleryCaption('');
    setGalleryImageUrl('');
    setGalleryOrder(galleryPhotos.length + 1);
    setGalleryActive(true);
    if (galleryFileRef.current) galleryFileRef.current.value = '';
  }

  function startEditGallery(item: GalleryPhoto) {
    setEditingGallery(item);
    setGalleryTitle(item.title);
    setGalleryCaption(item.caption);
    setGalleryImageUrl(item.imageDataUrl);
    setGalleryOrder(item.order);
    setGalleryActive(item.active);
  }

  async function handleGalleryFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setCompressingPhoto(true);
    try {
      const compressed = await compressGalleryImage(file);
      setGalleryImageUrl(compressed);
      if (!galleryTitle.trim()) {
        const cleanFileName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (cleanFileName.length >= 2) {
          setGalleryTitle(cleanFileName.slice(0, 80));
        }
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses file foto.',
      });
    } finally {
      setCompressingPhoto(false);
    }
  }

  async function handleSaveGallery(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (galleryTitle.trim().length < 2) {
      setFeedback({ type: 'err', text: 'Judul kegiatan minimal 2 karakter.' });
      return;
    }
    if (galleryImageUrl.trim().length < 10) {
      setFeedback({
        type: 'err',
        text: 'Unggah file foto kegiatan atau masukkan URL gambar yang valid.',
      });
      return;
    }

    setSavingGallery(true);
    try {
      if (editingGallery) {
        await updateGalleryPhoto(editingGallery.id, {
          title: galleryTitle,
          caption: galleryCaption,
          imageDataUrl: galleryImageUrl,
          active: galleryActive,
          order: galleryOrder,
        });
        setFeedback({ type: 'ok', text: 'Foto galeri kegiatan berhasil diperbarui.' });
      } else {
        await createGalleryPhoto(ownerId, {
          title: galleryTitle,
          caption: galleryCaption,
          imageDataUrl: galleryImageUrl,
          active: galleryActive,
          order: galleryOrder,
          authorizedTeacherEmails: authorizedTeachers,
        });
        setFeedback({
          type: 'ok',
          text: 'Foto kegiatan berhasil ditambahkan dan tampil pada galeri di halaman absen.',
        });
      }
      resetGalleryForm();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan foto kegiatan.',
      });
    } finally {
      setSavingGallery(false);
    }
  }

  async function handleToggleGalleryActive(item: GalleryPhoto) {
    setFeedback(null);
    try {
      await updateGalleryPhoto(item.id, {
        title: item.title,
        caption: item.caption,
        imageDataUrl: item.imageDataUrl,
        active: !item.active,
        order: item.order,
      });
      setFeedback({
        type: 'ok',
        text: `Foto "${item.title}" ${!item.active ? 'ditampilkan' : 'disembunyikan'} di halaman absen.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status foto.',
      });
    }
  }

  async function handleDeleteGallery(item: GalleryPhoto) {
    setFeedback(null);
    try {
      await deleteGalleryPhoto(item.id);
      if (editingGallery?.id === item.id) resetGalleryForm();
      setFeedback({ type: 'ok', text: `Foto "${item.title}" telah dihapus dari galeri.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus foto galeri.',
      });
    }
  }

  async function handleCreateGuruAccount(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const cleanUsername = newGuruUsername.trim().toLowerCase();
    const mappedEmail = usernameToAuthEmail(cleanUsername);
    if (!mappedEmail) {
      setFeedback({
        type: 'err',
        text: 'Masukkan username Guru yang valid (huruf, angka, titik, atau garis bawah).',
      });
      return;
    }
    const pwErr = validatePassword(newGuruPassword);
    if (pwErr) {
      setFeedback({ type: 'err', text: pwErr });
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
        settingId: settings.id,
        emails: nextEmails,
        students,
        attendance,
        newsItems,
        galleryPhotos,
      });

      setNewGuruUsername('');
      setNewGuruDisplayName('');
      setNewGuruPassword('');
      setFeedback({
        type: 'ok',
        text: `Akun Guru "${created.username}" berhasil dibuat. Guru kini bisa masuk menggunakan username "${created.username}" dan password tersebut.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat akun Guru.';
      if (msg.includes('sudah terdaftar')) {
        setFeedback({
          type: 'err',
          text: `${msg} Gunakan form otorisasi di bawah jika hanya ingin mengaktifkan kembali akses guru tersebut.`,
        });
      } else {
        setFeedback({ type: 'err', text: msg });
      }
    } finally {
      setCreatingGuru(false);
    }
  }

  async function handleAddTeacherEmail(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const emailClean = usernameToAuthEmail(teacherEmailInput);
    if (!emailClean || !emailClean.includes('@') || emailClean.length < 5) {
      setFeedback({ type: 'err', text: 'Masukkan username atau email guru yang valid.' });
      return;
    }
    if (authorizedTeachers.includes(emailClean)) {
      setFeedback({
        type: 'err',
        text: `Akun ${authEmailToUsername(emailClean)} sudah terdaftar sebagai Guru.`,
      });
      return;
    }

    setSavingTeachers(true);
    try {
      await syncAuthorizedTeacherEmails({
        settingId: settings.id,
        emails: [...authorizedTeachers, emailClean],
        students,
        attendance,
        newsItems,
        galleryPhotos,
      });
      setTeacherEmailInput('');
      setFeedback({
        type: 'ok',
        text: `Akses role Guru diberikan untuk ${authEmailToUsername(emailClean)}. Akun tersebut hanya dapat membuka halaman Absen dan Dashboard Laporan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan akses guru.',
      });
    } finally {
      setSavingTeachers(false);
    }
  }

  async function handleRemoveTeacherEmail(emailToRemove: string) {
    setFeedback(null);
    setSavingTeachers(true);
    try {
      await syncAuthorizedTeacherEmails({
        settingId: settings.id,
        emails: authorizedTeachers.filter((em) => em !== emailToRemove),
        students,
        attendance,
        newsItems,
        galleryPhotos,
      });
      setFeedback({
        type: 'ok',
        text: `Akses guru untuk ${authEmailToUsername(emailToRemove)} telah dicabut.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencabut akses guru.',
      });
    } finally {
      setSavingTeachers(false);
    }
  }

  async function handleToggleUserRole(target: UserProfile, nextRole: UserRole) {
    setFeedback(null);
    setUpdatingRoleUid(target.uid);
    try {
      await updateUserRole(target, nextRole, ownerId);
      setFeedback({
        type: 'ok',
        text: `Role ${target.displayName} diubah menjadi ${
          nextRole === 'admin' ? 'Admin' : 'Guru'
        }.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah role pengguna.',
      });
    } finally {
      setUpdatingRoleUid(null);
    }
  }

  const [markingAbsent, setMarkingAbsent] = useState(false);

  async function handleMarkAbsent() {
    const date = manualDate || getLocalDateKey();
    if (!window.confirm(`Tandai "Alpa" untuk semua siswa aktif yang belum punya catatan absensi pada ${date}?`)) return;
    setFeedback(null);
    setMarkingAbsent(true);
    try {
      const count = await markAbsentStudents(date);
      setFeedback({ type: 'ok', text: `${count} siswa ditandai Alpa untuk tanggal ${date}.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menandai Alpa.' });
    } finally {
      setMarkingAbsent(false);
    }
  }

  async function handleResetPassword(target: UserProfile) {
    const pw = window.prompt(`Password baru untuk ${target.displayName} (min. ${PASSWORD_MIN} karakter, huruf & angka):`);
    if (!pw) return;
    const pwErr = validatePassword(pw);
    if (pwErr) {
      setFeedback({ type: 'err', text: pwErr });
      return;
    }
    setFeedback(null);
    setUpdatingRoleUid(target.uid);
    try {
      await resetUserPassword(target.uid, pw);
      setFeedback({ type: 'ok', text: `Password ${target.displayName} berhasil direset. Sesi login lamanya dikeluarkan.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal reset password.' });
    } finally {
      setUpdatingRoleUid(null);
    }
  }

  async function handleDeleteUser(target: UserProfile) {
    if (!window.confirm(`Hapus akun ${target.displayName} (@${target.username})? Tindakan ini tidak dapat dibatalkan.`)) return;
    setFeedback(null);
    setUpdatingRoleUid(target.uid);
    try {
      await deleteUserAccount(target.uid);
      setFeedback({ type: 'ok', text: `Akun ${target.displayName} dihapus.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menghapus akun.' });
    } finally {
      setUpdatingRoleUid(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500">
            Panel Pengelola · {settings.schoolName}
          </div>
          <h1 className="text-xl font-semibold text-slate-900">
            Halaman Admin Sistem Absensi
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('students')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'students'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Data Siswa &amp; Wajah
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'attendance'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Kelola Log Absensi
          </button>
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'settings'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Pengaturan Kamera &amp; Jam
          </button>
          <button
            type="button"
            onClick={() => setSubTab('news')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'news'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Newspaper className="w-3.5 h-3.5" />
            Kelola Berita
          </button>
          <button
            type="button"
            onClick={() => setSubTab('gallery')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'gallery'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Images className="w-3.5 h-3.5" />
            Galeri Kegiatan
          </button>
          <button
            type="button"
            onClick={() => setSubTab('display')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'display'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MonitorPlay className="w-3.5 h-3.5" />
            Konten Layar TV
          </button>
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'users'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Kelola Guru &amp; Role
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* SUBTAB 1: STUDENTS, IMPORT PER KELAS & FACE ENROLLMENT */}
      {subTab === 'students' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-sm text-slate-600">
                Total <strong className="font-mono tabular-nums text-slate-900">{students.length}</strong> siswa ·{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {students.filter((s) => s.faceDescriptor.length === 128).length}
                </strong>{' '}
                wajah terdaftar
              </div>

              {students.length > 0 && (
                <select
                  value={studentClassFilter}
                  onChange={(e) => setStudentClassFilter(e.target.value)}
                  aria-label="Filter siswa berdasarkan kelas"
                  className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-700"
                >
                  {studentClassOptions.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls === 'Semua' ? 'Semua Kelas' : cls}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {students.length === 0 && (
                <button
                  type="button"
                  onClick={handleSeedSample}
                  disabled={seeding}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {seeding && <Loader2 className="w-4 h-4 animate-spin" />}
                  Isi Data Contoh RPL
                </button>
              )}
              <button
                type="button"
                onClick={toggleImportPanel}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  showImportPanel
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                Import Siswa per Kelas
              </button>
              <button
                type="button"
                onClick={openAddStudent}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Tambah Siswa Baru
              </button>
            </div>
          </div>

          {/* IMPORT SISWA PER KELAS PANEL */}
          {showImportPanel && (
            <form
              onSubmit={handleExecuteImport}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-900">
                    Import Siswa Massal per Kelas
                  </h2>
                  <p className="text-xs text-slate-500">
                    Unggah file CSV atau salin-tempel daftar NIS dan Nama langsung dari Excel / Google Sheets untuk dimasukkan ke satu kelas sekaligus.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadCsvTemplate}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Template CSV
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    Pilih File CSV / TXT
                    <input
                      ref={importFileRef}
                      type="file"
                      accept=".csv,.txt,text/csv,text/plain"
                      onChange={handleImportFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Kelas Tujuan
                  </label>
                  <select
                    value={importClassPreset}
                    onChange={(e) => handleSelectImportClass(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  >
                    {CLASS_PRESETS.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                    <option value="__custom__">Kelas Lainnya (Ketik Manual)</option>
                  </select>
                </div>

                {importClassPreset === '__custom__' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Nama Kelas Baru
                    </label>
                    <input
                      type="text"
                      required
                      value={importCustomClass}
                      onChange={(e) => setImportCustomClass(e.target.value)}
                      placeholder="Contoh: XI RPL 3"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>
                )}

                <div
                  className={`space-y-1.5 ${
                    importClassPreset === '__custom__' ? '' : 'lg:col-span-2'
                  }`}
                >
                  <label className="block text-xs font-medium text-slate-700">
                    Kompetensi Keahlian / Jurusan
                  </label>
                  <input
                    type="text"
                    required
                    value={importMajor}
                    onChange={(e) => setImportMajor(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Daftar Siswa (Format per baris: <span className="font-mono">NIS, Nama Lengkap</span> atau tempel 2–3 kolom dari Excel)
                </label>
                <textarea
                  rows={6}
                  value={importRawText}
                  onChange={(e) => setImportRawText(e.target.value)}
                  placeholder={'25261001, Ahmad Fauzan Pratama\n25261002, Siti Nurhaliza Putri\n25261003\tRaka Aditya Ramadhan'}
                  className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              {parsedImportRows.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      Pratinjau Impor Kelas {resolvedImportClass || '—'}
                    </span>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span className="text-emerald-700 font-medium">
                        Siap: {validImportRows.length}
                      </span>
                      <span className="text-slate-500">
                        Dilewati: {parsedImportRows.length - validImportRows.length}
                      </span>
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                          <th className="py-2 px-3">Baris</th>
                          <th className="py-2 px-3">NIS</th>
                          <th className="py-2 px-3">Nama Lengkap</th>
                          <th className="py-2 px-3">Kelas</th>
                          <th className="py-2 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedImportRows.map((row) => (
                          <tr key={`${row.rowNumber}-${row.nis}`}>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                              {row.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-800">
                              {row.nis}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-900">
                              {row.name}
                            </td>
                            <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                              {resolvedImportClass || '—'}
                            </td>
                            <td className="py-2 px-3">
                              {row.status === 'valid' ? (
                                <span className="text-emerald-700 font-medium">
                                  Siap Diimpor
                                </span>
                              ) : (
                                <span className="text-amber-700">
                                  {row.reason}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowImportPanel(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={importingClass || validImportRows.length === 0 || resolvedImportClass.length < 2}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  {importingClass ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  Import {validImportRows.length} Siswa ke {resolvedImportClass || 'Kelas'}
                </button>
              </div>
            </form>
          )}

          {showStudentForm && (
            <form
              onSubmit={handleSaveStudent}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">
                {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa SMKN 13 Bandung'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    NIS
                  </label>
                  <input
                    type="text"
                    required
                    value={formNis}
                    onChange={(e) => setFormNis(e.target.value)}
                    placeholder="Contoh: 24251009"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Nama siswa"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Kelas
                  </label>
                  <input
                    type="text"
                    required
                    list="class-preset-list"
                    value={formClass}
                    onChange={(e) => setFormClass(e.target.value)}
                    placeholder="Contoh: XI RPL 1"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                  <datalist id="class-preset-list">
                    {CLASS_PRESETS.map((cls) => (
                      <option key={cls} value={cls} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Kompetensi Keahlian
                  </label>
                  <input
                    type="text"
                    required
                    value={formMajor}
                    onChange={(e) => setFormMajor(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  Siswa Aktif
                </label>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowStudentForm(false);
                      setEditingStudent(null);
                    }}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingStudent}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    {savingStudent ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    {editingStudent ? 'Simpan Perubahan' : 'Simpan Siswa'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {displayedStudents.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  {students.length === 0
                    ? 'Daftar siswa masih kosong'
                    : `Tidak ada siswa pada filter kelas ${studentClassFilter}`}
                </p>
                <p className="text-xs text-slate-500">
                  Klik "Import Siswa per Kelas", "Tambah Siswa Baru", atau "Isi Data Contoh RPL" untuk mulai mengelola absensi wajah.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Foto</th>
                      <th className="py-3 px-4">NIS</th>
                      <th className="py-3 px-4">Nama Siswa</th>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4">Data Wajah</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {displayedStudents.map((s) => {
                      const angleCount = getEnrolledAngleCount(s);
                      const hasFace = angleCount > 0;
                      return (
                        <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-2.5 px-4">
                            {s.photoDataUrl ? (
                              <img
                                src={s.photoDataUrl}
                                alt={s.name}
                                className="w-9 h-9 rounded-lg object-cover border border-slate-200"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-600">
                                {s.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                            {s.nis}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {s.name}
                            {!s.active && (
                              <span className="ml-2 text-xs text-slate-400">(Nonaktif)</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                            {s.className}
                          </td>
                          <td className="py-2.5 px-4">
                            {hasFace ? (
                              <span
                                className={`text-xs font-medium ${
                                  angleCount === 3 ? 'text-emerald-700' : 'text-blue-700'
                                }`}
                              >
                                Terdaftar ({angleCount}/3 sudut)
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-amber-700">
                                Belum direkam
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEnrollTarget(s)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                              >
                                <ScanFace className="w-3.5 h-3.5" />
                                {hasFace ? 'Perbarui Wajah' : 'Daftarkan Wajah'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditStudent(s)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md transition-colors"
                                aria-label={`Edit ${s.name}`}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(s)}
                                className="p-1.5 text-slate-500 hover:text-red-600 rounded-md transition-colors"
                                aria-label={`Hapus ${s.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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
      )}

      {/* SUBTAB 2: MANAGE ATTENDANCE RECORDS */}
      {subTab === 'attendance' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveManualAttendance}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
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
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Status Kehadiran
                </label>
                <select
                  value={manualStatus}
                  onChange={(e) => setManualStatus(e.target.value as AttendanceStatus)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingManual}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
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

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Riwayat Absensi sejak {getAttendanceWindowStart()} ({attendance.length})
              </h2>
              <button
                type="button"
                onClick={handleMarkAbsent}
                disabled={markingAbsent}
                title="Isi status Alpa untuk siswa aktif yang belum absen pada tanggal di form input manual"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-50 rounded-md whitespace-nowrap"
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
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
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
                        <tr key={rec.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                            {rec.dateKey}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                            {rec.timeStr}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-sky-700 font-medium">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingAttCheckOut}
                                onChange={(e) => setEditingAttCheckOut(e.target.value)}
                                placeholder="HH:MM:SS"
                                maxLength={8}
                                className="w-24 px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                              />
                            ) : (
                              rec.checkOutTimeStr || '—'
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-900">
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
                                className="px-2 py-1 text-xs border border-slate-300 rounded"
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
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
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
                                    className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 rounded hover:bg-blue-800"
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
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded transition-colors whitespace-nowrap"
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
                                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
                                    aria-label="Edit status absensi"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAttendanceRow(rec.id)}
                                    className="p-1.5 text-slate-500 hover:text-red-600 rounded"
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
      )}

      {/* SUBTAB 3: SCHOOL & CAMERA SETTINGS */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-5"
        >
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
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
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer" htmlFor="tv-board-enabled">
                <input
                  id="tv-board-enabled"
                  type="checkbox"
                  checked={tvBoardEnabled}
                  onChange={(e) => setTvBoardEnabled(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="block text-xs font-semibold text-slate-800">Layar TV: Aktifkan Papan Info Penuh (idle tahap 2)</span>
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
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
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
              className="w-full accent-blue-700"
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
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <span className="text-sm text-slate-700">
              Simpan absensi otomatis begitu kamera mengenali wajah siswa
            </span>
          </label>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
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
      )}

      {/* SUBTAB 4: KELOLA BERITA RUNNING TEXT */}
      {subTab === 'news' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveNews}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900">
                  {editingNews ? 'Edit Berita Running Text' : 'Tambah Berita / Pengumuman Baru'}
                </h2>
                <p className="text-xs text-slate-500">
                  Berita yang berstatus Aktif akan langsung muncul di bilah informasi berjalan (running text) bagian bawah aplikasi.
                </p>
              </div>
              {newsItems.length === 0 && !editingNews && (
                <button
                  type="button"
                  onClick={handleSeedSampleNews}
                  disabled={seedingNews}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {seedingNews && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Isi Berita Contoh
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Judul / Label Berita
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={newsTitle}
                  onChange={(e) => setNewsTitle(e.target.value)}
                  placeholder="Contoh: Info Sekolah, Jadwal Ujian, Pengumuman RPL"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Urutan Tampil
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={newsOrder}
                  onChange={(e) => setNewsOrder(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700">
                  Isi Pengumuman Running Text
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {newsContent.length}/240
                </span>
              </div>
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={240}
                value={newsContent}
                onChange={(e) => setNewsContent(e.target.value)}
                placeholder="Tulis informasi berita yang akan berjalan di bagian bawah dashboard..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newsActive}
                  onChange={(e) => setNewsActive(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                Tampilkan di running text
              </label>

              <div className="flex items-center gap-3">
                {editingNews && (
                  <button
                    type="button"
                    onClick={resetNewsForm}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg"
                  >
                    Batal Edit
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingNews}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  {savingNews ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  {editingNews ? 'Simpan Perubahan Berita' : 'Tambah Berita'}
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-4xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Daftar Berita Running Text ({newsItems.length})
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                Aktif: {newsItems.filter((n) => n.active).length}
              </span>
            </div>

            {newsItems.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-800">
                  Belum ada berita kustom tersimpan
                </p>
                <p className="text-xs text-slate-500">
                  Saat ini running text menampilkan informasi default SMKN 13 Bandung. Tambahkan berita di formulir atas untuk menyesuaikan isi berita.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {newsItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          #{item.order}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {item.title}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            item.active ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {item.active ? 'Aktif' : 'Disembunyikan'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {item.content}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleNewsActive(item)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                      >
                        {item.active ? 'Sembunyikan' : 'Tampilkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditNews(item)}
                        className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md transition-colors"
                        aria-label={`Edit berita ${item.title}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteNews(item)}
                        className="p-1.5 text-slate-500 hover:text-red-600 rounded-md transition-colors"
                        aria-label={`Hapus berita ${item.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 5: GALERI FOTO KEGIATAN SEKOLAH */}
      {subTab === 'gallery' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveGallery}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                {editingGallery
                  ? 'Edit Foto Kegiatan Sekolah'
                  : 'Tambah Foto Kegiatan Sekolah'}
              </h2>
              <p className="text-xs text-slate-500">
                Unggah foto dokumentasi kegiatan sekolah (JPG/PNG/WebP). Foto akan dikompresi otomatis dan langsung tampil di bagian Galeri Foto pada Halaman Absen.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Judul Kegiatan
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={galleryTitle}
                  onChange={(e) => setGalleryTitle(e.target.value)}
                  placeholder="Contoh: Upacara Hari Senin, Praktikum Lab Komputer, LKS"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Urutan Tampil
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={galleryOrder}
                  onChange={(e) => setGalleryOrder(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Pilih Foto Kegiatan (Upload dari Komputer/HP)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={galleryFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleGalleryFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => galleryFileRef.current?.click()}
                  disabled={compressingPhoto}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {compressingPhoto ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  {compressingPhoto ? 'Mengompresi Foto...' : 'Pilih File Foto'}
                </button>
                <span className="text-xs text-slate-500">
                  atau tempel URL gambar di bawah ini
                </span>
              </div>

              <input
                type="text"
                value={galleryImageUrl.startsWith('data:') ? '' : galleryImageUrl}
                onChange={(e) => setGalleryImageUrl(e.target.value)}
                placeholder={
                  galleryImageUrl.startsWith('data:')
                    ? 'Foto terunggah siap disimpan (klik Pilih File Foto untuk mengganti)'
                    : 'https://contoh.sch.id/foto-kegiatan.jpg'
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />

              {galleryImageUrl && (
                <div className="mt-2 flex items-start gap-4 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <img
                    src={galleryImageUrl}
                    alt="Pratinjau foto kegiatan"
                    className="w-36 h-24 object-cover rounded-md border border-slate-200 bg-white shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="space-y-1 text-xs text-slate-600 min-w-0">
                    <div className="font-medium text-slate-800">
                      Pratinjau Foto Kegiatan
                    </div>
                    <div>
                      Ukuran data:{' '}
                      <span className="font-mono tabular-nums">
                        {Math.round(galleryImageUrl.length / 1024)} KB
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setGalleryImageUrl('');
                        if (galleryFileRef.current) galleryFileRef.current.value = '';
                      }}
                      className="text-red-600 hover:underline font-medium"
                    >
                      Hapus pilihan foto
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700">
                  Keterangan Singkat (Opsional)
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {galleryCaption.length}/200
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={200}
                value={galleryCaption}
                onChange={(e) => setGalleryCaption(e.target.value)}
                placeholder="Contoh: Kegiatan pembinaan karakter dan kedisiplinan siswa SMKN 13 Bandung."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={galleryActive}
                  onChange={(e) => setGalleryActive(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                Tampilkan di halaman absen
              </label>

              <div className="flex items-center gap-3">
                {editingGallery && (
                  <button
                    type="button"
                    onClick={resetGalleryForm}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg"
                  >
                    Batal Edit
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingGallery || compressingPhoto}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  {savingGallery ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  {editingGallery ? 'Simpan Perubahan Foto' : 'Simpan ke Galeri'}
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Daftar Foto Galeri Kegiatan ({galleryPhotos.length})
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                Tampil: {galleryPhotos.filter((g) => g.active).length}
              </span>
            </div>

            {galleryPhotos.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-800">
                  Belum ada foto kegiatan tersimpan
                </p>
                <p className="text-xs text-slate-500">
                  Unggah foto kegiatan sekolah melalui formulir di atas agar muncul di galeri halaman absen.
                </p>
              </div>
            ) : (
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {galleryPhotos.map((item) => (
                  <div
                    key={item.id}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 flex flex-col"
                  >
                    <div className="aspect-[16/10] bg-slate-200 overflow-hidden relative">
                      <img
                        src={item.imageDataUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <span
                        className={`absolute top-2.5 left-2.5 px-2 py-0.5 text-[11px] font-medium rounded-md ${
                          item.active
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800/80 text-white'
                        }`}
                      >
                        {item.active ? 'Ditampilkan' : 'Disembunyikan'}
                      </span>
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 text-[11px] font-mono tabular-nums bg-slate-900/75 text-white rounded-md">
                        #{item.order}
                      </span>
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {item.title}
                        </h3>
                        {item.caption && (
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {item.caption}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                        <button
                          type="button"
                          onClick={() => handleToggleGalleryActive(item)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                        >
                          {item.active ? 'Sembunyikan' : 'Tampilkan'}
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditGallery(item)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md transition-colors"
                            aria-label={`Edit foto ${item.title}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGallery(item)}
                            className="p-1.5 text-slate-500 hover:text-red-600 rounded-md transition-colors"
                            aria-label={`Hapus foto ${item.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 6: MANAGE GURU ACCESS & USER ROLES */}
      {subTab === 'display' && <AdminDisplayContent items={displayItems} />}

      {subTab === 'users' && (
        <div className="space-y-6">
          {/* Create Guru Username & Password Account */}
          <form
            onSubmit={handleCreateGuruAccount}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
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
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                    className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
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

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-3xl">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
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
                className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
              <button
                type="submit"
                disabled={savingTeachers || authorizedTeachers.length >= MAX_TEACHERS}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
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
              <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                Belum ada akun Guru yang terdaftar. Gunakan formulir "Buat Akun Guru Baru" di atas untuk membuat akun Guru pertama.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {authorizedTeachers.map((email) => (
                  <div
                    key={email}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md transition-colors whitespace-nowrap shrink-0"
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
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-3xl">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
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
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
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
                          <tr key={u.uid} className="hover:bg-slate-50">
                            <td className="py-3 px-4 font-medium text-slate-900">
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
                                  isTargetAdmin ? 'text-blue-700' : 'text-emerald-700'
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
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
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
                                className="ml-2 inline-flex items-center px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md whitespace-nowrap"
                              >
                                Reset Password
                              </button>
                              {!isSelf && (
                                <button
                                  type="button"
                                  disabled={updatingRoleUid === u.uid}
                                  onClick={() => handleDeleteUser(u)}
                                  className="ml-2 inline-flex items-center px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-50 rounded-md whitespace-nowrap"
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
