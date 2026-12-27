import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/api-auth';
import { query } from '@/lib/db';
import { APP_TZ } from '@/lib/dates';
import { handleError, HttpError } from '@/lib/http';
import { mapLeaveRow, type LeaveDbRow } from '@/lib/leave';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_FILTERS = new Set(['all', 'pending', 'approved', 'rejected']);

export async function GET(request: Request) {
  try {
    await requireAdminApi();
    const url = new URL(request.url);
    const filter = url.searchParams.get('status') || 'all';
    if (!ALLOWED_FILTERS.has(filter)) throw new HttpError('Choose a valid leave filter.', 400);

    const [rows, countRows] = await Promise.all([
      query<LeaveDbRow>(
        `SELECT l.id, l.employee_id, e.name AS employee_name, e.email AS employee_email,
                e.job_title, l.leave_type, to_char(l.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(l.end_date, 'YYYY-MM-DD') AS end_date, l.reason, l.status, l.admin_note,
                l.paid, l.created_at, l.reviewed_at
         FROM leave_requests l JOIN employees e ON e.id = l.employee_id
         WHERE ($1 = 'all' OR l.status = $1)
         ORDER BY CASE l.status WHEN 'pending' THEN 0 ELSE 1 END,
                  CASE WHEN l.status = 'pending' THEN l.created_at END ASC,
                  l.created_at DESC
         LIMIT 200`,
        [filter]
      ),
      query<{ status: string; count: number }>(
        `SELECT status, COUNT(*)::int AS count FROM leave_requests GROUP BY status`
      ),
    ]);

    const counts = { pending: 0, approved: 0, rejected: 0 };
    for (const row of countRows) {
      if (row.status === 'pending' || row.status === 'approved' || row.status === 'rejected') {
        counts[row.status] = row.count;
      }
    }

    return NextResponse.json({
      requests: rows.map(mapLeaveRow),
      counts,
      timezone: APP_TZ,
    });
  } catch (error) {
    return handleError(error);
  }
}
