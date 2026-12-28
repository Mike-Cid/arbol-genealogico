import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type Role = 'admin' | 'family';
export const SESSION_COOKIE = 'session';
export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const digest = (text: string) => createHash('sha256').update(text).digest();
const isSame = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

function credentials(role: Role) {
  const { ADMIN_USER, ADMIN_PASSWORD, FAMILY_USER, FAMILY_PASSWORD } = process.env;
  return role === 'admin'
    ? { user: ADMIN_USER, password: ADMIN_PASSWORD }
    : { user: FAMILY_USER, password: FAMILY_PASSWORD };
}

export function checkLogin(user: string, password: string): Role | null {
  for (const role of ['admin', 'family'] as const) {
    const expected = credentials(role);
    if (!expected.user || !expected.password) continue;
    if (isSame(user, expected.user) && isSame(password, expected.password)) return role;
  }
  return null;
}

// The password is part of the key, so changing it in .env signs everyone out.
function sign(payload: string, role: Role) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is not set');
  return createHmac('sha256', `${secret}:${credentials(role).password}`).update(payload).digest('hex');
}

export function createSession(role: Role): string {
  const payload = `${role}.${Date.now() + SESSION_SECONDS * 1000}`;
  return `${payload}.${sign(payload, role)}`;
}

export function readSession(token: string | undefined): Role | null {
  const [role, expires, signature] = token?.split('.') ?? [];
  if ((role !== 'admin' && role !== 'family') || !signature) return null;
  if (!isSame(signature, sign(`${role}.${expires}`, role)) || Number(expires) < Date.now()) return null;
  return role;
}
