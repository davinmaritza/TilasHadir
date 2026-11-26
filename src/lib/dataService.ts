/**
 * Lapisan data (pengganti firestoreService). Nama fungsi dipertahankan supaya komponen UI
 * tidak banyak berubah, tetapi semua data kini lewat REST API + realtime SSE ke PostgreSQL.
 */
import { api, subscribeTopic, type ChangeEvent, type Topic } from './api';
import { usernameToAuthEmail } from './auth';
import type {
  AttendanceMethod,
  AttendanceRecord,
  AttendanceScanMode,
  AttendanceStatus,
  DisplayItem,
  DisplayKind,
  DisplayStatus,
  GalleryPhoto,
  NewsItem,
  SchoolSettings,
  SessionUser,
  Student,
  UserProfile,
  UserRole,
} from '../types/attendance';

export type Unsubscribe = () => void;

// ---------------------------------------------------------------- waktu (zona sekolah)
export const SCHOOL_TZ = 'Asia/Jakarta';
const dtf = new Intl.DateTimeFormat('en-CA', {
  timeZone: SCHOOL_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
function parts(date: Date) {
  return Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]));
}
export function getLocalDateKey(date: Date = new Date()): string {
  const p = parts(date);
  return `${p.year}-${p.month}-${p.day}`;
}
export function getLocalTimeStr(date: Date = new Date()): string {
  const p = parts(date);
  return `${p.hour}:${p.minute}:${p.second}`;
}
export function addDaysToKey(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isUserBootstrappedAdmin(user: SessionUser | null): boolean {
  return Boolean(user?.isSuperAdmin);
}

export function normalizeTeacherEmails(emails?: string[]): string[] {
  if (!Array.isArray(emails)) return [];
  const unique = new Set<string>();
  for (const raw of emails) {
    const clean = usernameToAuthEmail(String(raw || '')).trim().toLowerCase().slice(0, 120);
    if (clean.length >= 5 && clean.includes('@')) unique.add(clean);
  }
  return Array.from(unique);
}

// ---------------------------------------------------------------- store realtime generik
type Item = { id: string };
interface Store<T extends Item> {
  subscribe(onData: (items: T[]) => void, onError: (err: Error) => void): Unsubscribe;
  reload(): Promise<void>;
  apply(evt: ChangeEvent): void;
  get(): T[] | null;
}

function createStore<T extends Item>(cfg: {
  topic: Topic;
  fetchAll: () => Promise<T[]>;
  sort: (a: T, b: T) => number;
  map?: (raw: unknown) => T;
}): Store<T> {
  let items: Map<string, T> | null = null;
  let inflight: Promise<void> | null = null;
  let pendingReload = false;
  const listeners = new Set<{ onData: (items: T[]) => void; onError: (err: Error) => void }>();
  let unsubTopic: Unsubscribe | null = null;
  let emitScheduled = false;

  const snapshot = () => (items ? Array.from(items.values()).sort(cfg.sort) : []);
  // Gabungkan banyak event dalam satu frame (mis. 30 siswa absen bersamaan)
  const emit = () => {
    if (emitScheduled) return;
    emitScheduled = true;
    queueMicrotask(() => {
      emitScheduled = false;
      const list = snapshot();
      listeners.forEach((l) => l.onData(list));
    });
  };

  const reload = async (): Promise<void> => {
    if (inflight) {
      pendingReload = true;
      return inflight;
    }
    inflight = (async () => {
      try {
        const list = await cfg.fetchAll();
        items = new Map(list.map((x) => [x.id, x]));
        emit();
      } catch (err) {
        listeners.forEach((l) => l.onError(err as Error));
      } finally {
        inflight = null;
        if (pendingReload) {
          pendingReload = false;
          void reload();
        }
      }
    })();
    return inflight;
  };

  // Debounce reload massal (mis. impor 500 siswa)
  let reloadTimer: number | null = null;
  const scheduleReload = () => {
    if (reloadTimer !== null) return;
    reloadTimer = window.setTimeout(() => {
      reloadTimer = null;
      void reload();
    }, 300);
  };

  const apply = (evt: ChangeEvent) => {
    if (evt.op === 'reload' || !items) return scheduleReload();
    if (evt.op === 'delete' && evt.id) {
      items.delete(evt.id);
      emit();
    } else if (evt.op === 'upsert' && evt.data) {
      const item = cfg.map ? cfg.map(evt.data) : (evt.data as T);
      items.set(item.id, item);
      emit();
    }
  };

  return {
    subscribe(onData, onError) {
      const l = { onData, onError };
      listeners.add(l);
      if (!unsubTopic) unsubTopic = subscribeTopic(cfg.topic, apply);
      if (items) onData(snapshot());
      else void reload();
      return () => {
        listeners.delete(l);
        if (listeners.size === 0) {
          unsubTopic?.();
          unsubTopic = null;
          items = null;
        }
      };
    },
    reload,
    apply,
    get: () => (items ? snapshot() : null),
  };
}

// ---------------------------------------------------------------- siswa
/** Server mengirim vektor wajah sebagai base64 Float32 -> ubah ke number[] */
function decodeDescriptor(v: unknown): number[] {
  if (Array.isArray(v)) return v as number[];
  if (typeof v !== 'string' || v.length === 0) return [];
  const bin = atob(v);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return Array.from(new Float32Array(bytes.buffer));
}
function mapStudent(raw: unknown): Student {
  const r = raw as Record<string, unknown>;
  return {
    ...(r as unknown as Student),
    faceDescriptor: decodeDescriptor(r.faceDescriptor),
    faceDescriptorRight: decodeDescriptor(r.faceDescriptorRight),
    faceDescriptorLeft: decodeDescriptor(r.faceDescriptorLeft),
  };
}

const studentStore = createStore<Student>({
  topic: 'students',
  fetchAll: async () => (await api<unknown[]>('GET', '/students')).map(mapStudent),
  sort: (a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name),
  map: mapStudent,
});

export function subscribeStudents(
  _user: SessionUser,
  onData: (students: Student[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return studentStore.subscribe(onData, onError);
}

interface StudentPayload {
  nis: string;
  name: string;
  className: string;
  major: string;
  active: boolean;
}

export async function createStudent(_ownerId: string, payload: StudentPayload & Record<string, unknown>): Promise<string> {
  const r = await api<{ id: string }>('POST', '/students', payload);
  studentStore.apply({ topic: 'students', op: 'upsert', data: r });
  return r.id;
}

export async function importStudentsBatch(
  _ownerId: string,
  items: Array<{ nis: string; name: string; className: string; major: string }>,
  _authorizedTeacherEmails?: string[]
): Promise<number> {
  if (items.length === 0) return 0;
  const r = await api<{ inserted: number }>('POST', '/students/import', { items }, { timeoutMs: 120_000 });
  void studentStore.reload();
  return r.inserted;
}

export async function updateStudentProfile(studentId: string, payload: StudentPayload): Promise<void> {
  const r = await api('PUT', `/students/${studentId}`, payload);
  studentStore.apply({ topic: 'students', op: 'upsert', data: r });
}

export async function enrollStudentFace(
  studentId: string,
  payload: { frontDescriptor: number[]; photoDataUrl: string; rightDescriptor?: number[]; leftDescriptor?: number[] }
): Promise<void> {
  if (payload.frontDescriptor.length !== 128) throw new Error('Vektor wajah tampak depan harus tepat 128 dimensi.');
  const clean = (v?: number[]) => (Array.isArray(v) && v.length === 128 ? v.map((x) => Number(x.toFixed(6))) : []);
  const r = await api('PUT', `/students/${studentId}/face`, {
    frontDescriptor: clean(payload.frontDescriptor),
    rightDescriptor: clean(payload.rightDescriptor),
    leftDescriptor: clean(payload.leftDescriptor),
    photoDataUrl: payload.photoDataUrl,
  });
  studentStore.apply({ topic: 'students', op: 'upsert', data: r });
}

export async function clearStudentFace(studentId: string): Promise<void> {
  const r = await api('DELETE', `/students/${studentId}/face`);
  studentStore.apply({ topic: 'students', op: 'upsert', data: r });
}

export async function deleteStudentById(studentId: string): Promise<void> {
  await api('DELETE', `/students/${studentId}`);
  studentStore.apply({ topic: 'students', op: 'delete', id: studentId });
}

export async function seedSampleRplStudents(_ownerId: string, _emails?: string[]): Promise<number> {
  const r = await api<{ inserted: number }>('POST', '/students/seed-sample');
  void studentStore.reload();
  return r.inserted;
}

// ---------------------------------------------------------------- absensi
// Hanya memuat jendela tanggal tertentu (default 62 hari) supaya ringan walau data bertahun-tahun.
const DEFAULT_WINDOW_DAYS = 62;
let attendanceFrom = addDaysToKey(getLocalDateKey(), -(DEFAULT_WINDOW_DAYS - 1));

const attendanceStore = createStore<AttendanceRecord>({
  topic: 'attendance',
  fetchAll: async () => {
    const r = await api<{ records: AttendanceRecord[] }>('GET', `/attendance?from=${attendanceFrom}&to=${getLocalDateKey()}`);
    return r.records;
  },
  sort: (a, b) => (a.dateKey !== b.dateKey ? b.dateKey.localeCompare(a.dateKey) : b.timeStr.localeCompare(a.timeStr)),
});

export function getAttendanceWindowStart(): string {
  return attendanceFrom;
}

/** Perluas jendela data absensi bila user memilih tanggal yang lebih lama. */
export async function ensureAttendanceFrom(dateKey: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey >= attendanceFrom) return;
  const today = getLocalDateKey();
  const minAllowed = addDaysToKey(today, -399);
  attendanceFrom = dateKey < minAllowed ? minAllowed : dateKey;
  await attendanceStore.reload();
}

export function subscribeAttendance(
  _user: SessionUser,
  onData: (records: AttendanceRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return attendanceStore.subscribe(onData, onError);
}

/**
 * Catat absen dari kamera. Jam, tanggal & status (Hadir/Terlambat) ditentukan SERVER,
 * dan vektor wajah diverifikasi ulang di server.
 */
export async function recordFaceAttendance(params: {
  student: Student;
  method: AttendanceMethod;
  confidence: number;
  descriptor: Float32Array | number[];
  settings: SchoolSettings;
  todayRecordsMap: Map<string, AttendanceRecord>;
  scanMode: AttendanceScanMode;
  notes?: string;
}): Promise<{
  created: boolean;
  alreadyRecorded: boolean;
  mode: AttendanceScanMode;
  record: Omit<AttendanceRecord, 'createdAt' | 'updatedAt'>;
}> {
  // Cek cepat di memori untuk menghindari request yang tidak perlu
  const existing = params.todayRecordsMap.get(params.student.id);
  if (existing) {
    if (params.scanMode === 'check_in' && existing.timeStr) {
      return { created: false, alreadyRecorded: true, mode: 'check_in', record: existing };
    }
    if (params.scanMode === 'check_out' && existing.checkOutTimeStr) {
      return { created: false, alreadyRecorded: true, mode: 'check_out', record: existing };
    }
  }
  const r = await api<{ created: boolean; alreadyRecorded: boolean; mode: AttendanceScanMode; record: AttendanceRecord }>(
    'POST',
    '/attendance/scan',
    {
      studentId: params.student.id,
      method: params.method,
      mode: params.scanMode,
      descriptor: Array.from(params.descriptor, (x) => Number(x.toFixed(6))),
    },
    { timeoutMs: 15_000 }
  );
  attendanceStore.apply({ topic: 'attendance', op: 'upsert', data: r.record });
  return r;
}

export async function recordManualCheckOut(attendanceId: string, checkOutTimeStr?: string): Promise<void> {
  const r = await api('POST', `/attendance/${attendanceId}/checkout`, { checkOutTimeStr });
  attendanceStore.apply({ topic: 'attendance', op: 'upsert', data: r });
}

export async function saveManualAttendance(params: {
  student: Student;
  dateKey: string;
  timeStr: string;
  checkOutTimeStr?: string;
  status: AttendanceStatus;
  notes: string;
}): Promise<void> {
  const r = await api('POST', '/attendance/manual', {
    studentId: params.student.id,
    dateKey: params.dateKey,
    timeStr: params.timeStr,
    checkOutTimeStr: params.checkOutTimeStr || '',
    status: params.status,
    notes: params.notes,
  });
  attendanceStore.apply({ topic: 'attendance', op: 'upsert', data: r });
}

export async function updateAttendanceStatus(
  attendanceId: string,
  status: AttendanceStatus,
  notes: string,
  checkOutTimeStr?: string
): Promise<void> {
  const r = await api('PATCH', `/attendance/${attendanceId}`, { status, notes, checkOutTimeStr });
  attendanceStore.apply({ topic: 'attendance', op: 'upsert', data: r });
}

export async function deleteAttendanceRecord(attendanceId: string): Promise<void> {
  await api('DELETE', `/attendance/${attendanceId}`);
  attendanceStore.apply({ topic: 'attendance', op: 'delete', id: attendanceId });
}

/** Tandai Alpa semua siswa aktif yang belum punya catatan pada tanggal tsb. */
export async function markAbsentStudents(dateKey: string, className?: string): Promise<number> {
  const r = await api<{ count: number }>('POST', '/attendance/mark-absent', { dateKey, className });
  void attendanceStore.reload();
  return r.count;
}

export type ReportType = 'daily' | 'monthly' | 'period';
export type ReportFormat = 'xlsx' | 'pdf' | 'csv';
export function reportExportUrl(params: {
  type: ReportType;
  format: ReportFormat;
  date?: string;
  month?: string;
  from?: string;
  to?: string;
  className?: string;
  principal?: string;
  principalNip?: string;
  homeroom?: string;
  homeroomNip?: string;
}): string {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) q.set(k, String(v));
  });
  return `/api/reports/export?${q.toString()}`;
}

