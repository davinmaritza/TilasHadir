import * as faceapi from '@vladmandic/face-api';
import type { FaceAngleKey, Student } from '../types/attendance';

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

export interface FaceMatchResult {
  student: Student;
  distance: number;
  confidence: number;
  matchedAngle: FaceAngleKey;
}

export interface DetectSingleFaceOptions {
  inputSize?: 320 | 416;
  scoreThreshold?: number;
  retrySideSensitive?: boolean;
}

export function getEnrolledAngleCount(student: Student): number {
  let count = 0;
  if (Array.isArray(student.faceDescriptor) && student.faceDescriptor.length === 128) {
    count += 1;
  }
  if (
    Array.isArray(student.faceDescriptorRight) &&
    student.faceDescriptorRight.length === 128
  ) {
    count += 1;
  }
  if (
    Array.isArray(student.faceDescriptorLeft) &&
    student.faceDescriptorLeft.length === 128
  ) {
    count += 1;
  }
  return count;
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

export function captureCroppedThumbnail(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: FaceBox
): string {
  const sourceWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const sourceHeight =
    source instanceof HTMLVideoElement ? source.videoHeight : source.height;

  if (!sourceWidth || !sourceHeight) return '';

  const padX = box.width * 0.25;
  const padY = box.height * 0.25;
  const sx = Math.max(0, box.x - padX);
  const sy = Math.max(0, box.y - padY);
  const sw = Math.min(sourceWidth - sx, box.width + padX * 2);
  const sh = Math.min(sourceHeight - sy, box.height + padY * 2);

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, 160, 160);
  return canvas.toDataURL('image/jpeg', 0.72);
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

  const descriptor = Array.from(detection.descriptor).map((v) =>
    Number(v.toFixed(6))
  );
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

export function findBestStudentMatch(
  descriptor: Float32Array | number[],
  students: Student[],
  threshold: number
): FaceMatchResult | null {
  const enrolled = students.filter(
    (s) => s.active && Array.isArray(s.faceDescriptor) && s.faceDescriptor.length === 128
  );
  if (enrolled.length === 0) return null;

  const queryVec = descriptor instanceof Float32Array ? descriptor : new Float32Array(descriptor);

  let bestStudent: Student | null = null;
  let bestDistance = Infinity;
  let bestAngle: FaceAngleKey = 'front';

  for (const student of enrolled) {
    const angleVectors: Array<{ angle: FaceAngleKey; vec: number[] }> = [
      { angle: 'front', vec: student.faceDescriptor },
    ];
    if (
      Array.isArray(student.faceDescriptorRight) &&
      student.faceDescriptorRight.length === 128
    ) {
      angleVectors.push({ angle: 'right', vec: student.faceDescriptorRight });
    }
    if (
      Array.isArray(student.faceDescriptorLeft) &&
      student.faceDescriptorLeft.length === 128
    ) {
      angleVectors.push({ angle: 'left', vec: student.faceDescriptorLeft });
    }

    for (const candidate of angleVectors) {
      const targetVec = new Float32Array(candidate.vec);
      const dist = faceapi.euclideanDistance(queryVec, targetVec);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestStudent = student;
        bestAngle = candidate.angle;
      }
    }
  }

  if (!bestStudent || bestDistance > threshold) {
    return null;
  }

  const confidence = Math.max(
    0,
    Math.min(100, Math.round((1 - bestDistance / 1.0) * 100))
  );

  return {
    student: bestStudent,
    distance: bestDistance,
    confidence,
    matchedAngle: bestAngle,
  };
}
