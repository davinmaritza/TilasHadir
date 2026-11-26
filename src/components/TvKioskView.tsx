import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FlaskConical,
  Images,
  Loader2,
  LogIn,
  LogOut,
  Maximize,
  MonitorPlay,
  ScanFace,
  UserCheck,
  X,
} from 'lucide-react';
import {
  detectAllFacesInFrame,
  findBestStudentMatch,
  loadFaceModels,
  type FaceBox,
} from '../lib/faceRecognition';
import { getLocalDateKey, recordFaceAttendance, updateSchoolSettings } from '../lib/dataService';
import {
  CardSlots,
  computeStage,
  createAppearanceGate,
  inBoardWindow,
  viewKeyOf,
  cardDuration,
  type TvOverride,
} from '../lib/tvKioskLogic';
import type {
  AttendanceRecord,
  AttendanceScanMode,
  DisplayItem,
  GalleryPhoto,
  NewsItem,
  SchoolSettings,
  Student,
} from '../types/attendance';
import { TelkomselByuLogo } from './TelkomselByuLogo';
import { TvInfoBoard } from './TvInfoBoard';
import emblemUrl from '../assets/images/smkn13_logo.jpg';
import bannerUrl from '../assets/images/rpl_lab_banner_1794751054812.jpg';
import './tvKiosk.css';

const GALLERY_SLIDE_MS = 6000;

interface TvKioskViewProps {
  students: Student[];
  attendance: AttendanceRecord[];
  settings: SchoolSettings;
  galleryPhotos: GalleryPhoto[];
  newsItems: NewsItem[];
  displayItems: DisplayItem[];
  isAdminUser?: boolean;
  scanMode: AttendanceScanMode;
  onChangeScanMode: (mode: AttendanceScanMode) => void;
  onExit: () => void;
}

interface TvEvent {
  key: number;
  studentName: string;
  nis: string;
  className: string;
  photoUrl: string;
  captureUrl: string;
  timeStr: string;
  status: 'Hadir' | 'Terlambat';
  confidence: number;
  alreadyRecorded: boolean;
  mode: AttendanceScanMode;
  simulated?: boolean;
}

/** Potong area wajah dari video (dengan sedikit ruang) untuk foto bukti. */
function captureFace(video: HTMLVideoElement, box: FaceBox): string {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return '';
  const size = Math.max(box.width, box.height) * 1.6;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2 - box.height * 0.05;
  const sx = Math.max(0, Math.min(vw - size, cx - size / 2));
  const sy = Math.max(0, Math.min(vh - size, cy - size / 2));
  const s = Math.min(size, vw, vh);
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(video, sx, sy, s, s, 0, 0, 360, 360);
  return canvas.toDataURL('image/jpeg', 0.8);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

function jakartaHM(d: Date): string {
  return d
    .toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false })
    .replace(/^24/, '00');
}

function useJakartaClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const tz = { timeZone: 'Asia/Jakarta' } as const;
  return {
    now,
    time: now
      .toLocaleTimeString('id-ID', { ...tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      .replace(/\./g, ':'),
    date: now.toLocaleDateString('id-ID', { ...tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  };
}

const toneOf = (e: TvEvent) => (e.mode === 'check_out' ? 'out' : e.status === 'Terlambat' ? 'late' : 'ok');
const statusText = (e: TvEvent) =>
  e.mode === 'check_out' ? 'Absen Pulang' : `Absen Masuk · ${e.status === 'Terlambat' ? 'Terlambat' : 'Tepat waktu'}`;

function Pic({ url, name, label }: { url: string; name: string; label?: string }) {
  return (
    <div className="tvk-pic">
      {url ? <img src={url} alt="" /> : <div className="tvk-initials">{initials(name)}</div>}
      {label && <em>{label}</em>}
    </div>
  );
}

/** Kartu besar (1 siswa). */
function BigCard({ e, remaining }: { e: TvEvent; remaining: number }) {
  return (
    <div className="tvk-body tvk-pop" data-tone={toneOf(e)} key={e.key}>
      <span className="tvk-chip">
        <CheckCircle2 /> {e.alreadyRecorded ? 'Sudah tercatat' : 'Absen terekam'}
        {e.simulated && <i className="tvk-sim">SIMULASI</i>}
      </span>
      <div className="tvk-pics">
        <Pic url={e.captureUrl} name={e.studentName} label="Tangkapan kamera" />
        <Pic url={e.photoUrl} name={e.studentName} label="Foto terdaftar" />
        <span className="tvk-badge">{statusText(e)}</span>
      </div>
      <h2 className="tvk-name">{e.studentName}</h2>
      <div className="tvk-meta">
        NIS {e.nis} · <b>{e.className}</b>
      </div>
      <div className="tvk-row">
        <div>
          <small>{e.mode === 'check_out' ? 'Jam pulang' : 'Jam masuk'}</small>
          <b>{e.timeStr}</b>
        </div>
        <div className="r">
          <small>Kembali dalam</small>
          <b>{remaining}d</b>
        </div>
      </div>
    </div>
  );
}

/** Kartu ringkas untuk grid saat banyak siswa sekaligus. */
function MiniCard({ e }: { e: TvEvent }) {
  return (
    <div className="tvk-mini tvk-pop" data-tone={toneOf(e)}>
      <div className="tvk-mini-pics">
        <Pic url={e.captureUrl} name={e.studentName} />
        <Pic url={e.photoUrl} name={e.studentName} />
      </div>
      <div className="tvk-mini-txt">
        <b>{e.studentName}</b>
        <span>{e.className}</span>
        <span className="tvk-mini-st">
          <CheckCircle2 /> {e.alreadyRecorded ? 'Sudah tercatat' : e.status === 'Terlambat' && e.mode === 'check_in' ? 'Terlambat' : 'Terekam'} ·{' '}
          {e.timeStr.slice(0, 5)}
        </span>
      </div>
    </div>
  );
}

/** Buat "foto tangkapan kamera" dummy dari foto siswa untuk mode simulasi. */
async function makeSimCapture(url: string): Promise<string> {
  if (!url) return '';
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    return url;
  }
  const S = 360;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  if (!ctx) return url;
  const z = 1.12 + Math.random() * 0.1;
  const ox = (Math.random() - 0.5) * 30;
  const oy = (Math.random() - 0.5) * 20;
  ctx.filter = 'brightness(0.93) contrast(1.08) saturate(0.85)';
  ctx.drawImage(img, (S - S * z) / 2 + ox, (S - S * z) / 2 + oy, S * z, S * z);
  ctx.filter = 'none';
  // kotak wajah ala kamera
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 4;
  const b = { x: 92 + ox, y: 62 + oy, w: 176, h: 200 };
  const k = 28;
  ([[b.x, b.y, 1, 1], [b.x + b.w, b.y, -1, 1], [b.x, b.y + b.h, 1, -1], [b.x + b.w, b.y + b.h, -1, -1]] as const).forEach(([x, y, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(x + dx * k, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * k);
    ctx.stroke();
  });
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, S - 30, S, 30);
  ctx.fillStyle = '#fff';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  const t = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour12: false });
  ctx.fillText(`CAM-01  ${t}  SIMULASI`, 10, S - 10);
  return c.toDataURL('image/jpeg', 0.82);
}