export function monthlyReportUrl(month: string, className?: string): string {
  const q = new URLSearchParams({ month });
  if (className && className !== 'Semua') q.set('className', className);
  return `/api/reports/monthly.csv?${q.toString()}`;
}

// ---------------------------------------------------------------- pengaturan
let settingsCache: SchoolSettings | null = null;
const settingsListeners = new Set<(s: SchoolSettings | null) => void>();
let settingsTopicUnsub: Unsubscribe | null = null;

async function reloadSettings(onError?: (e: Error) => void) {
  try {
    settingsCache = await api<SchoolSettings>('GET', '/settings');
    settingsListeners.forEach((l) => l(settingsCache));
  } catch (err) {
    onError?.(err as Error);
  }
}

export function subscribeSettings(
  _user: SessionUser,
  onData: (settings: SchoolSettings | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  settingsListeners.add(onData);
  if (!settingsTopicUnsub) {
    settingsTopicUnsub = subscribeTopic('settings', (evt) => {
      if (evt.op === 'upsert' && evt.data) {
        settingsCache = evt.data as SchoolSettings;
        settingsListeners.forEach((l) => l(settingsCache));
      } else {
        void reloadSettings();
      }
    });
  }
  if (settingsCache) onData(settingsCache);
  void reloadSettings(onError);
  return () => {
    settingsListeners.delete(onData);
    if (settingsListeners.size === 0) {
      settingsTopicUnsub?.();
      settingsTopicUnsub = null;
      settingsCache = null;
    }
  };
}

export async function updateSchoolSettings(
  _settingId: string,
  payload: {
    schoolName: string;
    department: string;
    entryTime: string;
    lateCutoffTime: string;
    exitTime: string;
    tvBoardStart?: string;
    tvBoardTheme?: 'light' | 'blue';
    tvBoardEnabled?: boolean;
    faceThreshold: number;
    autoSaveEnabled: boolean;
  }
): Promise<void> {
  settingsCache = await api<SchoolSettings>('PUT', '/settings', payload);
  settingsListeners.forEach((l) => l(settingsCache));
}

// ---------------------------------------------------------------- berita
const newsStore = createStore<NewsItem>({
  topic: 'news',
  fetchAll: () => api<NewsItem[]>('GET', '/news'),
  sort: (a, b) => a.order - b.order || a.title.localeCompare(b.title),
});

export function subscribeNews(_user: SessionUser, onData: (items: NewsItem[]) => void, onError: (err: Error) => void) {
  return newsStore.subscribe(onData, onError);
}

type NewsPayload = { title: string; content: string; active: boolean; order: number };
export async function createNewsItem(_ownerId: string, payload: NewsPayload & Record<string, unknown>): Promise<string> {
  const r = await api<NewsItem>('POST', '/news', payload);
  newsStore.apply({ topic: 'news', op: 'upsert', data: r });
  return r.id;
}
export async function updateNewsItem(newsId: string, payload: NewsPayload): Promise<void> {
  const r = await api<NewsItem>('PUT', `/news/${newsId}`, payload);
  newsStore.apply({ topic: 'news', op: 'upsert', data: r });
}
export async function deleteNewsItem(newsId: string): Promise<void> {
  await api('DELETE', `/news/${newsId}`);
  newsStore.apply({ topic: 'news', op: 'delete', id: newsId });
}
export async function seedSampleNews(_ownerId: string, _emails?: string[]): Promise<number> {
  const r = await api<{ count: number }>('POST', '/news/seed-sample');
  void newsStore.reload();
  return r.count;
}

// ---------------------------------------------------------------- galeri
const galleryStore = createStore<GalleryPhoto>({
  topic: 'gallery',
  fetchAll: () => api<GalleryPhoto[]>('GET', '/gallery'),
  sort: (a, b) => a.order - b.order || a.title.localeCompare(b.title),
});

export function subscribeGallery(_user: SessionUser, onData: (items: GalleryPhoto[]) => void, onError: (err: Error) => void) {
  return galleryStore.subscribe(onData, onError);
}

type GalleryPayload = { title: string; caption: string; imageDataUrl: string; active: boolean; order: number };
export async function createGalleryPhoto(_ownerId: string, payload: GalleryPayload & Record<string, unknown>): Promise<string> {
  const r = await api<GalleryPhoto>('POST', '/gallery', payload, { timeoutMs: 60_000 });
  galleryStore.apply({ topic: 'gallery', op: 'upsert', data: r });
  return r.id;
}
export async function updateGalleryPhoto(galleryId: string, payload: GalleryPayload): Promise<void> {
  const r = await api<GalleryPhoto>('PUT', `/gallery/${galleryId}`, payload, { timeoutMs: 60_000 });
  galleryStore.apply({ topic: 'gallery', op: 'upsert', data: r });
}
export async function deleteGalleryPhoto(galleryId: string): Promise<void> {
  await api('DELETE', `/gallery/${galleryId}`);
  galleryStore.apply({ topic: 'gallery', op: 'delete', id: galleryId });
}

// ---------------------------------------------------------------- konten Layar TV
const displayStore = createStore<DisplayItem>({
  topic: 'display',
  fetchAll: () => api<DisplayItem[]>('GET', '/display'),
  sort: (a, b) =>
    a.kind.localeCompare(b.kind) ||
    (a.dayOfWeek ?? 0) - (b.dayOfWeek ?? 0) ||
    a.startTime.localeCompare(b.startTime) ||
    a.eventDate.localeCompare(b.eventDate) ||
    a.order - b.order ||
    a.title.localeCompare(b.title),
});

export function subscribeDisplay(onData: (items: DisplayItem[]) => void, onError: (err: Error) => void): Unsubscribe {
  return displayStore.subscribe(onData, onError);
}

export type DisplayPayload = {
  kind: DisplayKind;
  title: string;
  body?: string;
  /** data:... = gambar baru, '' = hapus gambar, URL lama = tidak diubah */
  imageDataUrl?: string;
  eventDate?: string;
  dayOfWeek?: number | null;
  startTime?: string;
  endTime?: string;
  status?: DisplayStatus;
  active: boolean;
  order: number;
};
export async function createDisplayItem(payload: DisplayPayload): Promise<string> {
  const r = await api<DisplayItem>('POST', '/display', payload, { timeoutMs: 60_000 });
  displayStore.apply({ topic: 'display', op: 'upsert', data: r });
  return r.id;
}
export async function updateDisplayItem(id: string, payload: DisplayPayload): Promise<void> {
  const r = await api<DisplayItem>('PUT', `/display/${id}`, payload, { timeoutMs: 60_000 });
  displayStore.apply({ topic: 'display', op: 'upsert', data: r });
}
export async function deleteDisplayItem(id: string): Promise<void> {
  await api('DELETE', `/display/${id}`);
  displayStore.apply({ topic: 'display', op: 'delete', id });
}

// ---------------------------------------------------------------- akun & guru
const usersStore = createStore<UserProfile & { id: string }>({
  topic: 'users',
  fetchAll: async () => (await api<UserProfile[]>('GET', '/users')).map((u) => ({ ...u, id: u.uid })),
  sort: (a, b) => Number(b.isSuperAdmin) - Number(a.isSuperAdmin) || a.displayName.localeCompare(b.displayName),
});

export function subscribeAllUsers(onData: (users: UserProfile[]) => void, onError: (err: Error) => void): Unsubscribe {
  return usersStore.subscribe(onData, onError);
}

export async function updateUserRole(targetUser: UserProfile, nextRole: UserRole, _adminUid?: string): Promise<void> {
  await api('PATCH', `/users/${targetUser.uid}/role`, { role: nextRole });
  void usersStore.reload();
}

export async function resetUserPassword(uid: string, password: string): Promise<void> {
  await api('POST', `/users/${uid}/reset-password`, { password });
}

export async function deleteUserAccount(uid: string): Promise<void> {
  await api('DELETE', `/users/${uid}`);
  void usersStore.reload();
}

/** Atur daftar Guru yang diizinkan login. Guru di luar daftar dinonaktifkan. */
export async function syncAuthorizedTeacherEmails(params: { emails: string[] } & Record<string, unknown>): Promise<string[]> {
  const r = await api<{ emails: string[] }>('PUT', '/teachers/authorized', { emails: normalizeTeacherEmails(params.emails) });
  void reloadSettings();
  return r.emails;
}
