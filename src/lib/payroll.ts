import { withTransaction, query } from '@/lib/db';
import { HttpError } from '@/lib/http';
import {
  addDays,
  countWeekdays,
  endOfMonth,
  eachDate,
  formatMonthLabel,
  isValidMonthStr,
  isWeekday,
  monthOf,
  startOfMonth,
  todayInTz,
} from '@/lib/dates';
import { roundMoney } from '@/lib/format';

export type PayrollRow = {
  employeeId: number;
  name: string;
  email: string;
  jobTitle: string;
  active: boolean;
  joinedAt: string;
  monthlySalary: number;
  totalWorkingDays: number;
  expectedDays: number;
  presentDays: number;
  presentWorkdays: number;
  leaveDays: number;
  absentDays: number;
  dailyRate: number;
  absenceDeduction: number;
  overtimeDays: number;
  overtimePay: number;
  bonus: number;
  otherDeduction: number;
  netSalary: number;
  saved: boolean;
  savedAt: string | null;
};

export type PayrollResult = {
  month: string;
  monthLabel: string;
  today: string;
  timezone: string;
  calculationEnd: string;
  totalWorkingDays: number;
  isCurrentMonth: boolean;
  rows: PayrollRow[];
  summary: {
    employeeCount: number;
    totalBase: number;
    totalNet: number;
    totalAbsenceDeduction: number;
    totalOvertimePay: number;
    totalBonus: number;
    totalOtherDeduction: number;
  };
  savedAt: string | null;
};

type EmployeePayrollDbRow = {
  id: number;
  name: string;
  email: string;
  job_title: string;
  active: boolean;
  joined_at: string;
  monthly_salary: number;
};

type AttendanceDbRow = {
  employee_id: number;
  work_date: string;
};

type LeaveDbRow = {
  employee_id: number;
  start_date: string;
  end_date: string;
  paid: boolean;
};

type SavedPayrollDbRow = {
  employee_id: number;
  bonus: number;
  other_deduction: number;
  overtime_days: number;
  overtime_pay: number;
  updated_at: string;
};

export function assertPayrollMonth(month: string): void {
  if (!isValidMonthStr(month)) {
    throw new HttpError('Choose a valid month.', 400);
  }
  if (month > monthOf(todayInTz())) {
    throw new HttpError('You cannot prepare a salary sheet for a future month.', 400);
  }
}

