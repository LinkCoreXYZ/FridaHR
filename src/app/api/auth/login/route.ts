import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import {
  adminEmail,
  adminName,
  checkAdminCredentials,
  normalizeEmail,
  setSessionCookie,
} from '@/lib/auth';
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
    const email = normalizeEmail(typeof body.email === 'string' ? body.email : '');
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      throw new HttpError('Enter your email and password.', 400);
    }
    if (email.length > 254 || password.length > 200) {
      throw new HttpError('Email or password is not correct.', 401);
    }

    const adminConfigured = Boolean(adminEmail() && process.env.ADMIN_PASSWORD);
    if (adminConfigured && checkAdminCredentials(email, password)) {
      await setSessionCookie({
        role: 'admin',
        id: null,
        email,
        name: adminName(),
      });
      return NextResponse.json({ ok: true, role: 'admin', redirect: '/admin' });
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
    }>('SELECT id, name, email, password_hash, active FROM employees WHERE email = $1', [email]);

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
