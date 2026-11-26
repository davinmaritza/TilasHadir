import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { detectSingleFaceDescriptor, loadFaceModels } from '../lib/faceRecognition';
import { enrollStudentFace } from '../lib/dataService';
import type { FaceAngleKey, Student } from '../types/attendance';

interface FaceEnrollModalProps {
  student: Student;
  onClose: () => void;
  onSuccess: (studentName: string) => void;
}

interface AngleSlotState {
  descriptor: number[] | null;
  previewUrl: string | null;
}

const ANGLE_CONFIG: Array<{
  key: FaceAngleKey;
  step: string;
  label: string;
  shortLabel: string;
  required: boolean;
  guide: string;
}> = [
  {
    key: 'front',
    step: '1',
    label: 'Tampak Depan',
    shortLabel: 'Depan',
    required: true,
    guide: 'Hadap lurus ke kamera dengan pencahayaan merata.',
  },
  {
    key: 'right',
    step: '2',
    label: 'Samping Kanan',
    shortLabel: 'Samping Kanan',
    required: false,
    guide: 'Tolehkan wajah sedikit ke kanan (~30–45°), kedua mata tetap terlihat.',
  },
  {
    key: 'left',
    step: '3',
    label: 'Samping Kiri',
    shortLabel: 'Samping Kiri',
    required: false,
    guide: 'Tolehkan wajah sedikit ke kiri (~30–45°), kedua mata tetap terlihat.',
  },
];

function getInitialSlots(student: Student): Record<FaceAngleKey, AngleSlotState> {
  const hasFront =
    Array.isArray(student.faceDescriptor) && student.faceDescriptor.length === 128;
  const hasRight =
    Array.isArray(student.faceDescriptorRight) &&
    student.faceDescriptorRight.length === 128;
  const hasLeft =
    Array.isArray(student.faceDescriptorLeft) &&
    student.faceDescriptorLeft.length === 128;

  return {
    front: {
      descriptor: hasFront ? student.faceDescriptor : null,
      previewUrl: hasFront && student.photoDataUrl ? student.photoDataUrl : null,
    },
    right: {
      descriptor: hasRight ? student.faceDescriptorRight ?? null : null,
      previewUrl: null,
    },
    left: {
      descriptor: hasLeft ? student.faceDescriptorLeft ?? null : null,
      previewUrl: null,
    },
  };
}

function getInitialActiveAngle(student: Student): FaceAngleKey {
  if (!Array.isArray(student.faceDescriptor) || student.faceDescriptor.length !== 128) {
    return 'front';
  }
  if (
    !Array.isArray(student.faceDescriptorRight) ||
    student.faceDescriptorRight.length !== 128
  ) {
    return 'right';
  }
  if (
    !Array.isArray(student.faceDescriptorLeft) ||
    student.faceDescriptorLeft.length !== 128
  ) {
    return 'left';
  }
  return 'front';
}