// ---- data simulasi (tidak disimpan ke database)
const SIM_NAMES = [
  'Rizky Aditya Pratama', 'Nabila Putri Ramadhani', 'Fajar Nugraha', 'Salsabila Azzahra', 'Muhammad Iqbal Firdaus',
  'Dinda Ayu Lestari', 'Raka Mahendra', 'Aulia Rahmawati', 'Bagas Saputra', 'Citra Dewi Anggraini', 'Dimas Arya Wibowo',
  'Elsa Fitriani', 'Farhan Maulana', 'Gita Permata Sari', 'Hafiz Alfarizi', 'Intan Nuraini', 'Joko Prasetyo',
  'Kirana Larasati', 'Luthfi Hakim', 'Maya Anindita', 'Naufal Ramadhan', 'Oktaviani Putri', 'Putra Wijaya', 'Qonita Zahra',
];
const SIM_CLASSES = ['X PPLG 1', 'X PPLG 3', 'XI RPL 1', 'XI TKJ 2', 'XII RPL 2', 'XII TKJ 1', 'X Kimia 1'];

export function TvKioskView({
  students,
  attendance,
  settings,
  galleryPhotos,
  newsItems,
  displayItems,
  isAdminUser = false,
  scanMode,
  onChangeScanMode,
  onExit,
}: TvKioskViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processingRef = useRef(false);
  const gateRef = useRef(createAppearanceGate());
  const simGateRef = useRef(createAppearanceGate());
  const slotsRef = useRef(new CardSlots<TvEvent>(Date.now()));
  const eventKeyRef = useRef(0);

  const [modelsReady, setModelsReady] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [, setSlotsVersion] = useState(0);
  const [override, setOverride] = useState<TvOverride>('auto');
  const [simulating, setSimulating] = useState(false);
  const [savingBoard, setSavingBoard] = useState(false);

  async function toggleBoard() {
    setSavingBoard(true);
    try {
      await updateSchoolSettings(settings.id, {
        schoolName: settings.schoolName,
        department: settings.department,
        entryTime: settings.entryTime,
        lateCutoffTime: settings.lateCutoffTime,
        exitTime: settings.exitTime,
        tvBoardStart: settings.tvBoardStart ?? '',
        tvBoardTheme: settings.tvBoardTheme ?? 'light',
        tvBoardEnabled: !(settings.tvBoardEnabled ?? false),
        faceThreshold: settings.faceThreshold,
        autoSaveEnabled: settings.autoSaveEnabled,
      });
    } catch (err) {
      console.error('Gagal menyimpan toggle papan info:', err);
    } finally {
      setSavingBoard(false);
    }
  }

  const clock = useJakartaClock();
  const todayKey = getLocalDateKey();

  const todayRecordsMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    attendance.forEach((r) => {
      if (r.dateKey === todayKey) map.set(r.studentId, r);
    });
    return map;
  }, [attendance, todayKey]);

  const presentCount = useMemo(() => {
    let n = 0;
    todayRecordsMap.forEach((r) => {
      if (scanMode === 'check_out' ? Boolean(r.checkOutTimeStr) : r.status === 'Hadir' || r.status === 'Terlambat') n++;
    });
    return n;
  }, [todayRecordsMap, scanMode]);

  const enrolledStudents = useMemo(
    () => students.filter((s) => s.active && Array.isArray(s.faceDescriptor) && s.faceDescriptor.length === 128),
    [students]
  );

  // ---------------------------------------------------------------- antrean kartu
  const bump = useCallback(() => setSlotsVersion((v) => v + 1), []);
  const pushCard = useCallback(
    (e: Omit<TvEvent, 'key'>) => {
      eventKeyRef.current += 1;
      slotsRef.current.push({ ...e, key: eventKeyRef.current }, Date.now());
      bump();
    },
    [bump]
  );
  const slots = slotsRef.current;
  const dueAt = slots.dueAt();
  useEffect(() => {
    if (dueAt === null) return;
    const t = window.setTimeout(() => {
      if (slotsRef.current.advance(Date.now())) bump();
    }, Math.max(0, dueAt - Date.now()) + 20);
    return () => window.clearTimeout(t);
  }, [dueAt, bump]);

  // ---------------------------------------------------------------- kamera
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError('Kamera tidak terdeteksi atau akses ditolak browser. Periksa kabel kamera lalu coba lagi.');
    }
  }, []);

  // Muat model lalu langsung nyalakan kamera — TV tidak perlu diklik.
  useEffect(() => {
    let mounted = true;
    loadFaceModels()
      .then(() => {
        if (!mounted) return;
        setModelsReady(true);
        void startCamera();
      })
      .catch(() => mounted && setCameraError('Gagal memuat model pengenalan wajah dari server.'));
    return () => {
      mounted = false;
      stopCamera();
    };
  }, [startCamera, stopCamera]);

  // Jaga layar TV tetap menyala selama halaman terbuka.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const request = () => {
      nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    };
    request();
    const onVis = () => document.visibilityState === 'visible' && request();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  const handleMatch = useCallback(
    async (
      match: NonNullable<ReturnType<typeof findBestStudentMatch>>,
      descriptor: Float32Array,
      captureUrl: string
    ) => {
      const nowMs = Date.now();
      const key = viewKeyOf(todayKey, scanMode, match.student.id);
      // Satu kemunculan = maks satu kartu; maks 2 kartu per siswa per hari (absen + 1x cek ulang).
      if (!gateRef.current.shouldProcess(match.student.id, key, nowMs)) return;
      if (!settings.autoSaveEnabled) return;
      try {
        const result = await recordFaceAttendance({
          student: match.student,
          method: 'face_webcam',
          confidence: match.confidence,
          descriptor,
          settings,
          todayRecordsMap,
          scanMode,
        });
        gateRef.current.markShown(key);
        pushCard({
          studentName: result.record.studentName,
          nis: result.record.nis,
          className: result.record.className,
          photoUrl: match.student.photoDataUrl,
          captureUrl,
          timeStr:
            result.mode === 'check_out'
              ? result.record.checkOutTimeStr || result.record.timeStr
              : result.record.timeStr,
          status: result.record.status === 'Terlambat' ? 'Terlambat' : 'Hadir',
          confidence: match.confidence,
          alreadyRecorded: result.alreadyRecorded,
          mode: result.mode,
        });
      } catch (err) {
        console.error('TV record error:', err);
        gateRef.current.markFailed(match.student.id, Date.now());
      }
    },
    [scanMode, settings, todayRecordsMap, todayKey, pushCard]
  );

  const scanFrame = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || processingRef.current) return;
    processingRef.current = true;
    try {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const faces = await detectAllFacesInFrame(video);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const jobs: Promise<void>[] = [];
      for (const face of faces) {
        const match = findBestStudentMatch(face.descriptor, enrolledStudents, settings.faceThreshold);
        const { x, y, width: bw, height: bh } = face.box;
        const color = match ? (scanMode === 'check_out' ? '#0284C7' : '#16A34A') : '#D97706';
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(3, w / 320);
        ctx.strokeRect(x, y, bw, bh);

        const label = match ? match.student.name : 'Wajah belum terdaftar';
        const fs = Math.round(Math.max(16, w / 50));
        ctx.font = `700 ${fs}px "Plus Jakarta Sans", sans-serif`;
        const tw = ctx.measureText(label).width;
        const lh = fs + 12;
        const ly = y > lh + 4 ? y - lh - 4 : y + bh + 4;
        ctx.fillStyle = color;
        ctx.fillRect(x, ly, tw + 20, lh);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(label, x + 10, ly + fs + 2);

        // Rombongan: semua wajah di frame diproses paralel
        if (match) jobs.push(handleMatch(match, face.descriptor, captureFace(video, face.box)));
      }
      await Promise.all(jobs);
    } catch (err) {
      console.error('TV scan frame error:', err);
    } finally {
      processingRef.current = false;
    }
  }, [enrolledStudents, handleMatch, scanMode, settings.faceThreshold]);

  useEffect(() => {
    if (!cameraActive || !modelsReady) return;
    const t = window.setInterval(() => void scanFrame(), 550);
    return () => window.clearInterval(t);
  }, [cameraActive, modelsReady, scanFrame]);

  // ---------------------------------------------------------------- simulasi banyak siswa (QA)
  useEffect(() => {
    if (!simulating) return;
    const pool =
      enrolledStudents.length >= 6
        ? enrolledStudents.map((s) => ({ id: s.id, name: s.name, nis: s.nis, cls: s.className, photo: s.photoDataUrl }))
        : SIM_NAMES.map((n, i) => ({ id: `sim-${i}`, name: n, nis: `1025${String(20000 + i * 37)}`, cls: SIM_CLASSES[i % SIM_CLASSES.length], photo: '' }));
    const recorded = new Set<string>();
    const recent: string[] = [];
    const emit = (p: (typeof pool)[number]) => {
      const now = Date.now();
      const key = viewKeyOf(todayKey, scanMode, p.id);
      if (!simGateRef.current.shouldProcess(p.id, key, now)) return;
      simGateRef.current.markShown(key);
      const already = recorded.has(p.id);
      recorded.add(p.id);
      recent.push(p.id);
      const late = Math.random() < 0.2;
      void makeSimCapture(p.photo).then((captureUrl) => pushCard({
        studentName: p.name,
        nis: p.nis,
        className: p.cls,
        photoUrl: p.photo,
        captureUrl,
        timeStr: new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour12: false }),
        status: late ? 'Terlambat' : 'Hadir',
        confidence: 70 + Math.round(Math.random() * 25),
        alreadyRecorded: already,
        mode: scanMode,
        simulated: true,
      }));
    };
    let tick = 0;
    const t = window.setInterval(() => {
      tick++;
      const r = Math.random();
      if (tick === 1 || r < 0.06) {
        // rombongan 4-10 siswa sekaligus
        const n = 4 + Math.floor(Math.random() * 7);
        for (let i = 0; i < n; i++) emit(pool[Math.floor(Math.random() * pool.length)]);
      } else if (r < 0.3) {
        // 15% siswa yang sudah absen datang cek lagi
        const again = recent.length && Math.random() < 0.15 ? recent[Math.floor(Math.random() * recent.length)] : null;
        emit(again ? pool.find((p) => p.id === again)! : pool[Math.floor(Math.random() * pool.length)]);
      }
    }, 900);
    return () => window.clearInterval(t);
  }, [simulating, enrolledStudents, scanMode, todayKey, pushCard]);

  // Esc untuk keluar dari Mode Layar TV (kalau tidak sedang fullscreen).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) onExit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit]);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  }

  function handleExit() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    onExit();
  }

  // ---------------------------------------------------------------- tahap layar
  const slidePhotos = useMemo(
    () => [
      ...galleryPhotos
        .filter((p) => p.active && p.imageDataUrl)
        .sort((a, b) => a.order - b.order)
        .map((p) => ({ id: p.id, url: p.imageDataUrl, title: p.title, caption: p.caption })),
      ...displayItems
        .filter((d) => d.kind === 'artwork' && d.status === 'approved' && d.active && d.imageUrl)
        .map((d) => ({ id: d.id, url: d.imageUrl, title: d.title, caption: d.body ? `Karya siswa · ${d.body}` : 'Karya siswa' })),
    ],
    [galleryPhotos, displayItems]
  );

  const isOut = scanMode === 'check_out';
  const nowMs = clock.now.getTime();
  const boardEnabled = settings.tvBoardEnabled ?? false;
  const forceBoard = boardEnabled && !isOut && inBoardWindow(jakartaHM(clock.now), settings.tvBoardStart, settings.exitTime);
  const cards = slots.slots.map((s) => s.item);
  const stage = computeStage({
    now: nowMs,
    lastActivityAt: slots.lastActivityAt,
    hasCard: cards.length > 0,
    hasPhotos: slidePhotos.length > 0,
    forceBoard,
    override,
    boardEnabled,
  });
  const idleMs = Math.max(0, nowMs - slots.lastActivityAt);
  const gallerySlide = slidePhotos.length ? Math.floor(nowMs / GALLERY_SLIDE_MS) % slidePhotos.length : 0;
  const single = cards.length === 1 ? slots.slots[0] : null;
  const remaining = single
    ? Math.max(1, Math.ceil((single.shownAt + cardDuration(slots.waiting.length > 0) - nowMs) / 1000))
    : 0;
  const tone = single ? toneOf(single.item) : isOut ? 'out' : 'ok';
  const modeLabel = isOut ? 'Absen Pulang' : 'Absen Masuk';
  const OVERRIDES: TvOverride[] = ['auto', 'active', 'gallery', 'board'];
  const overrideLabel: Record<TvOverride, string> = { auto: 'Otomatis', active: 'Absen', gallery: 'Galeri', board: 'Info' };

  let rightPanel: React.ReactNode;
  if (stage === 'gallery' && slidePhotos.length > 0 && cards.length === 0) {
    rightPanel = (
      <section className="tvk-panel tvk-gal" aria-label="Galeri kegiatan sekolah">
        <div className="tvk-ph">
          <h3>
            <Images /> Galeri Kegiatan Sekolah
          </h3>
          <span className="tvk-gal-n">
            {gallerySlide + 1}/{slidePhotos.length}
          </span>
        </div>
        <div className="tvk-gal-stage">
          {slidePhotos.slice(0, 40).map((p, i) => (
            <figure key={p.id} className={i === gallerySlide ? 'on' : ''} aria-hidden={i !== gallerySlide}>
              <img src={p.url} alt={p.title} loading="lazy" />
              <figcaption>
                <b>{p.title}</b>
                {p.caption && <span>{p.caption}</span>}
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="tvk-gal-foot">
          <ScanFace /> Hadapkan wajah ke kamera untuk absen
        </div>
      </section>
    );
  } else {
    rightPanel = (
      <section className="tvk-panel" aria-live="polite">
        <div className="tvk-ph">
          <h3>
            <UserCheck /> Konfirmasi {modeLabel}
          </h3>
          {cards.length > 1 && <span className="tvk-count">{cards.length} siswa{slots.waiting.length ? ` · +${slots.waiting.length} antre` : ''}</span>}
        </div>
        {single ? (
          <BigCard e={single.item} remaining={remaining} />
        ) : cards.length > 1 ? (
          <div className={`tvk-grid n${Math.min(cards.length, 6)}`}>
            {cards.map((e) => (
              <MiniCard key={e.key} e={e} />
            ))}
          </div>
        ) : (
          <div className="tvk-wait">
            <div className="tvk-wait-ic">
              <ScanFace />
            </div>
            <h3>Silakan menghadap kamera</h3>
            <p>Nama dan foto kamu akan muncul di sini setelah wajah dikenali.</p>
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="tvk" data-tone={tone}>
      <div className="tvk-stage">
        <header className="tvk-head">
          <div className="tvk-brand">
            <img src={emblemUrl} alt="" />
            <div>
              <b>{settings.schoolName}</b>
              <small>
                {modeLabel} ·{' '}
                {isOut ? `Pulang ${settings.exitTime}` : `Batas terlambat ${settings.lateCutoffTime}`}
              </small>
            </div>
          </div>
          <div className="tvk-right">
            <div className="tvk-tools" role="group" aria-label="Kontrol operator">
              <button type="button" aria-pressed={!isOut} onClick={() => onChangeScanMode('check_in')}>
                <LogIn /> Masuk
              </button>
              <button type="button" aria-pressed={isOut} onClick={() => onChangeScanMode('check_out')}>
                <LogOut /> Pulang
              </button>
              <button
                type="button"
                aria-pressed={override !== 'auto'}
                onClick={() => setOverride(OVERRIDES[(OVERRIDES.indexOf(override) + 1) % OVERRIDES.length])}
                title="Tampilan: Otomatis → Absen → Galeri → Info"
              >
                <MonitorPlay /> {overrideLabel[override]}
              </button>
              {isAdminUser && (
                <button
                  type="button"
                  aria-pressed={boardEnabled}
                  disabled={savingBoard}
                  onClick={() => void toggleBoard()}
                  title="Aktif/matikan papan info penuh (idle tahap 2) — tersimpan di pengaturan sekolah"
                >
                  <MonitorPlay /> Papan Info: {boardEnabled ? 'On' : 'Off'}
                </button>
              )}
              <button type="button" aria-pressed={simulating} onClick={() => setSimulating((v) => !v)} title="Simulasi banyak siswa (tidak disimpan ke database)">
                <FlaskConical /> Simulasi
              </button>
              <button type="button" onClick={toggleFullscreen} aria-label="Layar penuh">
                <Maximize />
              </button>
              <button type="button" onClick={handleExit} aria-label="Keluar Mode Layar TV">
                <X />
              </button>
            </div>
            <div className="tvk-clock">
              <b>{clock.time}</b>
              <small>{clock.date}</small>
            </div>
          </div>
        </header>

        <main className="tvk-main">
          <div className="tvk-cam">
            <video ref={videoRef} muted playsInline style={{ display: cameraActive ? 'block' : 'none' }} />
            <canvas ref={canvasRef} style={{ display: cameraActive ? 'block' : 'none' }} />
            {cameraActive ? (
              <>
                <span className="tvk-live">
                  <i /> KAMERA AKTIF
                </span>
                {cards.length === 0 && <span className="tvk-hint">Hadapkan wajah ke kamera</span>}
              </>
            ) : (
              <div className="tvk-camoff">
                <img src={bannerUrl} alt="" />
                <h2>{cameraError ? 'Kamera belum menyala' : 'Menyiapkan kamera...'}</h2>
                <p>{cameraError ?? 'Memuat model pengenalan wajah. Kamera akan menyala otomatis.'}</p>
                {cameraError && (
                  <button type="button" onClick={() => void startCamera()} disabled={!modelsReady}>
                    <Camera /> Coba Nyalakan Kamera
                  </button>
                )}
                {!cameraError && <Loader2 className="animate-spin" style={{ width: 'calc(var(--u) * 2.4)', height: 'calc(var(--u) * 2.4)' }} />}
              </div>
            )}
          </div>

          {rightPanel}
        </main>

        <footer className="tvk-foot">
          <span>
            {isOut ? 'Sudah absen pulang' : 'Hadir hari ini'}: <b>{presentCount}</b> siswa · Wajah terdaftar{' '}
            <b>{enrolledStudents.length}</b>
            {simulating && <i className="tvk-sim">MODE SIMULASI AKTIF</i>}
          </span>
          <div className="tvk-spon">
            <span>Didukung oleh</span>
            <TelkomselByuLogo size="lg" />
          </div>
        </footer>
      </div>

      {stage === 'board' && (
        <TvInfoBoard
          now={clock.now}
          time={clock.time.slice(0, 5)}
          date={clock.date}
          schoolName={settings.schoolName}
          logoUrl={emblemUrl}
          idleMs={idleMs}
          newsItems={newsItems}
          displayItems={displayItems}
          slidePhotos={slidePhotos}
          theme={settings.tvBoardTheme ?? 'light'}
          onWake={() => setOverride('active')}
        />
      )}

      {/* Jam pelajaran / papan info: siswa yang absen tetap dapat konfirmasi kecil */}
      {stage === 'board' && cards.length > 0 && (
        <div className="tvk-toasts" aria-live="polite">
          {cards.slice(0, 3).map((e) => (
            <MiniCard key={e.key} e={e} />
          ))}
          {cards.length + slots.waiting.length > 3 && (
            <div className="tvk-toast-more">+{cards.length + slots.waiting.length - 3} siswa lain</div>
          )}
        </div>
      )}

      {override !== 'auto' && <div className="tvk-override">Tampilan dikunci: {overrideLabel[override]} · klik tombol tampilan untuk kembali Otomatis</div>}
    </div>
  );
}
