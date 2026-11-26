import { api } from './api';
import type { SessionUser } from '../types/attendance';

export const SCHOOL_AUTH_DOMAIN = 'smkn13bandung.sch.id';
export const BOOTSTRAPPED_ADMIN_USERNAME = 'admin';
export const PASSWORD_MIN = 8;

export function usernameToAuthEmail(usernameOrEmail: string): string {
  const clean = usernameOrEmail.trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  const slug = clean.replace(/[^a-z0-9._-]/g, '');
  return slug ? `${slug}@${SCHOOL_AUTH_DOMAIN}` : '';
}

export function authEmailToUsername(email?: string | null): string {
  if (!email) return '';
  const lower = email.toLowerCase();
  const suffix = `@${SCHOOL_AUTH_DOMAIN}`;
  return lower.endsWith(suffix) ? lower.slice(0, -suffix.length) : lower;
}

export function validatePassword(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Password minimal ${PASSWORD_MIN} karakter.`;
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password harus mengandung huruf dan angka.';
  return null;
}

export async function fetchAuthStatus(): Promise<{ needsSetup: boolean }> {
  return api('GET', '/auth/status');
}

export async function fetchCurrentUser(): Promise<SessionUser | null> {
  try {
    const r = await api<{ user: SessionUser }>('GET', '/auth/me', undefined, { silent401: true });
    return r.user;
  } catch (err) {
    if ((err as { status?: number }).status === 401) return null;
    throw err;
  }
}

export async function login(username: string, password: string): Promise<SessionUser> {
  const r = await api<{ user: SessionUser }>('POST', '/auth/login', { username, password }, { silent401: true });
  return r.user;
}

export async function setupFirstAdmin(displayName: string, password: string): Promise<SessionUser> {
  const r = await api<{ user: SessionUser }>('POST', '/auth/setup', { displayName, password });
  return r.user;
}

export async function logout(): Promise<void> {
  await api('POST', '/auth/logout').catch(() => undefined);
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await api('POST', '/auth/change-password', { currentPassword, newPassword });
}

/** Admin membuat akun Guru (pengganti createAccountViaSecondaryApp Firebase). */
export async function createAccount(params: {
  usernameOrEmail: string;
  password: string;
  displayName: string;
  role?: 'admin' | 'teacher';
}): Promise<{ uid: string; email: string; username: string }> {
  const username = authEmailToUsername(usernameToAuthEmail(params.usernameOrEmail));
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw new Error('Username 3-40 karakter: huruf kecil, angka, titik, garis bawah, atau strip.');
  }
  const pwErr = validatePassword(params.password);
  if (pwErr) throw new Error(pwErr);
  const r = await api<{ uid: string; email: string; username: string }>('POST', '/users', {
    username,
    password: params.password,
    displayName: params.displayName.trim().slice(0, 80) || username,
    role: params.role,
  });
  return r;
}