export async function computePayroll(month: string): Promise<PayrollResult> {
  assertPayrollMonth(month);

  const today = todayInTz();
  const currentMonth = monthOf(today);
  const start = startOfMonth(month);
  const end = endOfMonth(month);
  const isCurrentMonth = month === currentMonth;
  // Count absence only for completed weekdays, so today never creates a false deduction.
  const calculationEnd = isCurrentMonth ? addDays(today, -1) : end;
  const totalWorkingDays = countWeekdays(start, end);

  const [employees, attendance, leaves, savedEntries] = await Promise.all([
    query<EmployeePayrollDbRow>(
      `SELECT e.id, e.name, e.email, e.job_title, e.active,
              to_char(e.joined_at, 'YYYY-MM-DD') AS joined_at,
              e.monthly_salary::float8 AS monthly_salary
       FROM employees e
       WHERE e.joined_at <= $2::date
         AND (
           e.active = TRUE
           OR EXISTS (
             SELECT 1 FROM attendance a
             WHERE a.employee_id = e.id AND a.work_date BETWEEN $1::date AND $2::date
           )
           OR EXISTS (
             SELECT 1 FROM leave_requests l
             WHERE l.employee_id = e.id AND l.status = 'approved'
               AND l.start_date <= $2::date AND l.end_date >= $1::date
           )
           OR EXISTS (
             SELECT 1 FROM payroll_entries p
             WHERE p.employee_id = e.id AND p.month = $3
           )
         )
       ORDER BY e.active DESC, e.name ASC`,
      [start, end, month]
    ),
    query<AttendanceDbRow>(
      `SELECT a.employee_id, to_char(a.work_date, 'YYYY-MM-DD') AS work_date
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       WHERE a.work_date BETWEEN $1::date AND $2::date AND e.joined_at <= $2::date
       ORDER BY a.work_date ASC`,
      [start, end]
    ),
    query<LeaveDbRow>(
      `SELECT l.employee_id, to_char(l.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(l.end_date, 'YYYY-MM-DD') AS end_date, l.paid
       FROM leave_requests l
       WHERE l.status = 'approved' AND l.start_date <= $2::date AND l.end_date >= $1::date`,
      [start, end]
    ),
    query<SavedPayrollDbRow>(
      `SELECT employee_id, bonus::float8 AS bonus, other_deduction::float8 AS other_deduction, updated_at
       FROM payroll_entries WHERE month = $1`,
      [month]
    ),
  ]);

  const attendanceByEmployee = new Map<number, Set<string>>();
  for (const item of attendance) {
    const set = attendanceByEmployee.get(item.employee_id) ?? new Set<string>();
    set.add(item.work_date);
    attendanceByEmployee.set(item.employee_id, set);
  }

  const leavesByEmployee = new Map<number, LeaveDbRow[]>();
  for (const item of leaves) {
    const list = leavesByEmployee.get(item.employee_id) ?? [];
    list.push(item);
    leavesByEmployee.set(item.employee_id, list);
  }

  const savedByEmployee = new Map<number, SavedPayrollDbRow>();
  for (const item of savedEntries) savedByEmployee.set(item.employee_id, item);

  let latestSavedAt: string | null = null;
  const rows: PayrollRow[] = employees.map((employee) => {
    const presentSet = attendanceByEmployee.get(employee.id) ?? new Set<string>();
    const presentDays = presentSet.size;
    let presentWorkdays = 0;
    let overtimeDays = 0;
    for (const date of presentSet) {
      if (date <= calculationEnd && isWeekday(date)) presentWorkdays += 1;
      // Friday is the shop's day off, so signing in on Friday is overtime.
      if (date <= calculationEnd && !isWeekday(date)) overtimeDays += 1;
    }

    const rangeStart = start > employee.joined_at ? start : employee.joined_at;
    const expectedDays =
      calculationEnd >= start && rangeStart <= calculationEnd
        ? countWeekdays(rangeStart, calculationEnd)
        : 0;

    // Approved leave is unpaid unless an admin marked it paid.
    const leaveDates = new Set<string>();
    for (const leave of leavesByEmployee.get(employee.id) ?? []) {
      if (!leave.paid) continue;
      const from = leave.start_date > rangeStart ? leave.start_date : rangeStart;
      const to = leave.end_date < calculationEnd ? leave.end_date : calculationEnd;
      if (from > to) continue;
      for (const date of eachDate(from, to)) {
        if (isWeekday(date) && !presentSet.has(date)) leaveDates.add(date);
      }
    }
    const leaveDays = leaveDates.size;
    const absentDays = Math.max(0, expectedDays - presentWorkdays - leaveDays);

    const monthlySalary = roundMoney(Number(employee.monthly_salary) || 0);
    const dailyRate = totalWorkingDays > 0 ? roundMoney(monthlySalary / totalWorkingDays) : 0;
    const absenceDeduction = roundMoney(absentDays * dailyRate);
    const overtimePay = roundMoney(overtimeDays * dailyRate);
    const saved = savedByEmployee.get(employee.id);
    const bonus = roundMoney(saved?.bonus ?? 0);
    const otherDeduction = roundMoney(saved?.other_deduction ?? 0);
    const netSalary = roundMoney(monthlySalary + bonus - otherDeduction - absenceDeduction + overtimePay);

    if (saved?.updated_at) {
      const stamp = new Date(saved.updated_at).toISOString();
      if (!latestSavedAt || stamp > latestSavedAt) latestSavedAt = stamp;
    }

    return {
      employeeId: employee.id,
      name: employee.name,
      email: employee.email,
      jobTitle: employee.job_title,
      active: employee.active,
      joinedAt: employee.joined_at,
      monthlySalary,
      totalWorkingDays,
      expectedDays,
      presentDays,
      presentWorkdays,
      leaveDays,
      absentDays,
      dailyRate,
      absenceDeduction,
      overtimeDays,
      overtimePay,
      bonus,
      otherDeduction,
      netSalary,
      saved: Boolean(saved),
      savedAt: saved?.updated_at ? new Date(saved.updated_at).toISOString() : null,
    };
  });

  const summary = rows.reduce(
    (acc, row) => {
      acc.totalBase += row.monthlySalary;
      acc.totalNet += row.netSalary;
      acc.totalAbsenceDeduction += row.absenceDeduction;
      acc.totalOvertimePay += row.overtimePay;
      acc.totalBonus += row.bonus;
      acc.totalOtherDeduction += row.otherDeduction;
      return acc;
    },
    {
      employeeCount: rows.length,
      totalBase: 0,
      totalNet: 0,
      totalAbsenceDeduction: 0,
      totalOvertimePay: 0,
      totalBonus: 0,
      totalOtherDeduction: 0,
    }
  );
  summary.totalBase = roundMoney(summary.totalBase);
  summary.totalNet = roundMoney(summary.totalNet);
  summary.totalAbsenceDeduction = roundMoney(summary.totalAbsenceDeduction);
  summary.totalOvertimePay = roundMoney(summary.totalOvertimePay);
  summary.totalBonus = roundMoney(summary.totalBonus);
  summary.totalOtherDeduction = roundMoney(summary.totalOtherDeduction);

  return {
    month,
    monthLabel: formatMonthLabel(month),
    today,
    timezone: process.env.APP_TIMEZONE?.trim() || 'Asia/Dhaka',
    calculationEnd,
    totalWorkingDays,
    isCurrentMonth,
    rows,
    summary,
    savedAt: latestSavedAt,
  };
}

export type PayrollOverride = {
  employeeId: number;
  bonus: number;
  otherDeduction: number;
};

