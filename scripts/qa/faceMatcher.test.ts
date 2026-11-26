import { describe, expect, test } from 'bun:test';
import { findBestStudentMatch, getEnrolledAngleCount } from '../../src/lib/faceMatcher';
import type { Student } from '../../src/types/attendance';

function makeVec(base: number): number[] {
  return Array.from({ length: 128 }, (_, i) => (i === 0 ? base : 0));
}

function makeStudent(overrides: Partial<Student> & { id: string; name: string }): Student {
  return {
    nis: '1001',
    className: 'XI RPL 1',
    major: 'RPL',
    active: true,
    faceDescriptor: makeVec(0),
    photoDataUrl: '',
    ownerId: 'admin',
    ...overrides,
  };
}

describe('faceMatcher', () => {
  test('getEnrolledAngleCount counts valid 128-d descriptors', () => {
    const s = makeStudent({
      id: '1',
      name: 'Andi',
      faceDescriptor: makeVec(0.1),
      faceDescriptorRight: makeVec(0.2),
      faceDescriptorLeft: [1, 2, 3],
    });
    expect(getEnrolledAngleCount(s)).toBe(2);
  });

  test('matches closest student across front/right/left angles and skips inactive students', () => {
    const inactive = makeStudent({ id: '0', name: 'Nonaktif', active: false, faceDescriptor: makeVec(0.5) });
    const budi = makeStudent({
      id: '1',
      name: 'Budi',
      faceDescriptor: makeVec(0.0),
      faceDescriptorRight: makeVec(0.49),
    });
    const citra = makeStudent({ id: '2', name: 'Citra', faceDescriptor: makeVec(0.9) });
    const students = [inactive, budi, citra];

    const query = new Float32Array(makeVec(0.5));
    const match = findBestStudentMatch(query, students, 0.5);
    expect(match).not.toBeNull();
    expect(match!.student.id).toBe('1');
    expect(match!.matchedAngle).toBe('right');
    expect(match!.distance).toBeCloseTo(0.01, 4);
    expect(match!.confidence).toBe(99);
  });

  test('returns null when best distance exceeds threshold', () => {
    const students = [makeStudent({ id: '1', name: 'Budi', faceDescriptor: makeVec(0) })];
    const far = new Float32Array(makeVec(0.8));
    expect(findBestStudentMatch(far, students, 0.5)).toBeNull();
  });
});
