import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/api-auth';
import { adminAttendanceForDate } from '@/lib/attendance-server';
import { adminName } from '@/lib/auth';
import { query } from '@/lib/db';
import { APP_TZ, formatMonthLabel, monthOf, todayInTz } from '@/lib/dates';
import { handleError } from '@/lib/http';
import { mapLeaveRow, type LeaveDbRow } from '@/lib/leave';
import { computePayroll } from '@/lib/payroll';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAdminApi();
    const today = todayInTz();
    const month = monthOf(today);
    const nowMs = Date.now();

    const [{ rows }, pendingRows, payroll] = await Promise.all([
      adminAttendanceForDate(today, today, nowMs),
      query<LeaveDbRow>(
        `SELECT l.id, l.employee_id, e.name AS employee_name, e.email AS employee_email,
                e.job_title, l.leave_type, to_char(l.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(l.end_date, 'YYYY-MM-DD') AS end_date, l.reason, l.status, l.admin_note,
                l.created_at, l.reviewed_at
         FROM leave_requests l JOIN employees e ON e.id = l.employee_id
         WHERE l.status = 'pending'
         ORDER BY l.created_at ASC LIMIT 6`,
        []
      ),
      computePayroll(month),
    ]);

    const team = rows.filter((row) => row.active);
    const stats = {
      totalStaff: team.length,
      present: team.filter((row) => row.attendance).length,
      onBreak: team.filter((row) => row.status === 'on_break').length,
      onLeave: team.filter((row) => row.status === 'on_leave').length,
      notIn: team.filter((row) => row.status === 'not_in').length,
      pendingLeaves: pendingRows.length > 0 ? (await query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM leave_requests WHERE status = 'pending'`))[0].count : 0,
    };

    return NextResponse.json({
      adminName: adminName(),
      today,
      timezone: APP_TZ,
      now: new Date().toISOString(),
      stats,
      team,
      pendingLeaves: pendingRows.map(mapLeaveRow),
      payroll: {
        month,
        monthLabel: formatMonthLabel(month),
        employeeCount: payroll.summary.employeeCount,
        totalNet: payroll.summary.totalNet,
        totalBase: payroll.summary.totalBase,
        totalAbsenceDeduction: payroll.summary.totalAbsenceDeduction,
        totalWorkingDays: payroll.totalWorkingDays,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
