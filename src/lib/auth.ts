import { createHash, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SignJWT, jwtVerify } from 'jose';
import { isActiveAdminAccount } from '@/lib/admin-accounts';

export const SESSION_COOKIE = 'frida_session';
const SESSION_DAYS = 7;

export type Role = 'admin' | 'staff';

export type Session = {
  role: Role;
  id: number | null;
  email: string;
  name: string;
};

function getSecret(): Uint8Array {
  const raw =
    process.env.AUTH_SECRET?.trim() ||
    (process.env.ADMIN_PASSWORD ? `frida-hr-session:${process.env.ADMIN_PASSWORD}` : '');
  if (!raw) {
    throw new Error('AUTH_SECRET or ADMIN_PASSWORD is not set.');
  }
  return new TextEncoder().encode(raw);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeLogin(value: string): string {
  const trimmed = value.trim();
  if (trimmed.includes('@')) return normalizeEmail(trimmed);
  return trimmed.replace(/\s+/g, '');
}

export function adminEmail(): string {
  return normalizeEmail(process.env.ADMIN_EMAIL || '');
}

export function adminName(): string {
  return process.env.ADMIN_NAME?.trim() || 'Admin';
}

function safeEqual(a: string, b: string): boolean {
  const left = createHash('sha256').update(a).digest();
  const right = createHash('sha256').update(b).digest();
  return timingSafeEqual(left, right);
}

export function checkAdminCredentials(email: string, password: string): boolean {
  const configuredEmail = adminEmail();
  const configuredPassword = process.env.ADMIN_PASSWORD || '';
  if (!configuredEmail || !configuredPassword) return false;
  return safeEqual(normalizeEmail(email), configuredEmail) && safeEqual(password, configuredPassword);
}

export async function isAdminAccountActive(email: string): Promise<boolean> {
  const normalized = normalizeEmail(email || '');
  if (!normalized) return false;
  const configured = adminEmail();
  if (configured && normalized === configured && process.env.ADMIN_PASSWORD) return true;
  return isActiveAdminAccount(normalized);
}

export async function createSessionToken(session: Session): Promise<string> {
  return new SignJWT({
    role: session.role,
    id: session.id,
    email: session.email,
    name: session.name,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(getSecret());
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (payload.role !== 'admin' && payload.role !== 'staff') return null;
    return {
      role: payload.role,
      id: typeof payload.id === 'number' ? payload.id : null,
      email: typeof payload.email === 'string' ? payload.email : '',
      name: typeof payload.name === 'string' ? payload.name : 'User',
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(session: Session): Promise<void> {
  const token = await createSessionToken(session);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
    path: '/',
    maxAge: 0,
  });
}

export async function requireAdminPage(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role !== 'admin') redirect('/staff');
  let active = false;
  try {
    active = await isAdminAccountActive(session.email);
  } catch {
    active = false;
  }
  if (!active) redirect('/login');
  return session;
}

export async function requireStaffPage(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role !== 'staff') redirect('/admin');
  return session;
}
