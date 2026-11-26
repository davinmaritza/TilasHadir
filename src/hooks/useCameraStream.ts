import { useCallback, useEffect, useRef, useState } from 'react';

interface UseCameraStreamOptions {
  idealWidth?: number;
  idealHeight?: number;
  permissionErrorMessage?: string;
}

/** Manage webcam MediaStream lifecycle with automatic track cleanup on unmount. */
export function useCameraStream(options?: UseCameraStreamOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const idealWidth = options?.idealWidth ?? 1280;
  const idealHeight = options?.idealHeight ?? 720;
  const fallbackErr =
    options?.permissionErrorMessage ??
    'Kamera tidak terdeteksi atau akses ditolak browser. Pastikan izin kamera aktif dan halaman diakses lewat HTTPS/localhost.';

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(fallbackErr);
      return false;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: idealWidth },
          height: { ideal: idealHeight },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      return true;
    } catch {
      setCameraError(fallbackErr);
      return false;
    }
  }, [fallbackErr, idealHeight, idealWidth, stopCamera]);

  useEffect(() => stopCamera, [stopCamera]);

  return {
    videoRef,
    cameraActive,
    cameraError,
    setCameraError,
    startCamera,
    stopCamera,
  };
}
