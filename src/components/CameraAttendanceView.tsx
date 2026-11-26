import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Images,
  Loader2,
  LogIn,
  LogOut,
  Pause,
  Play,
  ScanFace,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  detectAllFacesInFrame,
  findBestStudentMatch,
  loadFaceModels,
} from '../lib/faceRecognition';
import {
  getLocalDateKey,
  recordFaceAttendance,
  recordManualCheckOut,
} from '../lib/dataService';
import type {
  AttendanceRecord,
  AttendanceScanMode,
  GalleryPhoto,
  SchoolSettings,
  Student,
} from '../types/attendance';
import { StatusIndicator } from './StatusIndicator';
import bannerUrl from '../assets/images/rpl_lab_banner_1794751054812.jpg';

interface CameraAttendanceViewProps {
  students: Student[];
  attendance: AttendanceRecord[];
  settings: SchoolSettings;
  galleryPhotos: GalleryPhoto[];
  scanMode: AttendanceScanMode;
  isAdminUser?: boolean;
  onChangeScanMode: (mode: AttendanceScanMode) => void;
  onNavigateAdmin: () => void;
  onNavigateAdminGallery?: () => void;
  onNavigateDashboard: () => void;
}

interface RecentEventBanner {
  studentName: string;
  nis: string;
  className: string;
  timeStr: string;
  status: 'Hadir' | 'Terlambat';
  confidence: number;
  alreadyRecorded: boolean;
  mode: AttendanceScanMode;
}

