import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import {
  adminEmail,
  adminName,
  checkAdminCredentials,
  normalizeEmail,
  normalizeLogin,
  setSessionCookie,
} from '@/lib/auth';
import { findAdminAccount } from '@/lib/admin-accounts';
import { query } from '@/lib/db';
import { handleError, HttpError, readJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type LoginBody = {
  email?: unknown;
  password?: unknown;
};

export async function POST(request: Request) {
  try {
    const body = await readJson<LoginBody>(request);
    const login = normalizeLogin(typeof body.email === 'string' ? body.email : '');
    const password = typeof body.password === 'string' ? body.password : '';

    if (!login || !password) {
      throw new HttpError('Enter your email or mobile number and password.', 400);
    }
    if (login.length > 254 || password.length > 200) {
      throw new HttpError('Email or password is not correct.', 401);
    }

    const loginEmail = normalizeEmail(login);
    const configuredAdminEmail = adminEmail();
    const adminConfigured = Boolean(configuredAdminEmail && process.env.ADMIN_PASSWORD);
    const isAdminLogin = adminConfigured && loginEmail === configuredAdminEmail;

    if (isAdminLogin) {
      const profileRows = await query<{ name: string; password_hash: string | null }>(
        'SELECT name, password_hash FROM admin_profiles WHERE email = $1',
        [configuredAdminEmail]
      );
      const profile = profileRows[0];
      let passwordMatches = false;
      if (profile?.password_hash) {
        passwordMatches = await bcrypt.compare(password, profile.password_hash);
      } else {
        passwordMatches = checkAdminCredentials(login, password);
      }
      if (passwordMatches) {
        await setSessionCookie({
          role: 'admin',
          id: null,
          email: configuredAdminEmail,
          name: profile?.name || adminName(),
        });
        return NextResponse.json({ ok: true, role: 'admin', redirect: '/admin' });
      }
    }

    // Admins added inside the app.
    if (login.includes('@')) {
      const adminAccount = await findAdminAccount(loginEmail);
      if (adminAccount) {
        const matches = await bcrypt.compare(password, adminAccount.password_hash);
        if (!matches) {
          throw new HttpError('Email or password is not correct.', 401);
        }
        if (!adminAccount.active) {
          throw new HttpError('This account is paused. Please contact your admin.', 403);
        }
        const profileRows = await query<{ name: string }>(
          'SELECT name FROM admin_profiles WHERE email = $1',
          [loginEmail]
        );
        await setSessionCookie({
          role: 'admin',
          id: adminAccount.id,
          email: adminAccount.email,
          name: profileRows[0]?.name || adminAccount.name,
        });
        return NextResponse.json({ ok: true, role: 'admin', redirect: '/admin' });
      }
    }

    // If the admin settings are missing, give a clear setup hint instead of a silent failure.
    if (!adminConfigured && process.env.DATABASE_URL === undefined) {
      throw new HttpError('Login is not set up yet. Add ADMIN_EMAIL, ADMIN_PASSWORD and DATABASE_URL in your environment.', 500);
    }

    const rows = await query<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
      active: boolean;
    }>('SELECT id, name, email, password_hash, active FROM employees WHERE email = $1', [login]);

    const employee = rows[0];
    if (!employee) {
      throw new HttpError('Email or password is not correct.', 401);
    }

    const matches = await bcrypt.compare(password, employee.password_hash);
    if (!matches) {
      throw new HttpError('Email or password is not correct.', 401);
    }
    if (!employee.active) {
      throw new HttpError('This account is paused. Please contact your admin.', 403);
    }

    await setSessionCookie({
      role: 'staff',
      id: employee.id,
      email: employee.email,
      name: employee.name,
    });
    return NextResponse.json({ ok: true, role: 'staff', redirect: '/staff' });
  } catch (error) {
    return handleError(error);
  }
}
