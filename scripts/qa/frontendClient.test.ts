import { describe, expect, test } from 'bun:test';
import {
  authEmailToUsername,
  PASSWORD_MIN,
  usernameToAuthEmail,
  validatePassword,
} from '../../src/lib/auth';
import {
  addDaysToKey,
  getLocalDateKey,
  getLocalTimeStr,
  isUserBootstrappedAdmin,
  normalizeTeacherEmails,
} from '../../src/lib/dataService';

describe('frontend auth & dataService helpers', () => {
  test('maps usernames and school auth emails consistently', () => {
    expect(usernameToAuthEmail('  Guru.RPL  ')).toBe('guru.rpl@smkn13bandung.sch.id');
    expect(usernameToAuthEmail('guru.rpl@smkn13bandung.sch.id')).toBe(
      'guru.rpl@smkn13bandung.sch.id'
    );
    expect(authEmailToUsername('guru.rpl@smkn13bandung.sch.id')).toBe('guru.rpl');
    expect(authEmailToUsername(null)).toBe('');
  });

  test('validatePassword matches backend password complexity requirements', () => {
    expect(PASSWORD_MIN).toBe(8);
    expect(validatePassword('Abc12345')).toBeNull();
    expect(validatePassword('short1')).toContain('8');
    expect(validatePassword('OnlyLettersHere')).toContain('huruf dan angka');
    expect(validatePassword('12345678')).toContain('huruf dan angka');
  });

  test('normalizeTeacherEmails deduplicates, normalizes, and filters invalid entries', () => {
    expect(
      normalizeTeacherEmails([
        'Guru.A',
        'guru.a@smkn13bandung.sch.id',
        '  GURU.B  ',
        '',
        '!!!',
        'a@',
      ])
    ).toEqual(['guru.a@smkn13bandung.sch.id', 'guru.b@smkn13bandung.sch.id']);
  });

  test('formats Asia/Jakarta date/time keys and identifies super admin', () => {
    const fixed = new Date('2026-11-26T00:05:09.000Z'); // 07:05:09 WIB
    expect(getLocalDateKey(fixed)).toBe('2026-11-26');
    expect(getLocalTimeStr(fixed)).toBe('07:05:09');
    expect(addDaysToKey('2026-11-26', -61)).toBe('2026-09-26');

    expect(isUserBootstrappedAdmin(null)).toBe(false);
    expect(
      isUserBootstrappedAdmin({
        uid: '1',
        username: 'guru',
        email: 'guru@smkn13bandung.sch.id',
        displayName: 'Guru',
        role: 'admin',
        isSuperAdmin: false,
      })
    ).toBe(false);
    expect(
      isUserBootstrappedAdmin({
        uid: '2',
        username: 'admin',
        email: 'admin@smkn13bandung.sch.id',
        displayName: 'Admin',
        role: 'admin',
        isSuperAdmin: true,
      })
    ).toBe(true);
  });
});
