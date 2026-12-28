import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { findAdminAccount } from '@/lib/admin-accounts';
import { requireAdminApi } from '@/lib/api-auth';
import { adminEmail, normalizeEmail, normalizeLogin } from '@/lib/auth';
import { query } from '@/lib/db';
import { isValidDateStr, todayInTz } from '@/lib/dates';
import { handleError, HttpError, readJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type StaffBody = {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  jobTitle?: unknown;
  phone?: unknown;
  profilePicture?: unknown;
  maritalStatus?: unknown;
  education?: unknown;
  fatherName?: unknown;
  motherName?: unknown;
  presentAddress?: unknown;
  permanentAddress?: unknown;
  bloodGroup?: unknown;
  emergencyContactName?: unknown;
  emergencyContactNumber?: unknown;
  nidNumber?: unknown;
  gender?: unknown;
  dateOfBirth?: unknown;
  monthlySalary?: unknown;
  joinedAt?: unknown;
};

type EmployeeDbRow = {
  id: number;
  name: string;
  email: string;
  job_title: string;
  phone: string;
  profile_picture: string;
  marital_status: string;
  education: string;
  father_name: string;
  mother_name: string;
  present_address: string;
  permanent_address: string;
  blood_group: string;
  emergency_contact_name: string;
  emergency_contact_number: string;
  nid_number: string;
  gender: string;
  date_of_birth: string | null;
  monthly_salary: number;
  joined_at: string;
  active: boolean;
  created_at: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMPLOYEE_SELECT = `
  SELECT id, name, email, job_title, phone, profile_picture, marital_status, education, father_name, mother_name,
         present_address, permanent_address, blood_group, emergency_contact_name,
         emergency_contact_number, nid_number, gender, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
         monthly_salary::float8 AS monthly_salary,
         to_char(joined_at, 'YYYY-MM-DD') AS joined_at, active, created_at
  FROM employees
`;

function mapEmployee(row: EmployeeDbRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    jobTitle: row.job_title,
    phone: row.phone,
    profilePicture: row.profile_picture,
    maritalStatus: row.marital_status,
    education: row.education,
    fatherName: row.father_name,
    motherName: row.mother_name,
    presentAddress: row.present_address,
    permanentAddress: row.permanent_address,
    bloodGroup: row.blood_group,
    emergencyContactName: row.emergency_contact_name,
    emergencyContactNumber: row.emergency_contact_number,
    nidNumber: row.nid_number,
    gender: row.gender,
    dateOfBirth: row.date_of_birth || '',
    monthlySalary: Number(row.monthly_salary),
    joinedAt: row.joined_at,
    active: row.active,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function validateName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2) throw new HttpError('Enter the staff member’s full name.', 400);
  if (name.length > 80) throw new HttpError('Keep the name under 80 characters.', 400);
  return name;
}

function validateJobTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (title.length > 80) throw new HttpError('Keep the job title under 80 characters.', 400);
  return title || 'Team member';
}

function validatePhone(value: unknown): string {
  const phone = typeof value === 'string' ? value.trim() : '';
  if (phone.length > 40) throw new HttpError('Keep the phone number under 40 characters.', 400);
  return phone;
}

function validateSalary(value: unknown): number {
  const salary = Number(value);
  if (!Number.isFinite(salary) || salary < 0) {
    throw new HttpError('Monthly salary must be zero or a positive number.', 400);
  }
  if (salary > 1_000_000_000) throw new HttpError('That monthly salary is too large.', 400);
  return Math.round((salary + Number.EPSILON) * 100) / 100;
}

function validateJoinedAt(value: unknown, today: string): string {
  if (!isValidDateStr(value)) throw new HttpError('Choose a valid joining date.', 400);
  if (value > today) throw new HttpError('Joining date cannot be in the future.', 400);
  if (value < '1990-01-01') throw new HttpError('Choose a joining date from 1990 or later.', 400);
  return value;
}

const EDUCATION_OPTIONS = ["SSC", "HSC", "Bachelor's", "Master's"];
const BLOOD_GROUP_OPTIONS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const MARITAL_STATUS_OPTIONS = ['Single', 'Married', 'Divorced', 'Widowed'];
const GENDER_OPTIONS = ['Male', 'Female', 'Other'];

function validateProfilePicture(value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  const picture = String(value);
  if (!picture.startsWith('data:image/')) {
    throw new HttpError('Choose a valid profile picture.', 400);
  }
  if (!picture.includes(';base64,')) {
    throw new HttpError('Choose a valid profile picture.', 400);
  }
  if (picture.length > 2_000_000) {
    throw new HttpError('Profile picture must be smaller than 1.5 MB.', 400);
  }
  return picture;
}

function validateChoice(value: unknown, options: string[], fallback = ''): string {
  if (value === undefined || value === null || value === '') return fallback;
  const choice = String(value).trim();
  if (!options.includes(choice)) throw new HttpError('Choose a valid option.', 400);
  return choice;
}

function validateText(value: unknown, label: string, maxLength: number): string {
  if (value === undefined || value === null) return '';
  const text = String(value).trim().replace(/\s+/g, ' ');
  if (text.length > maxLength) throw new HttpError(`Keep ${label} under ${maxLength} characters.`, 400);
  return text;
}

