import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/api-auth';
import { query } from '@/lib/db';
import { todayInTz } from '@/lib/dates';
import { handleError, HttpError, parseId, readJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type StaffPatchBody = {
  name?: unknown;
  password?: unknown;
  jobTitle?: unknown;
  phone?: unknown;
  monthlySalary?: unknown;
  joinedAt?: unknown;
  active?: unknown;
};

type EmployeeDbRow = {
  id: number;
  name: string;
  email: string;
  job_title: string;
  phone: string;
  monthly_salary: number;
  joined_at: string;
  active: boolean;
  created_at: string;
};

function mapEmployee(row: EmployeeDbRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    jobTitle: row.job_title,
    phone: row.phone,
    monthlySalary: Number(row.monthly_salary),
    joinedAt: row.joined_at,
    active: row.active,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminApi();
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const body = await readJson<StaffPatchBody>(request);
    const today = todayInTz();

    const existingRows = await query<EmployeeDbRow>(
      `SELECT id, name, email, job_title, phone, monthly_salary::float8 AS monthly_salary,
              to_char(joined_at, 'YYYY-MM-DD') AS joined_at, active, created_at
       FROM employees WHERE id = $1`,
      [id]
    );
    const existing = existingRows[0];
    if (!existing) throw new HttpError('That staff member was not found.', 404);

    let name = existing.name;
    if (body.name !== undefined) {
      const next = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
      if (next.length < 2) throw new HttpError('Enter the staff member’s full name.', 400);
      if (next.length > 80) throw new HttpError('Keep the name under 80 characters.', 400);
      name = next;
    }

    let jobTitle = existing.job_title;
    if (body.jobTitle !== undefined) {
      const next = typeof body.jobTitle === 'string' ? body.jobTitle.trim().replace(/\s+/g, ' ') : '';
      if (next.length > 80) throw new HttpError('Keep the job title under 80 characters.', 400);
      jobTitle = next || 'Team member';
    }

    let phone = existing.phone;
    if (body.phone !== undefined) {
      const next = typeof body.phone === 'string' ? body.phone.trim() : '';
      if (next.length > 40) throw new HttpError('Keep the phone number under 40 characters.', 400);
      phone = next;
    }

    let monthlySalary = Number(existing.monthly_salary);
    if (body.monthlySalary !== undefined) {
      const next = Number(body.monthlySalary);
      if (!Number.isFinite(next) || next < 0) {
        throw new HttpError('Monthly salary must be zero or a positive number.', 400);
      }
      if (next > 1_000_000_000) throw new HttpError('That monthly salary is too large.', 400);
      monthlySalary = Math.round((next + Number.EPSILON) * 100) / 100;
    }

    let joinedAt = existing.joined_at;
    if (body.joinedAt !== undefined) {
      if (typeof body.joinedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.joinedAt)) {
        throw new HttpError('Choose a valid joining date.', 400);
      }
      if (body.joinedAt > today) throw new HttpError('Joining date cannot be in the future.', 400);
      if (body.joinedAt < '1990-01-01') throw new HttpError('Choose a joining date from 1990 or later.', 400);
      joinedAt = body.joinedAt;
    }

    let active = existing.active;
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') throw new HttpError('Invalid account status.', 400);
      active = body.active;
    }

    let passwordHash: string | null = null;
    if (body.password !== undefined && body.password !== null && body.password !== '') {
      const password = String(body.password);
      if (password.length < 8) throw new HttpError('Password must have at least 8 characters.', 400);
      if (password.length > 72) throw new HttpError('Password must be 72 characters or fewer.', 400);
      passwordHash = await bcrypt.hash(password, 10);
    }

    const updated = await query<EmployeeDbRow>(
      `UPDATE employees
       SET name = $2, job_title = $3, phone = $4, monthly_salary = $5, joined_at = $6::date,
           active = $7, password_hash = COALESCE($8, password_hash), updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, email, job_title, phone, monthly_salary::float8 AS monthly_salary,
                 to_char(joined_at, 'YYYY-MM-DD') AS joined_at, active, created_at`,
      [id, name, jobTitle, phone, monthlySalary, joinedAt, active, passwordHash]
    );

    return NextResponse.json({
      ok: true,
      employee: mapEmployee(updated[0]),
      message: `${name}’s details were updated.`,
    });
  } catch (error) {
    return handleError(error);
  }
}
