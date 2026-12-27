import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/api-auth';
import { adminAttendanceForDate } from '@/lib/attendance-server';
import { APP_TZ, isValidDateStr, todayInTz } from '@/lib/dates';
import { handleError, HttpError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAdminApi();
    const url = new URL(request.url);
    const today = todayInTz();
    const date = url.searchParams.get('date') || today;

    if (!isValidDateStr(date)) throw new HttpError('Choose a valid date.', 400);
    if (date > today) throw new HttpError('You can view today or a past date.', 400);

    const { rows } = await adminAttendanceForDate(date, today, Date.now());
    const stats = {
      present: rows.filter((row) => row.attendance).length,
      onBreak: rows.filter((row) => row.status === 'on_break').length,
      onLeave: rows.filter((row) => row.status === 'on_leave').length,
      notIn: rows.filter((row) => row.status === 'absent' || row.status === 'not_in').length,
    };

    return NextResponse.json({
      date,
      today,
      timezone: APP_TZ,
      now: new Date().toISOString(),
      rows,
      stats,
    });
  } catch (error) {
    return handleError(error);
  }
}
