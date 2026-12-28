import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import {
  createAdminAccount,
  findAdminAccount,
  listAdminAccounts,
} from '@/lib/admin-accounts';
import { requireAdminApi } from '@/lib/api-auth';
import { adminEmail, adminName, normalizeEmail } from '@/lib/auth';
import { query } from '@/lib/db';
import { handleError, HttpError, readJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AdminBody = {
  name?: unknown;
  email?: unknown;
  password?: unknown;
};

export async function GET() {
  try {
    const session = await requireAdminApi();
    const primaryEmail = adminEmail();
    const currentEmail = normalizeEmail(session.email || '');

    const admins: Array<{
      id: number | null;
      name: string;
      email: string;
      primary: boolean;
      image: string | null;
      createdAt: string | null;
      you: boolean;
    }> = [];

    if (primaryEmail) {
      let primaryName = process.env.ADMIN_NAME?.trim() || 'Admin';
      let primaryImage: string | null = null;
      const profileRows = await query<{ name: string; profile_picture: string }>(
        'SELECT name, profile_picture FROM admin_profiles WHERE email = $1',
        [primaryEmail]
      );
      if (profileRows[0]?.name) primaryName = profileRows[0].name;
      primaryImage = profileRows[0]?.profile_picture || null;
      admins.push({
        id: null,
        name: primaryName || adminName(),
        email: primaryEmail,
        primary: true,
        image: primaryImage,
        createdAt: null,
        you: currentEmail === primaryEmail,
      });
    }

    const accounts = await listAdminAccounts();
    for (const account of accounts) {
      admins.push({
        id: account.id,
        name: account.name,
        email: account.email,
        primary: false,
        image: account.image,
        createdAt: account.createdAt,
        you: currentEmail === normalizeEmail(account.email),
      });
    }

    return NextResponse.json({ admins, currentEmail });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdminApi();
    const body = await readJson<AdminBody>(request);

    const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
    if (name.length < 2) throw new HttpError('Enter the admin’s full name.', 400);
    if (name.length > 80) throw new HttpError('Keep the name under 80 characters.', 400);

    const email = normalizeEmail(typeof body.email === 'string' ? body.email : '');
    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      throw new HttpError('Enter a valid email address.', 400);
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8) throw new HttpError('Create a password with at least 8 characters.', 400);
    if (password.length > 72) throw new HttpError('Password must be 72 characters or fewer.', 400);

    if (email === adminEmail()) {
      throw new HttpError('This email already belongs to the primary admin.', 409);
    }
    if (await findAdminAccount(email)) {
      throw new HttpError('An admin with this email already exists.', 409);
    }

    const staffRows = await query<{ id: number }>('SELECT id FROM employees WHERE lower(email) = $1', [email]);
    if (staffRows.length > 0) {
      throw new HttpError('This email belongs to a staff account. Use a different email for the admin.', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let account;
    try {
      account = await createAdminAccount({ name, email, passwordHash });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new HttpError('An admin with this email already exists.', 409);
      }
      throw error;
    }

    return NextResponse.json(
      {
        ok: true,
        admin: {
          id: account.id,
          name: account.name,
          email: account.email,
          primary: false,
          image: null,
          createdAt: account.createdAt,
          you: false,
        },
        message: `${name} is now an admin.`,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleError(error);
  }
}