export function FaceEnrollModal({ student, onClose, onSuccess }: FaceEnrollModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activeAngle, setActiveAngle] = useState<FaceAngleKey>(() =>
    getInitialActiveAngle(student)
  );
  const [slots, setSlots] = useState<Record<FaceAngleKey, AngleSlotState>>(() =>
    getInitialSlots(student)
  );

  useEffect(() => {
    let mounted = true;
    loadFaceModels()
      .then(() => {
        if (mounted) setModelsReady(true);
      })
      .catch(() => {
        if (mounted) setErrorMsg('Gagal memuat model pengenalan wajah.');
      });

    return () => {
      mounted = false;
      stopCamera();
    };
  }, []);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  async function startCamera() {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setErrorMsg(
        'Kamera tidak dapat diakses. Pastikan izin kamera aktif atau gunakan unggah foto.'
      );
    }
  }

  function applyCapturedAngle(
    angle: FaceAngleKey,
    descriptor: number[],
    previewUrl: string
  ) {
    const nextSlots: Record<FaceAngleKey, AngleSlotState> = {
      ...slots,
      [angle]: { descriptor, previewUrl },
    };
    setSlots(nextSlots);

    const nextMissing = ANGLE_CONFIG.find(
      (cfg) => cfg.key !== angle && !nextSlots[cfg.key].descriptor
    );
    const meta = ANGLE_CONFIG.find((cfg) => cfg.key === angle)!;

    if (nextMissing) {
      setActiveAngle(nextMissing.key);
      setStatusMsg(
        `Sampel ${meta.label} berhasil direkam. Lanjutkan ke sudut ${nextMissing.label}.`
      );
    } else {
      setStatusMsg(
        'Semua 3 sudut wajah (Depan, Samping Kanan, Samping Kiri) siap disimpan.'
      );
    }
  }

  async function handleCaptureFromCamera() {
    if (!videoRef.current || !modelsReady) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const isFront = activeAngle === 'front';
      const result = await detectSingleFaceDescriptor(
        videoRef.current,
        isFront
          ? { inputSize: 320, scoreThreshold: 0.45 }
          : { inputSize: 416, scoreThreshold: 0.35, retrySideSensitive: true }
      );
      if (!result) {
        setErrorMsg(
          isFront
            ? 'Wajah tampak depan tidak terdeteksi. Hadap lurus ke kamera dengan pencahayaan cukup.'
            : 'Wajah samping tidak terdeteksi. Toleh sedikit saja (~30–45°) agar kedua mata dan kontur wajah tetap terbaca.'
        );
        return;
      }
      applyCapturedAngle(activeAngle, result.descriptor, result.thumbnailDataUrl);
    } catch {
      setErrorMsg('Terjadi kesalahan saat memproses wajah dari kamera.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      await loadFaceModels();
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Gagal memuat gambar'));
      });

      const isFront = activeAngle === 'front';
      const result = await detectSingleFaceDescriptor(
        img,
        isFront
          ? { inputSize: 416, scoreThreshold: 0.4 }
          : { inputSize: 416, scoreThreshold: 0.3, retrySideSensitive: true }
      );
      URL.revokeObjectURL(url);

      if (!result) {
        setErrorMsg(
          isFront
            ? 'Wajah tidak ditemukan di foto tersebut. Gunakan foto tampak depan yang jelas.'
            : 'Wajah samping tidak terdeteksi pada foto. Gunakan foto sudut 3/4 (~30–45°) yang terang.'
        );
        return;
      }

      applyCapturedAngle(activeAngle, result.descriptor, result.thumbnailDataUrl);
    } catch {
      setErrorMsg('Gagal memproses file foto wajah.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleClearAngle(angle: FaceAngleKey) {
    setErrorMsg(null);
    setStatusMsg(null);
    setSlots((prev) => ({
      ...prev,
      [angle]: { descriptor: null, previewUrl: null },
    }));
    setActiveAngle(angle);
  }

  async function handleSaveEnrollment() {
    const frontDescriptor = slots.front.descriptor;
    if (!frontDescriptor || frontDescriptor.length !== 128) {
      setErrorMsg('Sampel tampak depan wajib direkam sebelum menyimpan.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await enrollStudentFace(student.id, {
        frontDescriptor,
        photoDataUrl: slots.front.previewUrl ?? student.photoDataUrl ?? '',
        rightDescriptor: slots.right.descriptor ?? undefined,
        leftDescriptor: slots.left.descriptor ?? undefined,
      });
      stopCamera();
      onSuccess(student.name);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data wajah.');
    } finally {
      setBusy(false);
    }
  }

  const activeMeta = ANGLE_CONFIG.find((c) => c.key === activeAngle)!;
  const capturedCount = ANGLE_CONFIG.filter((c) => Boolean(slots[c.key].descriptor)).length;
  const canSave = Boolean(slots.front.descriptor && slots.front.descriptor.length === 128);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enroll-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 id="enroll-modal-title" className="text-base font-semibold text-slate-900">
                Pendaftaran Wajah 3 Sudut
              </h3>
              <span className="text-xs font-mono font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                {capturedCount}/3 sudut
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {student.name} · NIS {student.nis} · {student.className}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {statusMsg && !errorMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* 3 Angle Slot Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {ANGLE_CONFIG.map((cfg) => {
              const slot = slots[cfg.key];
              const isCaptured = Boolean(slot.descriptor && slot.descriptor.length === 128);
              const isActive = activeAngle === cfg.key;

              return (
                <div
                  key={cfg.key}
                  onClick={() => setActiveAngle(cfg.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveAngle(cfg.key);
                    }
                  }}
                  className={`relative p-3 rounded-lg border text-left transition-all cursor-pointer ${
                    isActive
                      ? 'border-blue-700 bg-blue-50/50 ring-1 ring-blue-700'
                      : isCaptured
                        ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-300'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {slot.previewUrl ? (
                        <img
                          src={slot.previewUrl}
                          alt={cfg.label}
                          className="w-10 h-10 rounded-md object-cover border border-slate-200 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div
                          className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 border ${
                            isCaptured
                              ? 'bg-emerald-100 border-emerald-200 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-400'
                          }`}
                        >
                          {isCaptured ? (
                            <UserCheck className="w-5 h-5" />
                          ) : (
                            <span className="text-xs font-mono font-semibold">{cfg.step}</span>
                          )}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {cfg.step}. {cfg.label}
                        </p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            isCaptured
                              ? 'text-emerald-700 font-medium'
                              : cfg.required
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {isCaptured
                            ? 'Vektor 128-D terisi'
                            : cfg.required
                              ? 'Wajib direkam'
                              : 'Opsional (akurasi+)'}
                        </p>
                      </div>
                    </div>

                    {isCaptured && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClearAngle(cfg.key);
                        }}
                        title={`Hapus sampel ${cfg.label}`}
                        aria-label={`Hapus sampel ${cfg.label}`}
                        className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Angle Capture Panel */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Target Aktif: {activeMeta.step}. {activeMeta.label}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">{activeMeta.guide}</p>
              </div>
              {slots[activeAngle].descriptor && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Sudah terisi (bisa rekam ulang)
                </span>
              )}
            </div>

            <div className="relative aspect-video bg-slate-900 rounded-lg overflow-hidden flex items-center justify-center border border-slate-200">
              <video
                ref={videoRef}
                muted
                playsInline
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />
              {cameraActive && (
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent px-4 py-3 text-white">
                  <p className="text-xs font-semibold">
                    Sudut: {activeMeta.label}
                  </p>
                  <p className="text-[11px] text-slate-200 mt-0.5">{activeMeta.guide}</p>
                </div>
              )}
              {!cameraActive && (
                <div className="text-center px-6 py-8">
                  <Camera className="w-10 h-10 text-slate-500 mx-auto mb-3" />
                  <p className="text-sm text-slate-200 font-medium">
                    Buka webcam untuk merekam Depan, Samping Kanan, dan Samping Kiri berurutan
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {modelsReady
                      ? 'Model pengenalan wajah siap digunakan'
                      : 'Memuat model pengenalan wajah...'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startCamera}
                  disabled={!modelsReady || busy}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Camera className="w-4 h-4" />
                  Buka Webcam
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleCaptureFromCamera}
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                    Ambil {activeMeta.shortLabel}
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Matikan Webcam
                  </button>
                </>
              )}

              <label className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
                <Upload className="w-4 h-4" />
                Unggah Foto ({activeMeta.shortLabel})
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadFile}
                  disabled={!modelsReady || busy}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
          <p className="text-xs text-slate-500">
            Tips: Untuk samping kanan/kiri, tolehkan wajah ~30–45° agar fitur wajah tetap terbaca akurat.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSaveEnrollment}
              disabled={!canSave || busy}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Simpan Wajah ({capturedCount}/3 Sudut)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
