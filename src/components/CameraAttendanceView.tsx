import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  ScanFace,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import bannerUrl from '../assets/images/rpl_lab_banner_1794751054812.jpg';
import { useCameraStream } from '../hooks/useCameraStream';
import {
  getLocalDateKey,
  recordFaceAttendance,
  recordManualCheckOut,
} from '../lib/dataService';
import {
  detectAllFacesInFrame,
  findBestStudentMatch,
  loadFaceModels,
} from '../lib/faceRecognition';
import type {
  AttendanceRecord,
  AttendanceScanMode,
  GalleryPhoto,
  SchoolSettings,
  Student,
} from '../types/attendance';
import { KioskGalleryPanel } from './kiosk/KioskGalleryPanel';
import { KioskTodayList } from './kiosk/KioskTodayList';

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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const processingFrameRef = useRef(false);
  const cooldownMapRef = useRef<Map<string, number>>(new Map());

  const {
    videoRef,
    cameraActive,
    cameraError,
    setCameraError,
    startCamera,
    stopCamera: stopStream,
  } = useCameraStream({
    permissionErrorMessage:
      'Webcam tidak terdeteksi atau akses ditolak browser. Anda masih dapat menguji pengenalan wajah dengan tombol "Uji dengan Foto".',
  });

  const [modelsReady, setModelsReady] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [photoScanning, setPhotoScanning] = useState(false);
  const [lastBanner, setLastBanner] = useState<RecentEventBanner | null>(null);
  const [detectedCount, setDetectedCount] = useState(0);
  const [checkingOutId, setCheckingOutId] = useState<string | null>(null);

  const todayKey = getLocalDateKey();

  const activeGalleryPhotos = useMemo(
    () =>
      galleryPhotos
        .filter((item) => item.active && Boolean(item.imageDataUrl))
        .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
    [galleryPhotos]
  );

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

  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current !== null) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    stopStream();
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    setDetectedCount(0);
  }, [stopStream]);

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
  }, [setCameraError, stopCamera]);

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
        ctx.lineWidth = 3;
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
  }, [enrolledStudents, processRecognizedMatch, scanMode, settings.faceThreshold, videoRef]);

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
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{settings.schoolName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Masuk {settings.entryTime} / Pulang {settings.exitTime}
            </span>
          </div>
          <h1 className="text-xl font-bold text-[#242426]">
            {scanMode === 'check_in'
              ? 'Kios Absensi Masuk (Pengenalan Wajah)'
              : 'Kios Absen Pulang (Pengenalan Wajah)'}
          </h1>
          <p className="text-sm text-slate-600">
            {scanMode === 'check_in'
              ? 'Arahkan wajah siswa ke kamera untuk mencatat kehadiran masuk secara otomatis.'
              : 'Mode absen pulang aktif. Wajah siswa yang dikenali langsung dicatat sebagai jam pulang.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div
            className="inline-flex items-center gap-1 p-1 bg-[#F9F9FA] rounded-xl border border-slate-200"
            role="group"
            aria-label="Pilih mode absensi kamera"
          >
            <button
              type="button"
              onClick={() => onChangeScanMode('check_in')}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                scanMode === 'check_in'
                  ? 'bg-[#2362E4] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#242426]'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Absen Masuk
            </button>
            <button
              type="button"
              onClick={() => onChangeScanMode('check_out')}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                scanMode === 'check_out'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#242426]'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
              Absen Pulang
            </button>
          </div>

          {!cameraActive ? (
            <button
              type="button"
              onClick={() => void startCamera()}
              disabled={!modelsReady || modelsLoading}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              {modelsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              {modelsLoading ? 'Memuat Model AI...' : 'Aktifkan Kamera'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <CameraOff className="w-4 h-4" />
              Matikan Kamera
            </button>
          )}

          <label className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer transition-colors whitespace-nowrap shrink-0">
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-amber-50 border border-amber-200 rounded-2xl">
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
              className="min-h-[38px] px-4 py-2 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              Kelola Siswa di Admin
            </button>
          )}
        </div>
      )}

      {/* Instant Auto-Save Banner */}
      {lastBanner && (
        <div
          role="status"
          aria-live="polite"
          className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-2xl border ${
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
                <span className="text-sm font-bold text-[#242426]">{lastBanner.studentName}</span>
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  NIS {lastBanner.nis}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="text-xs font-medium text-slate-700">{lastBanner.className}</span>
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
                <span className="font-mono tabular-nums font-semibold">
                  {lastBanner.confidence}%
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onNavigateDashboard}
            className="text-xs font-semibold text-[#2362E4] hover:underline whitespace-nowrap shrink-0"
          >
            Lihat di Dashboard Laporan
          </button>
        </div>
      )}

      {cameraError && (
        <div
          role="alert"
          className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-sm text-rose-700"
        >
          {cameraError}
        </div>
      )}

      {/* Main 2-Column Kiosk Workspace: Camera (Left) + Gallery Slideshow (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <ScanFace
                className={`w-4 h-4 ${
                  scanMode === 'check_out' ? 'text-sky-700' : 'text-[#2362E4]'
                }`}
              />
              <span className="text-sm font-semibold text-[#242426]">
                {scanMode === 'check_out'
                  ? 'Pemindai Kamera — Absen Pulang'
                  : 'Pemindai Kamera — Absen Masuk'}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-medium ${
                  cameraActive
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    cameraActive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
                />
                {cameraActive ? `Aktif · ${detectedCount} wajah` : 'Kamera Nonaktif'}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {scanMode === 'check_out'
                  ? `Pulang ${settings.exitTime}`
                  : `Batas ${settings.lateCutoffTime}`}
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

            {/* Subtle Biometric Oval Face Guide when camera active and no faces yet */}
            {cameraActive && detectedCount === 0 && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div className="w-40 h-52 sm:w-48 sm:h-60 rounded-[999px] border-2 border-dashed border-[#A1D1F8]/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.28)]" />
                <span className="mt-3 px-3 py-1 rounded-full bg-slate-900/75 text-white text-xs font-medium">
                  Posisikan wajah di tengah frame dengan pencahayaan cukup
                </span>
              </div>
            )}

            {!cameraActive && (
              <div className="relative w-full h-full flex flex-col items-center justify-center text-center p-8">
                <img
                  src={bannerUrl}
                  alt="Laboratorium SMKN 13 Bandung"
                  className="absolute inset-0 w-full h-full object-cover opacity-25"
                  referrerPolicy="no-referrer"
                />
                <div className="relative z-10 max-w-md space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto">
                    <Camera className="w-6 h-6 text-white" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold text-white">
                      {scanMode === 'check_out'
                        ? 'Kamera Absen Pulang Siap Dijalankan'
                        : 'Kamera Absen Masuk Siap Dijalankan'}
                    </h2>
                    <p className="text-sm text-slate-300">
                      Tekan "Aktifkan Kamera" untuk memindai wajah siswa secara real-time atau
                      gunakan "Uji dengan Foto" untuk simulasi.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    disabled={!modelsReady || modelsLoading}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2362E4] hover:bg-[#0D3AD5] disabled:opacity-50 rounded-xl transition-colors"
                  >
                    <Camera className="w-4 h-4" />
                    {modelsLoading ? 'Menyiapkan Model AI...' : 'Aktifkan Kamera Sekarang'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-3 bg-[#F9F9FA] border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#2362E4]" />
              Simpan Otomatis:{' '}
              <strong className="text-[#242426]">
                {settings.autoSaveEnabled ? 'Aktif' : 'Nonaktif'}
              </strong>
            </span>
            <span className="font-mono tabular-nums">
              Wajah Terdaftar: {enrolledStudents.length}/{students.length} · Ambang{' '}
              {settings.faceThreshold.toFixed(2)}
            </span>
          </div>
        </div>

        <KioskGalleryPanel
          photos={activeGalleryPhotos}
          schoolName={settings.schoolName}
          isAdminUser={isAdminUser}
          onManageGallery={onNavigateAdminGallery || onNavigateAdmin}
        />
      </div>

      <KioskTodayList
        todayKey={todayKey}
        todayRecords={todayRecords}
        checkedOutCount={checkedOutCount}
        checkingOutId={checkingOutId}
        onQuickCheckOut={(rec) => void handleQuickCheckOut(rec)}
        onNavigateDashboard={onNavigateDashboard}
      />
    </div>
  );
}