function cleanAmount(value: unknown, label: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new HttpError(`${label} must be zero or a positive number.`, 400);
  }
  if (amount > 100_000_000) {
    throw new HttpError(`${label} is too large.`, 400);
  }
  return roundMoney(amount);
}

export async function savePayroll(month: string, overrides: PayrollOverride[]): Promise<PayrollResult> {
  assertPayrollMonth(month);
  const result = await computePayroll(month);
  const overrideMap = new Map<number, { bonus: number; otherDeduction: number }>();

  for (const item of overrides) {
    const employeeId = Number(item.employeeId);
    if (!Number.isInteger(employeeId)) continue;
    overrideMap.set(employeeId, {
      bonus: cleanAmount(item.bonus, 'Bonus'),
      otherDeduction: cleanAmount(item.otherDeduction, 'Other deduction'),
    });
  }

  await withTransaction(async (client) => {
    for (const row of result.rows) {
      const override = overrideMap.get(row.employeeId);
      const bonus = override ? override.bonus : row.bonus;
      const otherDeduction = override ? override.otherDeduction : row.otherDeduction;
      const netSalary = roundMoney(row.monthlySalary + bonus - otherDeduction - row.absenceDeduction + row.overtimePay);
      await client.query(
        `INSERT INTO payroll_entries (
           employee_id, month, base_salary, working_days, expected_days, present_days, leave_days,
           absent_days, daily_rate, absence_deduction, overtime_days, overtime_pay, bonus, other_deduction, net_salary, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW())
         ON CONFLICT (employee_id, month) DO UPDATE SET
           base_salary = EXCLUDED.base_salary,
           working_days = EXCLUDED.working_days,
           expected_days = EXCLUDED.expected_days,
           present_days = EXCLUDED.present_days,
           leave_days = EXCLUDED.leave_days,
           absent_days = EXCLUDED.absent_days,
           daily_rate = EXCLUDED.daily_rate,
           absence_deduction = EXCLUDED.absence_deduction,
           overtime_days = EXCLUDED.overtime_days,
           overtime_pay = EXCLUDED.overtime_pay,
           bonus = EXCLUDED.bonus,
           other_deduction = EXCLUDED.other_deduction,
           net_salary = EXCLUDED.net_salary,
           updated_at = NOW()`,
        [
          row.employeeId,
          month,
          row.monthlySalary,
          row.totalWorkingDays,
          row.expectedDays,
          row.presentDays,
          row.leaveDays,
          row.absentDays,
          row.dailyRate,
          row.absenceDeduction,
          row.overtimeDays,
          row.overtimePay,
          bonus,
          otherDeduction,
          netSalary,
        ]
      );
    }
  });

  return computePayroll(month);
}

export async function savedPayrollForMonth(month: string): Promise<PayrollRow[]> {
  const rows = await query<{
    employee_id: number;
    name: string;
    email: string;
    job_title: string;
    active: boolean;
    joined_at: string;
    base_salary: number;
    working_days: number;
    expected_days: number;
    present_days: number;
    leave_days: number;
    absent_days: number;
    daily_rate: number;
    absence_deduction: number;
    bonus: number;
    other_deduction: number;
    overtime_days: number;
    overtime_pay: number;
    net_salary: number;
    updated_at: string;
  }>(
    `SELECT p.employee_id, e.name, e.email, e.job_title, e.active,
            to_char(e.joined_at, 'YYYY-MM-DD') AS joined_at,
            p.base_salary::float8 AS base_salary, p.working_days, p.expected_days,
            p.present_days, p.leave_days, p.absent_days, p.daily_rate::float8 AS daily_rate,
            p.absence_deduction::float8 AS absence_deduction, p.overtime_days, p.overtime_pay::float8 AS overtime_pay,
            p.bonus::float8 AS bonus, p.other_deduction::float8 AS other_deduction, p.net_salary::float8 AS net_salary,
            p.updated_at
     FROM payroll_entries p JOIN employees e ON e.id = p.employee_id
     WHERE p.month = $1 ORDER BY e.name ASC`,
    [month]
  );
  return rows.map((row) => ({
    employeeId: row.employee_id,
    name: row.name,
    email: row.email,
    jobTitle: row.job_title,
    active: row.active,
    joinedAt: row.joined_at,
    monthlySalary: Number(row.base_salary),
    totalWorkingDays: row.working_days,
    expectedDays: row.expected_days,
    presentDays: row.present_days,
    presentWorkdays: row.present_days,
    leaveDays: row.leave_days,
    absentDays: row.absent_days,
    dailyRate: Number(row.daily_rate),
    absenceDeduction: Number(row.absence_deduction),
    overtimeDays: Number(row.overtime_days ?? 0),
    overtimePay: Number(row.overtime_pay ?? 0),
    bonus: Number(row.bonus),
    otherDeduction: Number(row.other_deduction),
    netSalary: Number(row.net_salary),
    saved: true,
    savedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  }));
}
