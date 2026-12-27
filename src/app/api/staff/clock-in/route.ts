import { NextResponse } from 'next/server';
import { requireActiveStaffApi } from '@/lib/api-auth';
import { closeStaleAttendance } from '@/lib/attendance-server';
import { query } from '@/lib/db';
import { todayInTz } from '@/lib/dates';
import { handleError, HttpError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const { employee } = await requireActiveStaffApi();
    const today = todayInTz();
    await closeStaleAttendance(employee.id, today);

    const existing = await query<{ id: number; clock_out: string | null }>(
      `SELECT id, clock_out FROM attendance WHERE employee_id = $1 AND work_date = $2::date`,
      [employee.id, today]
    );
    if (existing[0]) {
      throw new HttpError('You have already clocked in today.', 409);
    }

    try {
      await query(
        `INSERT INTO attendance (employee_id, work_date, clock_in) VALUES ($1, $2::date, NOW())`,
        [employee.id, today]
      );
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new HttpError('You have already clocked in today.', 409);
      }
      throw error;
    }

    return NextResponse.json({ ok: true, message: 'You are clocked in. Have a great day!' }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
