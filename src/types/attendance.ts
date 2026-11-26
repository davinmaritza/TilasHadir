/** Timestamp ISO-8601 dari server. */
export type Timestamp = string;

export type AttendanceStatus = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit' | 'Alpa';
export type AttendanceMethod = 'face_webcam' | 'face_photo' | 'manual_admin';
export type AttendanceScanMode = 'check_in' | 'check_out';
export type NavTab = 'kiosk' | 'tv' | 'dashboard' | 'admin';
export type UserRole = 'teacher' | 'admin';
export type FaceAngleKey = 'front' | 'right' | 'left';

export interface Student {
  id: string;
  nis: string;
  name: string;
  className: string;
  major: string;
  active: boolean;
  faceDescriptor: number[];
  faceDescriptorRight?: number[];
  faceDescriptorLeft?: number[];
  photoDataUrl: string;
  ownerId: string;
  authorizedTeacherEmails?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  nis: string;
  studentName: string;
  className: string;
  dateKey: string;
  timeStr: string;
  checkOutTimeStr: string;
  checkOutMethod: '' | AttendanceMethod;
  checkOutConfidence: number;
  status: AttendanceStatus;
  method: AttendanceMethod;
  confidence: number;
  notes: string;
  ownerId: string;
  authorizedTeacherEmails?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SchoolSettings {
  id: string;
  schoolName: string;
  department: string;
  entryTime: string;
  lateCutoffTime: string;
  exitTime: string;
  /** HH:MM; '' = mati. Mulai jam ini (s/d jam pulang) Layar TV menampilkan papan info penuh. */
  tvBoardStart?: string;
  /** Tema papan info Layar TV. */
  tvBoardTheme?: 'light' | 'blue';
  /** Idle tahap 2 (papan info penuh) aktif? */
  tvBoardEnabled?: boolean;
  faceThreshold: number;
  autoSaveEnabled: boolean;
  ownerId: string;
  authorizedTeacherEmails?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NewsItem {
  id: string;
  title: string;
  content: string;
  active: boolean;
  order: number;
  ownerId: string;
  authorizedTeacherEmails?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GalleryPhoto {
  id: string;
  title: string;
  caption: string;
  imageDataUrl: string;
  active: boolean;
  order: number;
  ownerId: string;
  authorizedTeacherEmails?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type DisplayKind = 'schedule' | 'agenda' | 'achievement' | 'sponsor' | 'artwork';
export type DisplayStatus = 'pending' | 'approved' | 'rejected';

/** Konten papan info Layar TV (jadwal, agenda, prestasi, sponsor, karya siswa). */
export interface DisplayItem {
  id: string;
  kind: DisplayKind;
  title: string;
  body: string;
  imageUrl: string;
  /** YYYY-MM-DD (agenda/prestasi) */
  eventDate: string;
  /** 1=Senin .. 7=Minggu (jadwal) */
  dayOfWeek: number | null;
  /** HH:MM */
  startTime: string;
  endTime: string;
  status: DisplayStatus;
  source: 'admin' | 'qr';
  submitterName: string;
  submitterClass: string;
  active: boolean;
  order: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  username?: string;
  email?: string;
  displayName: string;
  role: UserRole;
  active?: boolean;
  isSuperAdmin?: boolean;
  lastLoginAt?: string | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** User yang sedang login (pengganti firebase/auth User). */
export interface SessionUser {
  uid: string;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  isSuperAdmin: boolean;
}
