import { query } from '@/lib/db';
import {
  enrichAttendance,
  normalizeBreaks,
  type EnrichedAttendance,
  type RawAttendance,
} from '@/lib/attendance';
import { APP_TZ, addDays, eachDate, isWeekday, isValidDateStr } from '@/lib/dates';

type AttendanceDbRow = {
  id: number;
  work_date: string;
  clock_in: string | Date;
  clock_out: string | Date | null;
  breaks: unknown;
};

function mapRawRow(row: AttendanceDbRow): RawAttendance {
  return {
    id: Number(row.id),
    workDate: row.work_date,
    clockIn: new Date(row.clock_in).toISOString(),
    clockOut: row.clock_out ? new Date(row.clock_out).toISOString() : null,
    breaks: normalizeBreaks(row.breaks),
  };
}

const ATTENDANCE_SELECT = `
  SELECT a.id,
         to_char(a.work_date, 'YYYY-MM-DD') AS work_date,
         a.clock_in,
         a.clock_out,
         COALESCE((
           SELECT json_agg(json_build_object('id', b.id, 'startedAt', b.started_at, 'endedAt', b.ended_at) ORDER BY b.started_at)
           FROM attendance_breaks b WHERE b.attendance_id = a.id
         ), '[]'::json) AS breaks
  FROM attendance a
`;

export async function attendanceForEmployeeRange(
  employeeId: number,
  start: string,
  end: string,
  nowMs = Date.now()
): Promise<EnrichedAttendance[]> {
  const rows = await query<AttendanceDbRow>(
    `${ATTENDANCE_SELECT}
     WHERE a.employee_id = $1 AND a.work_date BETWEEN $2::date AND $3::date
     ORDER BY a.work_date DESC`,
    [employeeId, start, end]
  );
  return rows.map((row) => enrichAttendance(mapRawRow(row), nowMs));
}

export async function adminAttendanceForDate(
  date: string,
  today: string,
  nowMs = Date.now()
): Promise<{
  rows: Array<{
    employeeId: number;
    name: string;
    email: string;
    jobTitle: string;
    joinedAt: string;
    active: boolean;
    attendance: EnrichedAttendance | null;
    onLeave: boolean;
    status: 'working' | 'on_break' | 'completed' | 'on_leave' | 'absent' | 'not_in';
  }>;
}> {
  const rows = await query<{
    id: number;
    name: string;
    email: string;
    job_title: string;
    joined_at: string;
    active: boolean;
    attendance_id: number | null;
    work_date: string | null;
    clock_in: string | Date | null;
    clock_out: string | Date | null;
    breaks: unknown;
    on_leave: boolean;
  }>(
    `SELECT e.id, e.name, e.email, e.job_title, e.active,
            to_char(e.joined_at, 'YYYY-MM-DD') AS joined_at,
            a.id AS attendance_id,
            to_char(a.work_date, 'YYYY-MM-DD') AS work_date,
            a.clock_in, a.clock_out,
            COALESCE((
              SELECT json_agg(json_build_object('id', b.id, 'startedAt', b.started_at, 'endedAt', b.ended_at) ORDER BY b.started_at)
              FROM attendance_breaks b WHERE b.attendance_id = a.id
            ), '[]'::json) AS breaks,
            EXISTS (
              SELECT 1 FROM leave_requests l
              WHERE l.employee_id = e.id AND l.status = 'approved'
                AND $1::date BETWEEN l.start_date AND l.end_date
            ) AS on_leave
     FROM employees e
     LEFT JOIN attendance a ON a.employee_id = e.id AND a.work_date = $1::date
     WHERE a.id IS NOT NULL
        OR (e.active = TRUE AND e.joined_at <= $1::date)
        OR EXISTS (
          SELECT 1 FROM leave_requests l
          WHERE l.employee_id = e.id AND l.status = 'approved'
            AND $1::date BETWEEN l.start_date AND l.end_date
        )
     ORDER BY
       CASE WHEN a.id IS NOT NULL AND a.clock_out IS NULL THEN 0 ELSE 1 END,
       a.clock_in ASC NULLS LAST,
       e.name ASC`,
    [date]
  );

  return {
    rows: rows.map((row) => {
      const attendance =
        row.attendance_id && row.clock_in
          ? enrichAttendance(
              mapRawRow({
                id: row.attendance_id,
                work_date: row.work_date || date,
                clock_in: row.clock_in,
                clock_out: row.clock_out,
                breaks: row.breaks,
              }),
              nowMs
            )
          : null;
      let status: 'working' | 'on_break' | 'completed' | 'on_leave' | 'absent' | 'not_in';
      if (attendance) status = attendance.status;
      else if (row.on_leave) status = 'on_leave';
      else if (date < today) status = 'absent';
      else status = 'not_in';
      return {
        employeeId: row.id,
        name: row.name,
        email: row.email,
        jobTitle: row.job_title,
        joinedAt: row.joined_at,
        active: row.active,
        attendance,
        onLeave: row.on_leave,
        status,
      };
    }),
  };
}

export async function closeStaleAttendance(employeeId: number, today: string): Promise<void> {
  await query(
    `WITH stale AS (
       SELECT id, (work_date::timestamp + time '23:59:59') AT TIME ZONE $3 AS closed_at
       FROM attendance
       WHERE employee_id = $1 AND clock_out IS NULL AND work_date < $2::date
     )
     UPDATE attendance_breaks b
     SET ended_at = s.closed_at
     FROM stale s
     WHERE b.attendance_id = s.id AND b.ended_at IS NULL`,
    [employeeId, today, APP_TZ]
  );
  await query(
    `UPDATE attendance
     SET clock_out = (work_date::timestamp + time '23:59:59') AT TIME ZONE $3
     WHERE employee_id = $1 AND clock_out IS NULL AND work_date < $2::date`,
    [employeeId, today, APP_TZ]
  );
}

export function approvedLeaveDaysInRange(
  leaves: Array<{ startDate: string; endDate: string }>,
  rangeStart: string,
  rangeEnd: string
): number {
  if (!isValidDateStr(rangeStart) || !isValidDateStr(rangeEnd) || rangeStart > rangeEnd) return 0;
  const days = new Set<string>();
  for (const leave of leaves) {
    const from = leave.startDate > rangeStart ? leave.startDate : rangeStart;
    const to = leave.endDate < rangeEnd ? leave.endDate : rangeEnd;
    if (from > to) continue;
    for (const date of eachDate(from, to)) {
      if (isWeekday(date)) days.add(date);
    }
  }
  return days.size;
}

export function clampRangeStart(start: string, joinedAt: string): string {
  return start > joinedAt ? start : joinedAt;
}

export { addDays };
