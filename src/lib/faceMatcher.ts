import type { FaceAngleKey, Student } from '../types/attendance';

export interface FaceMatchResult {
  student: Student;
  distance: number;
  confidence: number;
  matchedAngle: FaceAngleKey;
}

interface CachedAngleVector {
  angle: FaceAngleKey;
  vec: Float32Array;
}

// Cache Float32Array conversion per array reference so video frame scans do not re-allocate every 550ms.
const float32Cache = new WeakMap<number[], Float32Array>();
const studentIndexCache = new WeakMap<Student[], Array<{ student: Student; angles: CachedAngleVector[] }>>();

function toFloat32(vec: number[]): Float32Array {
  let cached = float32Cache.get(vec);
  if (!cached) {
    cached = new Float32Array(vec);
    float32Cache.set(vec, cached);
  }
  return cached;
}

export function euclideanDistance(a: Float32Array | number[], b: Float32Array | number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export function getEnrolledAngleCount(student: Student): number {
  let count = 0;
  if (Array.isArray(student.faceDescriptor) && student.faceDescriptor.length === 128) {
    count += 1;
  }
  if (Array.isArray(student.faceDescriptorRight) && student.faceDescriptorRight.length === 128) {
    count += 1;
  }
  if (Array.isArray(student.faceDescriptorLeft) && student.faceDescriptorLeft.length === 128) {
    count += 1;
  }
  return count;
}

function getIndexedStudents(students: Student[]) {
  let indexed = studentIndexCache.get(students);
  if (indexed) return indexed;

  indexed = [];
  for (const student of students) {
    if (!student.active || !Array.isArray(student.faceDescriptor) || student.faceDescriptor.length !== 128) {
      continue;
    }
    const angles: CachedAngleVector[] = [{ angle: 'front', vec: toFloat32(student.faceDescriptor) }];
    if (Array.isArray(student.faceDescriptorRight) && student.faceDescriptorRight.length === 128) {
      angles.push({ angle: 'right', vec: toFloat32(student.faceDescriptorRight) });
    }
    if (Array.isArray(student.faceDescriptorLeft) && student.faceDescriptorLeft.length === 128) {
      angles.push({ angle: 'left', vec: toFloat32(student.faceDescriptorLeft) });
    }
    indexed.push({ student, angles });
  }

  studentIndexCache.set(students, indexed);
  return indexed;
}

/** Match a 128-d face descriptor against active enrolled students using cached Float32 vectors. */
export function findBestStudentMatch(
  descriptor: Float32Array | number[],
  students: Student[],
  threshold: number
): FaceMatchResult | null {
  const enrolled = getIndexedStudents(students);
  if (enrolled.length === 0) return null;

  const queryVec = descriptor instanceof Float32Array ? descriptor : toFloat32(descriptor);

  let bestStudent: Student | null = null;
  let bestDistance = Infinity;
  let bestAngle: FaceAngleKey = 'front';

  for (const entry of enrolled) {
    for (const candidate of entry.angles) {
      const dist = euclideanDistance(queryVec, candidate.vec);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestStudent = entry.student;
        bestAngle = candidate.angle;
      }
    }
  }

  if (!bestStudent || bestDistance > threshold) {
    return null;
  }

  const confidence = Math.max(0, Math.min(100, Math.round((1 - bestDistance) * 100)));

  return {
    student: bestStudent,
    distance: bestDistance,
    confidence,
    matchedAngle: bestAngle,
  };
}
