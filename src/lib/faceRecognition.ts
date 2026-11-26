import * as faceapi from '@vladmandic/face-api';
import { findBestStudentMatch, getEnrolledAngleCount, type FaceMatchResult } from './faceMatcher';

export { findBestStudentMatch, getEnrolledAngleCount, type FaceMatchResult };

let modelsLoaded = false;
let modelsLoadingPromise: Promise<void> | null = null;

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectedFaceResult {
  descriptor: number[];
  box: FaceBox;
  thumbnailDataUrl: string;
}

export interface DetectSingleFaceOptions {
  inputSize?: 320 | 416;
  scoreThreshold?: number;
  retrySideSensitive?: boolean;
}

export interface CaptureFaceOptions {
  outputSize?: number;
  paddingRatio?: number;
  squareBox?: boolean;
  verticalBias?: number;
  quality?: number;
}

export async function loadFaceModels(): Promise<void> {
  if (modelsLoaded) return;
  if (modelsLoadingPromise) return modelsLoadingPromise;

  modelsLoadingPromise = (async () => {
    const modelUrl = '/models';
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
      faceapi.nets.faceLandmark68Net.loadFromUri(modelUrl),
      faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl),
    ]);
    modelsLoaded = true;
  })();

  try {
    await modelsLoadingPromise;
  } catch (err) {
    modelsLoadingPromise = null;
    throw err;
  }
}

export function areModelsLoaded(): boolean {
  return modelsLoaded;
}

/** Crop a face region from video/image/canvas into a square JPEG data URL. */
export function captureFaceSnapshot(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: FaceBox,
  options?: CaptureFaceOptions
): string {
  const sourceWidth = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const sourceHeight = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!sourceWidth || !sourceHeight) return '';

  const outputSize = options?.outputSize ?? 160;
  const quality = options?.quality ?? 0.72;

  let sx: number;
  let sy: number;
  let sw: number;
  let sh: number;

  if (options?.squareBox) {
    const size = Math.max(box.width, box.height) * (1 + (options.paddingRatio ?? 0.6));
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2 - box.height * (options.verticalBias ?? 0.05);
    const clampedSize = Math.min(size, sourceWidth, sourceHeight);
    sx = Math.max(0, Math.min(sourceWidth - clampedSize, cx - clampedSize / 2));
    sy = Math.max(0, Math.min(sourceHeight - clampedSize, cy - clampedSize / 2));
    sw = clampedSize;
    sh = clampedSize;
  } else {
    const padRatio = options?.paddingRatio ?? 0.25;
    const padX = box.width * padRatio;
    const padY = box.height * padRatio;
    sx = Math.max(0, box.x - padX);
    sy = Math.max(0, box.y - padY);
    sw = Math.min(sourceWidth - sx, box.width + padX * 2);
    sh = Math.min(sourceHeight - sy, box.height + padY * 2);
  }

  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outputSize, outputSize);
  return canvas.toDataURL('image/jpeg', quality);
}

export function captureCroppedThumbnail(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: FaceBox
): string {
  return captureFaceSnapshot(source, box, { outputSize: 160, paddingRatio: 0.25, quality: 0.72 });
}

export async function detectSingleFaceDescriptor(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  options?: DetectSingleFaceOptions
): Promise<DetectedFaceResult | null> {
  await loadFaceModels();

  const inputSize = options?.inputSize ?? 320;
  const scoreThreshold = options?.scoreThreshold ?? 0.45;

  let detection = await faceapi
    .detectSingleFace(
      input,
      new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold })
    )
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection && options?.retrySideSensitive) {
    detection = await faceapi
      .detectSingleFace(
        input,
        new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.3 })
      )
      .withFaceLandmarks()
      .withFaceDescriptor();
  }

  if (!detection) return null;

  const box: FaceBox = {
    x: detection.detection.box.x,
    y: detection.detection.box.y,
    width: detection.detection.box.width,
    height: detection.detection.box.height,
  };

  const descriptor = Array.from(detection.descriptor).map((v) => Number(v.toFixed(6)));
  const thumbnailDataUrl = captureCroppedThumbnail(input, box);

  return { descriptor, box, thumbnailDataUrl };
}

export async function detectAllFacesInFrame(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): Promise<Array<{ descriptor: Float32Array; box: FaceBox }>> {
  await loadFaceModels();

  const detections = await faceapi
    .detectAllFaces(
      input,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  return detections.map((det) => ({
    descriptor: det.descriptor,
    box: {
      x: det.detection.box.x,
      y: det.detection.box.y,
      width: det.detection.box.width,
      height: det.detection.box.height,
    },
  }));
}
