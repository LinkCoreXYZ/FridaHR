import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/api-auth';
import { query } from '@/lib/db';
import { isValidDateStr, todayInTz } from '@/lib/dates';
import { handleError, HttpError, parseId, readJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type StaffPatchBody = {
  name?: unknown;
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
  active?: unknown;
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

const EDUCATION_OPTIONS = ["SSC", "HSC", "Bachelor's", "Master's"];
const BLOOD_GROUP_OPTIONS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const MARITAL_STATUS_OPTIONS = ['Single', 'Married', 'Divorced', 'Widowed'];
const GENDER_OPTIONS = ['Male', 'Female', 'Other'];

function validateDateOfBirth(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError('Choose a valid date of birth.', 400);
  }
  if (!isValidDateStr(value)) throw new HttpError('Choose a valid date of birth.', 400);
  const today = todayInTz();
  if (value > today) throw new HttpError('Date of birth cannot be in the future.', 400);
  if (value < '1900-01-01') throw new HttpError('Choose a date of birth from 1900 or later.', 400);
  return value;
}

function validateProfilePicture(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return '';
  const picture = String(value);
  if (!picture.startsWith('data:image/') || !picture.includes(';base64,')) {
    throw new HttpError('Choose a valid profile picture.', 400);
  }
  if (picture.length > 2_000_000) {
    throw new HttpError('Profile picture must be smaller than 1.5 MB.', 400);
  }
  return picture;
}

function validateChoice(value: unknown, options: string[]): string | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return '';
  const choice = String(value).trim();
  if (!options.includes(choice)) throw new HttpError('Choose a valid option.', 400);
  return choice;
}

function validateText(value: unknown, label: string, maxLength: number): string | undefined {
  if (value === undefined) return undefined;
  if (value === null) return '';
  const text = String(value).trim().replace(/\s+/g, ' ');
  if (text.length > maxLength) throw new HttpError(`Keep ${label} under ${maxLength} characters.`, 400);
  return text;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminApi();
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const body = await readJson<StaffPatchBody>(request);
    const today = todayInTz();

    const existingRows = await query<EmployeeDbRow>(
      `SELECT id, name, email, job_title, phone, profile_picture, marital_status, education, father_name, mother_name,
              present_address, permanent_address, blood_group, emergency_contact_name,
              emergency_contact_number, nid_number, gender, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              monthly_salary::float8 AS monthly_salary,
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

    let profilePicture = existing.profile_picture;
    const nextProfilePicture = validateProfilePicture(body.profilePicture);
    if (nextProfilePicture !== undefined) profilePicture = nextProfilePicture;

    let maritalStatus = existing.marital_status;
    const nextMaritalStatus = validateChoice(body.maritalStatus, MARITAL_STATUS_OPTIONS);
    if (nextMaritalStatus !== undefined) maritalStatus = nextMaritalStatus;

    let education = existing.education;
    const nextEducation = validateChoice(body.education, EDUCATION_OPTIONS);
    if (nextEducation !== undefined) education = nextEducation;

    let fatherName = existing.father_name;
    const nextFatherName = validateText(body.fatherName, 'the father’s name', 80);
    if (nextFatherName !== undefined) fatherName = nextFatherName;

    let motherName = existing.mother_name;
    const nextMotherName = validateText(body.motherName, 'the mother’s name', 80);
    if (nextMotherName !== undefined) motherName = nextMotherName;

    let presentAddress = existing.present_address;
    const nextPresentAddress = validateText(body.presentAddress, 'the present address', 300);
    if (nextPresentAddress !== undefined) presentAddress = nextPresentAddress;

    let permanentAddress = existing.permanent_address;
    const nextPermanentAddress = validateText(body.permanentAddress, 'the permanent address', 300);
    if (nextPermanentAddress !== undefined) permanentAddress = nextPermanentAddress;

    let bloodGroup = existing.blood_group;
    const nextBloodGroup = validateChoice(body.bloodGroup, BLOOD_GROUP_OPTIONS);
    if (nextBloodGroup !== undefined) bloodGroup = nextBloodGroup;

    let emergencyContactName = existing.emergency_contact_name;
    const nextEmergencyContactName = validateText(body.emergencyContactName, 'the emergency contact name', 80);
    if (nextEmergencyContactName !== undefined) emergencyContactName = nextEmergencyContactName;

    let emergencyContactNumber = existing.emergency_contact_number;
    const nextEmergencyContactNumber = validateText(body.emergencyContactNumber, 'the emergency contact number', 40);
    if (nextEmergencyContactNumber !== undefined) emergencyContactNumber = nextEmergencyContactNumber;

    let nidNumber = existing.nid_number;
    const nextNidNumber = validateText(body.nidNumber, 'the NID number', 40);
    if (nextNidNumber !== undefined) nidNumber = nextNidNumber;

    let dateOfBirth = existing.date_of_birth;
    const nextDateOfBirth = validateDateOfBirth(body.dateOfBirth);
    if (nextDateOfBirth !== undefined) dateOfBirth = nextDateOfBirth;

    let gender = existing.gender;
    const nextGender = validateChoice(body.gender, GENDER_OPTIONS);
    if (nextGender !== undefined) gender = nextGender;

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
       SET name = $2, job_title = $3, phone = $4, profile_picture = $5, marital_status = $6, education = $7,
           father_name = $8, mother_name = $9, present_address = $10, permanent_address = $11,
           blood_group = $12, emergency_contact_name = $13, emergency_contact_number = $14,
           nid_number = $15, gender = $16, date_of_birth = $17::date, monthly_salary = $18, joined_at = $19::date,
           active = $20, password_hash = COALESCE($21, password_hash), updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, email, job_title, phone, profile_picture, marital_status, education, father_name, mother_name,
                 present_address, permanent_address, blood_group, emergency_contact_name,
                 emergency_contact_number, nid_number, gender, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
                 monthly_salary::float8 AS monthly_salary,
                 to_char(joined_at, 'YYYY-MM-DD') AS joined_at, active, created_at`,
      [id, name, jobTitle, phone, profilePicture, maritalStatus, education, fatherName, motherName, presentAddress,
       permanentAddress, bloodGroup, emergencyContactName, emergencyContactNumber, nidNumber,
       gender, dateOfBirth, monthlySalary, joinedAt, active, passwordHash]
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

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminApi();
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const rows = await query<{ name: string }>('SELECT name FROM employees WHERE id = $1', [id]);
    const employee = rows[0];
    if (!employee) throw new HttpError('That staff member was not found.', 404);
    await query('DELETE FROM employees WHERE id = $1', [id]);
    return NextResponse.json({ ok: true, message: `${employee.name} was deleted.` });
  } catch (error) {
    return handleError(error);
  }
}