export function CameraAttendanceView({
  students,
  attendance,
  settings,
  galleryPhotos,
  scanMode,
  isAdminUser = false,
  onChangeScanMode,
  onNavigateAdmin,
  onNavigateAdminGallery,
  onNavigateDashboard,
}: CameraAttendanceViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const processingFrameRef = useRef(false);
  const cooldownMapRef = useRef<Map<string, number>>(new Map());

  const [modelsReady, setModelsReady] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [photoScanning, setPhotoScanning] = useState(false);
  const [lastBanner, setLastBanner] = useState<RecentEventBanner | null>(null);
  const [detectedCount, setDetectedCount] = useState(0);
  const [checkingOutId, setCheckingOutId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideshowPlaying, setSlideshowPlaying] = useState(true);
  const [slideshowHoverPaused, setSlideshowHoverPaused] = useState(false);

  const todayKey = getLocalDateKey();

  const activeGalleryPhotos = useMemo(
    () =>
      galleryPhotos
        .filter((item) => item.active && Boolean(item.imageDataUrl))
        .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
    [galleryPhotos]
  );

  const safeSlideIndex =
    activeGalleryPhotos.length > 0 ? slideIndex % activeGalleryPhotos.length : 0;

  useEffect(() => {
    if (
      !slideshowPlaying ||
      slideshowHoverPaused ||
      lightboxIndex !== null ||
      activeGalleryPhotos.length <= 1
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % activeGalleryPhotos.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [
    slideshowPlaying,
    slideshowHoverPaused,
    lightboxIndex,
    activeGalleryPhotos.length,
  ]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    if (activeGalleryPhotos.length === 0) {
      setLightboxIndex(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % activeGalleryPhotos.length
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + activeGalleryPhotos.length) % activeGalleryPhotos.length
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, activeGalleryPhotos.length]);

  const todayRecords = useMemo(
    () => attendance.filter((r) => r.dateKey === todayKey),
    [attendance, todayKey]
  );

  const todayRecordsMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    todayRecords.forEach((r) => map.set(r.studentId, r));
    return map;
  }, [todayRecords]);

  const enrolledStudents = useMemo(
    () =>
      students.filter(
        (s) => s.active && Array.isArray(s.faceDescriptor) && s.faceDescriptor.length === 128
      ),
    [students]
  );

  useEffect(() => {
    let mounted = true;
    setModelsLoading(true);
    loadFaceModels()
      .then(() => {
        if (mounted) {
          setModelsReady(true);
          setModelsLoading(false);
        }
      })
      .catch(() => {
        if (mounted) {
          setCameraError('Gagal memuat model pengenalan wajah dari server lokal.');
          setModelsLoading(false);
        }
      });

    return () => {
      mounted = false;
      stopCamera();
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current !== null) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    setCameraActive(false);
    setDetectedCount(0);
  }, []);

  const processRecognizedMatch = useCallback(
    async (
      match: NonNullable<ReturnType<typeof findBestStudentMatch>>,
      method: 'face_webcam' | 'face_photo',
      descriptor: Float32Array | number[]
    ) => {
      const cooldownKey = `${scanMode}:${match.student.id}`;
      const nowMs = Date.now();
      const lastHit = cooldownMapRef.current.get(cooldownKey) ?? 0;
      if (method === 'face_webcam' && nowMs - lastHit < 8000) {
        return;
      }
      cooldownMapRef.current.set(cooldownKey, nowMs);

      if (!settings.autoSaveEnabled && method === 'face_webcam') {
        return;
      }

      const result = await recordFaceAttendance({
        student: match.student,
        method,
        confidence: match.confidence,
        descriptor,
        settings,
        todayRecordsMap,
        scanMode,
      });

      setLastBanner({
        studentName: result.record.studentName,
        nis: result.record.nis,
        className: result.record.className,
        timeStr:
          result.mode === 'check_out'
            ? result.record.checkOutTimeStr || result.record.timeStr
            : result.record.timeStr,
        status: result.record.status === 'Terlambat' ? 'Terlambat' : 'Hadir',
        confidence: match.confidence,
        alreadyRecorded: result.alreadyRecorded,
        mode: result.mode,
      });
    },
    [scanMode, settings, todayRecordsMap]
  );

  const runVideoFrameScan = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || processingFrameRef.current) {
      return;
    }

    processingFrameRef.current = true;
    try {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) return;

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const faces = await detectAllFacesInFrame(video);
      setDetectedCount(faces.length);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      for (const face of faces) {
        const match = findBestStudentMatch(
          face.descriptor,
          enrolledStudents,
          settings.faceThreshold
        );

        const { x, y, width: bw, height: bh } = face.box;
        const isMatched = Boolean(match);
        const strokeColor = isMatched
          ? scanMode === 'check_out'
            ? '#0284C7'
            : '#16A34A'
          : '#D97706';

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(x, y, bw, bh);

        const modeTag = scanMode === 'check_out' ? 'Pulang' : 'Masuk';
        const label = match
          ? `${match.student.name} · ${modeTag} (${match.confidence}%)`
          : 'Wajah Belum Terdaftar';

        ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
        const textWidth = ctx.measureText(label).width;
        const labelY = y > 28 ? y - 28 : y + bh + 4;

        ctx.fillStyle = isMatched
          ? scanMode === 'check_out'
            ? 'rgba(2, 132, 199, 0.92)'
            : 'rgba(22, 163, 74, 0.92)'
          : 'rgba(217, 119, 6, 0.92)';
        ctx.fillRect(x, labelY, textWidth + 16, 24);

        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(label, x + 8, labelY + 16);

        if (match) {
          await processRecognizedMatch(match, 'face_webcam', face.descriptor);
        }
      }
    } catch (err) {
      console.error('Face scan frame error:', err);
    } finally {
      processingFrameRef.current = false;
    }
  }, [enrolledStudents, processRecognizedMatch, scanMode, settings.faceThreshold]);

  useEffect(() => {
    if (!cameraActive || !modelsReady) return;
    if (scanIntervalRef.current !== null) {
      window.clearInterval(scanIntervalRef.current);
    }
    scanIntervalRef.current = window.setInterval(() => {
      void runVideoFrameScan();
    }, 550);

    return () => {
      if (scanIntervalRef.current !== null) {
        window.clearInterval(scanIntervalRef.current);
        scanIntervalRef.current = null;
      }
    };
  }, [cameraActive, modelsReady, runVideoFrameScan]);

  async function startCamera() {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        'Webcam tidak terdeteksi atau akses ditolak browser. Anda masih dapat menguji pengenalan wajah dengan tombol "Uji dengan Foto".'
      );
    }
  }

  async function handleTestWithPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoScanning(true);
    setCameraError(null);

    try {
      await loadFaceModels();
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Gagal membaca foto.'));
      });

      const faces = await detectAllFacesInFrame(img);
      URL.revokeObjectURL(url);

      if (faces.length === 0) {
        setCameraError('Tidak ada wajah yang terdeteksi pada foto yang diunggah.');
        return;
      }

      let matchedAny = false;
      for (const face of faces) {
        const match = findBestStudentMatch(
          face.descriptor,
          enrolledStudents,
          settings.faceThreshold
        );
        if (match) {
          matchedAny = true;
          await processRecognizedMatch(match, 'face_photo', face.descriptor);
        }
      }

      if (!matchedAny) {
        setCameraError(
          'Wajah terdeteksi, tetapi belum cocok dengan data wajah siswa yang terdaftar di sistem.'
        );
      }
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal memindai foto.');
    } finally {
      setPhotoScanning(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  }

  async function handleQuickCheckOut(record: AttendanceRecord) {
    setCheckingOutId(record.id);
    setCameraError(null);
    try {
      await recordManualCheckOut(record.id);
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Gagal mencatat jam pulang siswa.'
      );
    } finally {
      setCheckingOutId(null);
    }
  }

  const checkedOutCount = useMemo(
    () => todayRecords.filter((r) => Boolean(r.checkOutTimeStr)).length,
    [todayRecords]
  );

  return (
    <div className="space-y-6">
      {/* Top Status & Mode Switch Row */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{settings.schoolName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Masuk {settings.entryTime} / Pulang {settings.exitTime}
            </span>
          </div>
          <h1 className="text-xl font-semibold text-slate-900">
            {scanMode === 'check_in'
              ? 'Kios Absensi Masuk (Pengenalan Wajah)'
              : 'Kios Absen Pulang (Pengenalan Wajah)'}
          </h1>
          <p className="text-sm text-slate-600">
            {scanMode === 'check_in'
              ? 'Ketika kamera menangkap wajah siswa terdaftar, jam masuk langsung tersimpan otomatis.'
              : 'Mode absen pulang aktif. Ketika kamera menangkap wajah siswa, jam pulang langsung dicatat otomatis.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {/* Segmented Mode Toggle: Absen Masuk / Absen Pulang */}
          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200"
            role="group"
            aria-label="Pilih mode absensi kamera"
          >
            <button
              type="button"
              onClick={() => onChangeScanMode('check_in')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                scanMode === 'check_in'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Absen Masuk
            </button>
            <button
              type="button"
              onClick={() => onChangeScanMode('check_out')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                scanMode === 'check_out'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
              Absen Pulang
            </button>
          </div>

          {!cameraActive ? (
            <button
              type="button"
              onClick={startCamera}
              disabled={!modelsReady || modelsLoading}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {modelsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              {modelsLoading ? 'Memuat Model...' : 'Aktifkan Kamera'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <CameraOff className="w-4 h-4" />
              Matikan Kamera
            </button>
          )}

          <label className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
            {photoScanning ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            Uji dengan Foto
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleTestWithPhoto}
              disabled={!modelsReady || photoScanning}
            />
          </label>
        </div>
      </div>

      {/* Warning if 0 enrolled faces */}
      {enrolledStudents.length === 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-amber-50 border border-amber-200 rounded-xl">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-amber-900">
              Belum ada data wajah siswa yang didaftarkan
            </p>
            <p className="text-xs text-amber-800">
              {isAdminUser
                ? 'Daftarkan wajah siswa terlebih dahulu di Halaman Admin agar kamera dapat mengenali siswa secara otomatis.'
                : 'Hubungi Admin sekolah untuk mendaftarkan data siswa & wajah di Halaman Admin agar kamera dapat mengenali siswa.'}
            </p>
          </div>
          {isAdminUser && (
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="px-4 py-2 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Kelola Siswa di Admin
            </button>
          )}
        </div>
      )}

      {/* Instant Auto-Save Banner */}
      {lastBanner && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl border ${
            lastBanner.mode === 'check_out'
              ? 'bg-sky-50 border-sky-200'
              : lastBanner.status === 'Hadir'
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <CheckCircle2
              className={`w-6 h-6 shrink-0 ${
                lastBanner.mode === 'check_out'
                  ? 'text-sky-600'
                  : lastBanner.status === 'Hadir'
                  ? 'text-emerald-600'
                  : 'text-amber-600'
              }`}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {lastBanner.studentName}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  NIS {lastBanner.nis}
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-xs font-medium text-slate-700">
                  {lastBanner.className}
                </span>
              </div>
              <p className="text-xs text-slate-700 mt-0.5">
                {lastBanner.mode === 'check_out'
                  ? lastBanner.alreadyRecorded
                    ? `Sudah tercatat absen pulang hari ini pada pukul ${lastBanner.timeStr}`
                    : `Absen Pulang otomatis tersimpan pada pukul ${lastBanner.timeStr}`
                  : lastBanner.alreadyRecorded
                  ? `Sudah tercatat masuk hari ini pada pukul ${lastBanner.timeStr}`
                  : `Absen Masuk (${lastBanner.status}) otomatis tersimpan pada pukul ${lastBanner.timeStr}`}
                {' · '}Akurasi kecocokan{' '}
                <span className="font-mono tabular-nums">{lastBanner.confidence}%</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onNavigateDashboard}
            className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
          >
            Lihat di Dashboard Laporan
          </button>
        </div>
      )}

      {cameraError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {cameraError}
        </div>
      )}

      {/* Main 2-Column Kiosk Workspace: Camera (Left) + Gallery Slideshow (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Webcam Viewport */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <ScanFace
                className={`w-4 h-4 ${
                  scanMode === 'check_out' ? 'text-sky-700' : 'text-blue-700'
                }`}
              />
              <span className="text-sm font-semibold text-slate-900">
                {scanMode === 'check_out'
                  ? 'Pemindai Kamera — Absen Pulang'
                  : 'Pemindai Kamera — Absen Masuk'}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span>
                {cameraActive
                  ? `Kamera Aktif · ${detectedCount} wajah terdeteksi`
                  : 'Kamera Nonaktif'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {scanMode === 'check_out'
                  ? `Jam Pulang ${settings.exitTime}`
                  : `Batas Terlambat ${settings.lateCutoffTime}`}
              </span>
            </div>
          </div>

          <div className="relative aspect-video bg-slate-950 flex items-center justify-center overflow-hidden">
            <video
              ref={videoRef}
              muted
              playsInline
              className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            <canvas
              ref={canvasRef}
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                cameraActive ? 'block' : 'hidden'
              }`}
            />

            {!cameraActive && (
              <div className="relative w-full h-full flex flex-col items-center justify-center text-center p-8">
                <img
                  src={bannerUrl}
                  alt="Laboratorium SMKN 13 Bandung"
                  className="absolute inset-0 w-full h-full object-cover opacity-25"
                  referrerPolicy="no-referrer"
                />
                <div className="relative z-10 max-w-md space-y-4">
                  <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto">
                    <Camera className="w-6 h-6 text-white" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold text-white">
                      {scanMode === 'check_out'
                        ? 'Kamera Absen Pulang Siap Dijalankan'
                        : 'Kamera Absen Masuk Siap Dijalankan'}
                    </h2>
                    <p className="text-sm text-slate-300">
                      Tekan "Aktifkan Kamera" untuk memindai wajah siswa secara real-time atau gunakan "Uji dengan Foto" untuk simulasi.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={!modelsReady || modelsLoading}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    <Camera className="w-4 h-4" />
                    {modelsLoading ? 'Menyiapkan Model...' : 'Aktifkan Kamera Sekarang'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Mode Simpan Otomatis:{' '}
              <strong className="text-slate-900">
                {settings.autoSaveEnabled ? 'Aktif' : 'Nonaktif'}
              </strong>
            </span>
            <span className="font-mono tabular-nums">
              Wajah Terdaftar: {enrolledStudents.length}/{students.length} · Ambang {settings.faceThreshold.toFixed(2)}
            </span>
          </div>
        </div>

        {/* Right: School Activity Photo Gallery (Automatic Slideshow) */}
        <section
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
          aria-label="Galeri Foto Kegiatan Sekolah"
        >
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Images className="w-4 h-4 text-blue-700 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  Galeri Kegiatan Sekolah
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeGalleryPhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSlideshowPlaying((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                  aria-label={
                    slideshowPlaying
                      ? 'Jeda slideshow otomatis'
                      : 'Putar slideshow otomatis'
                  }
                >
                  {slideshowPlaying ? (
                    <Pause className="w-3 h-3" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                  <span>{slideshowPlaying ? 'Jeda' : 'Putar'}</span>
                </button>
              )}
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {activeGalleryPhotos.length > 0
                  ? `${safeSlideIndex + 1}/${activeGalleryPhotos.length}`
                  : '0 foto'}
              </span>
              {isAdminUser && (
                <button
                  type="button"
                  onClick={onNavigateAdminGallery || onNavigateAdmin}
                  className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors whitespace-nowrap"
                >
                  Kelola
                </button>
              )}
            </div>
          </div>

          {activeGalleryPhotos.length === 0 ? (
            <div className="p-8 text-center space-y-2 flex-1 flex flex-col items-center justify-center min-h-[280px]">
              <Images className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                Belum ada foto kegiatan sekolah
              </p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                {isAdminUser
                  ? 'Tambahkan dokumentasi kegiatan melalui Halaman Admin → Galeri Kegiatan.'
                  : 'Admin sekolah dapat menambahkan dokumentasi kegiatan agar tampil di sini.'}
              </p>
              {isAdminUser && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onNavigateAdminGallery || onNavigateAdmin}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                  >
                    <Images className="w-3.5 h-3.5" />
                    Tambah Foto Kegiatan
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div
              className="p-4 space-y-3"
              onMouseEnter={() => setSlideshowHoverPaused(true)}
              onMouseLeave={() => setSlideshowHoverPaused(false)}
            >
              {/* Automatic Slideshow Stage */}
              <div className="relative h-[240px] sm:h-[290px] lg:h-[300px] rounded-xl overflow-hidden bg-slate-950 border border-slate-200">
                {activeGalleryPhotos.map((photo, index) => {
                  const isCurrent = index === safeSlideIndex;
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => setLightboxIndex(index)}
                      aria-hidden={!isCurrent}
                      tabIndex={isCurrent ? 0 : -1}
                      className={`absolute inset-0 w-full h-full text-left transition-opacity duration-700 ${
                        isCurrent
                          ? 'opacity-100 pointer-events-auto'
                          : 'opacity-0 pointer-events-none'
                      }`}
                    >
                      <img
                        src={photo.imageDataUrl}
                        alt={photo.title}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent flex items-end p-4 sm:p-5">
                        <div className="space-y-1 text-white pr-12">
                          <h3 className="text-sm sm:text-base font-semibold leading-snug line-clamp-1">
                            {photo.title}
                          </h3>
                          {photo.caption && (
                            <p className="text-xs text-slate-200 line-clamp-2 leading-relaxed">
                              {photo.caption}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {activeGalleryPhotos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setSlideIndex(
                          (safeSlideIndex - 1 + activeGalleryPhotos.length) %
                            activeGalleryPhotos.length
                        )
                      }
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-full bg-slate-900/65 hover:bg-slate-900 text-white transition-colors"
                      aria-label="Slide sebelumnya"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSlideIndex((safeSlideIndex + 1) % activeGalleryPhotos.length)
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-full bg-slate-900/65 hover:bg-slate-900 text-white transition-colors"
                      aria-label="Slide berikutnya"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    {/* Slide Indicator Dots */}
                    <div className="absolute bottom-3.5 right-4 z-10 flex items-center gap-1.5">
                      {activeGalleryPhotos.map((photo, index) => (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => setSlideIndex(index)}
                          aria-label={`Tampilkan slide ${index + 1}: ${photo.title}`}
                          className={`h-1.5 rounded-full transition-all ${
                            index === safeSlideIndex
                              ? 'w-5 bg-white'
                              : 'w-1.5 bg-white/50 hover:bg-white/80'
                          }`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Quick Thumbnail Strip */}
              {activeGalleryPhotos.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {activeGalleryPhotos.map((photo, index) => {
                    const isCurrent = index === safeSlideIndex;
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setSlideIndex(index)}
                        className={`shrink-0 flex items-center gap-2 p-1 pr-2.5 rounded-lg border text-left transition-colors ${
                          isCurrent
                            ? 'bg-blue-50 border-blue-400 text-blue-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <img
                          src={photo.imageDataUrl}
                          alt={photo.title}
                          className="w-10 h-7 object-cover rounded shrink-0 bg-slate-200"
                          referrerPolicy="no-referrer"
                        />
                        <span className="text-[11px] font-medium max-w-[110px] truncate">
                          {photo.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="mt-auto px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between gap-2">
            <span>Dokumentasi {settings.schoolName}</span>
            <span>Klik foto untuk memperbesar</span>
          </div>
        </section>
      </div>

      {/* Bottom Full-Width Section: Log Catatan Kehadiran Hari Ini */}
      <section
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        aria-label="Log Catatan Absensi Hari Ini"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Log Catatan Kehadiran Hari Ini
            </h2>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Masuk {todayRecords.filter((r) => Boolean(r.timeStr)).length} · Pulang {checkedOutCount}
            </span>
            <button
              type="button"
              onClick={onNavigateDashboard}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              Buka Laporan Lengkap
            </button>
          </div>
        </div>

        {todayRecords.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              Belum ada absensi hari ini
            </p>
            <p className="text-xs text-slate-500">
              Arahkan wajah siswa ke kamera untuk mencatat absen masuk atau pulang tanggal {todayKey}.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Siswa</th>
                  <th className="px-4 py-3">NIS</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Jam Masuk</th>
                  <th className="px-4 py-3">Jam Pulang</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {todayRecords.slice(0, 20).map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {rec.studentName}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {rec.nis}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {rec.className}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {rec.timeStr}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs whitespace-nowrap">
                      <span
                        className={
                          rec.checkOutTimeStr
                            ? 'text-sky-700 font-medium'
                            : 'text-slate-400'
                        }
                      >
                        {rec.checkOutTimeStr || 'Belum pulang'}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusIndicator status={rec.status} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {!rec.checkOutTimeStr && rec.timeStr ? (
                        <button
                          type="button"
                          onClick={() => handleQuickCheckOut(rec)}
                          disabled={checkingOutId === rec.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors whitespace-nowrap"
                        >
                          {checkingOutId === rec.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <LogOut className="w-3 h-3" />
                          )}
                          Absen Pulang
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Selesai</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-5 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono tabular-nums">Tanggal: {todayKey}</span>
          <span>
            Menampilkan {Math.min(todayRecords.length, 20)} dari {todayRecords.length} catatan hari ini
          </span>
        </div>
      </section>

      {/* Gallery Lightbox Modal */}
      {lightboxIndex !== null && activeGalleryPhotos[lightboxIndex] && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4 sm:p-6"
          onClick={() => setLightboxIndex(null)}
          role="dialog"
          aria-modal="true"
          aria-label={activeGalleryPhotos[lightboxIndex].title}
        >
          <div
            className="relative w-full max-w-4xl bg-white rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 truncate">
                  {activeGalleryPhotos[lightboxIndex].title}
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  Foto {lightboxIndex + 1} dari {activeGalleryPhotos.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup pratinjau foto"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative bg-slate-950 flex items-center justify-center max-h-[70vh]">
              <img
                src={activeGalleryPhotos[lightboxIndex].imageDataUrl}
                alt={activeGalleryPhotos[lightboxIndex].title}
                className="max-h-[70vh] w-auto object-contain"
                referrerPolicy="no-referrer"
              />

              {activeGalleryPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex(
                        (lightboxIndex - 1 + activeGalleryPhotos.length) %
                          activeGalleryPhotos.length
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white transition-colors"
                    aria-label="Foto sebelumnya"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((lightboxIndex + 1) % activeGalleryPhotos.length)
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white transition-colors"
                    aria-label="Foto berikutnya"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {activeGalleryPhotos[lightboxIndex].caption && (
              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 text-sm text-slate-700 leading-relaxed">
                {activeGalleryPhotos[lightboxIndex].caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