function validateDateOfBirth(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError('Choose a valid date of birth.', 400);
  }
  if (!isValidDateStr(value)) throw new HttpError('Choose a valid date of birth.', 400);
  const today = todayInTz();
  if (value > today) throw new HttpError('Date of birth cannot be in the future.', 400);
  if (value < '1900-01-01') throw new HttpError('Choose a date of birth from 1900 or later.', 400);
  return value;
}

function validatePassword(value: unknown, required: boolean): string | null {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError('Create a password with at least 8 characters.', 400);
    return null;
  }
  const password = String(value);
  if (password.length < 8) throw new HttpError('Password must have at least 8 characters.', 400);
  if (password.length > 72) throw new HttpError('Password must be 72 characters or fewer.', 400);
  return password;
}

export async function GET() {
  try {
    await requireAdminApi();
    const rows = await query<EmployeeDbRow>(`${EMPLOYEE_SELECT} ORDER BY active DESC, name ASC`);
    const employees = rows.map(mapEmployee);
    return NextResponse.json({
      employees,
      today: todayInTz(),
      summary: {
        total: employees.length,
        active: employees.filter((item) => item.active).length,
        monthlyBase: employees.filter((item) => item.active).reduce((sum, item) => sum + item.monthlySalary, 0),
      },
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdminApi();
    const today = todayInTz();
    const body = await readJson<StaffBody>(request);

    const name = validateName(body.name);
    const rawLogin = typeof body.email === 'string' ? body.email.trim() : '';
    const email = normalizeLogin(rawLogin);
    const isEmail = rawLogin.includes('@');
    if (isEmail) {
      if (!EMAIL_PATTERN.test(email) || email.length > 254) {
        throw new HttpError('Enter a valid email address.', 400);
      }
      if (email === adminEmail()) {
        throw new HttpError('That email belongs to the admin account. Use a different email for staff.', 409);
      }
      const adminWithEmail = await findAdminAccount(email);
      if (adminWithEmail) {
        throw new HttpError('That email belongs to an admin account. Use a different email for staff.', 409);
      }
    } else {
      const phoneLogin = email.replace(/\s+/g, '');
      if (!/^\+?[0-9]{7,20}$/.test(phoneLogin)) {
        throw new HttpError('Enter a valid mobile number or email address.', 400);
      }
      if (phoneLogin === adminEmail()) {
        throw new HttpError('That mobile number belongs to the admin account. Use a different login for staff.', 409);
      }
    }
    const password = validatePassword(body.password, true) as string;
    const jobTitle = validateJobTitle(body.jobTitle);
    const phone = validatePhone(body.phone);
    const profilePicture = validateProfilePicture(body.profilePicture);
    const maritalStatus = validateChoice(body.maritalStatus, MARITAL_STATUS_OPTIONS);
    const education = validateChoice(body.education, EDUCATION_OPTIONS);
    const fatherName = validateText(body.fatherName, 'the father’s name', 80);
    const motherName = validateText(body.motherName, 'the mother’s name', 80);
    const presentAddress = validateText(body.presentAddress, 'the present address', 300);
    const permanentAddress = validateText(body.permanentAddress, 'the permanent address', 300);
    const bloodGroup = validateChoice(body.bloodGroup, BLOOD_GROUP_OPTIONS);
    const emergencyContactName = validateText(body.emergencyContactName, 'the emergency contact name', 80);
    const emergencyContactNumber = validateText(body.emergencyContactNumber, 'the emergency contact number', 40);
    const nidNumber = validateText(body.nidNumber, 'the NID number', 40);
    const gender = validateChoice(body.gender, GENDER_OPTIONS);
    const dateOfBirth = validateDateOfBirth(body.dateOfBirth);
    const monthlySalary = validateSalary(body.monthlySalary);
    const joinedAt = validateJoinedAt(body.joinedAt, today);

    const passwordHash = await bcrypt.hash(password, 10);

    try {
      const inserted = await query<EmployeeDbRow>(
        `INSERT INTO employees (name, email, password_hash, job_title, phone, profile_picture, marital_status, education,
                                father_name, mother_name, present_address, permanent_address, blood_group,
                                emergency_contact_name, emergency_contact_number, nid_number, gender, date_of_birth, monthly_salary, joined_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18::date, $19, $20::date)
         RETURNING id, name, email, job_title, phone, profile_picture, marital_status, education, father_name, mother_name,
                   present_address, permanent_address, blood_group, emergency_contact_name,
                   emergency_contact_number, nid_number, gender, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
                   monthly_salary::float8 AS monthly_salary,
                   to_char(joined_at, 'YYYY-MM-DD') AS joined_at, active, created_at`,
                 [name, email, passwordHash, jobTitle, phone, profilePicture, maritalStatus, education, fatherName, motherName,
         presentAddress, permanentAddress, bloodGroup, emergencyContactName, emergencyContactNumber,
         nidNumber, gender, dateOfBirth || null, monthlySalary, joinedAt]
      );
      return NextResponse.json(
        { ok: true, employee: mapEmployee(inserted[0]), message: `${name} was added to the team.` },
        { status: 201 }
      );
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new HttpError('A staff member with this login already exists.', 409);
      }
      throw error;
    }
  } catch (error) {
    return handleError(error);
  }
}
