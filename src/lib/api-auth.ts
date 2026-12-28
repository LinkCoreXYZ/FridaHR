import { getSession, isAdminAccountActive, type Session } from '@/lib/auth';
import { query } from '@/lib/db';
import { HttpError } from '@/lib/http';

export type StaffProfile = {
  id: number;
  name: string;
  email: string;
  jobTitle: string;
  phone: string;
  monthlySalary: number;
  joinedAt: string;
  active: boolean;
};

export async function requireAdminApi(): Promise<Session> {
  const session = await getSession();
  if (!session) throw new HttpError('Please sign in to continue.', 401);
  if (session.role !== 'admin') throw new HttpError('You do not have access to this page.', 403);
  const active = await isAdminAccountActive(session.email);
  if (!active) {
    throw new HttpError('Your admin access is no longer active. Please sign in again.', 401);
  }
  return session;
}

export async function requireActiveStaffApi(): Promise<{ session: Session; employee: StaffProfile }> {
  const session = await getSession();
  if (!session) throw new HttpError('Please sign in to continue.', 401);
  if (session.role !== 'staff' || !session.id) {
    throw new HttpError('You do not have access to this page.', 403);
  }
  const rows = await query<{
    id: number;
    name: string;
    email: string;
    job_title: string;
    phone: string;
    monthly_salary: number;
    joined_at: string;
    active: boolean;
  }>(
    `SELECT id, name, email, job_title, phone, monthly_salary::float8 AS monthly_salary,
            to_char(joined_at, 'YYYY-MM-DD') AS joined_at, active
     FROM employees WHERE id = $1`,
    [session.id]
  );
  const employee = rows[0];
  if (!employee) throw new HttpError('Your account was not found. Please ask your admin for help.', 401);
  if (!employee.active) {
    throw new HttpError('Your account is paused. Please contact your admin.', 403);
  }
  return {
    session,
    employee: {
      id: employee.id,
      name: employee.name,
      email: employee.email,
      jobTitle: employee.job_title,
      phone: employee.phone,
      monthlySalary: Number(employee.monthly_salary),
      joinedAt: employee.joined_at,
      active: employee.active,
    },
  };
}
