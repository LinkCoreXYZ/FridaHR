import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { syncAdminAccount } from '@/lib/admin-accounts';
import { requireAdminApi } from '@/lib/api-auth';
import { adminEmail, adminName, normalizeEmail, setSessionCookie, type Session } from '@/lib/auth';
import { query } from '@/lib/db';
import { isValidDateStr } from '@/lib/dates';
import { handleError, HttpError, readJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EDUCATION_OPTIONS = ["SSC", "HSC", "Bachelor's", "Master's"];
const BLOOD_GROUP_OPTIONS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const MARITAL_STATUS_OPTIONS = ['Single', 'Married', 'Divorced', 'Widowed'];
const GENDER_OPTIONS = ['Male', 'Female', 'Other'];

type AdminProfileRow = {
  email: string;
  name: string;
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
  password_hash: string | null;
  updated_at: string;
};

function mapProfile(row: AdminProfileRow | null, sessionEmail: string, sessionName: string) {
  return {
    name: row?.name || sessionName || adminName(),
    email: sessionEmail,
    phone: row?.phone || '',
    profilePicture: row?.profile_picture || '',
    maritalStatus: row?.marital_status || '',
    education: row?.education || '',
    fatherName: row?.father_name || '',
    motherName: row?.mother_name || '',
    presentAddress: row?.present_address || '',
    permanentAddress: row?.permanent_address || '',
    bloodGroup: row?.blood_group || '',
    emergencyContactName: row?.emergency_contact_name || '',
    emergencyContactNumber: row?.emergency_contact_number || '',
    nidNumber: row?.nid_number || '',
    gender: row?.gender || '',
    dateOfBirth: row?.date_of_birth || '',
  };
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

function validateDateOfBirth(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError('Choose a valid date of birth.', 400);
  }
  if (!isValidDateStr(value)) throw new HttpError('Choose a valid date of birth.', 400);
  const today = new Date().toISOString().slice(0, 10);
  if (value > today) throw new HttpError('Date of birth cannot be in the future.', 400);
  if (value < '1900-01-01') throw new HttpError('Choose a date of birth from 1900 or later.', 400);
  return value;
}

export async function GET() {
  try {
    const session = await requireAdminApi();
    const email = normalizeEmail(session.email || adminEmail());
    const rows = await query<AdminProfileRow>(
      `SELECT email, name, phone, profile_picture, marital_status, education, father_name, mother_name,
              present_address, permanent_address, blood_group, emergency_contact_name,
              emergency_contact_number, nid_number, gender, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              password_hash, updated_at
       FROM admin_profiles WHERE email = $1`,
      [email]
    );
    return NextResponse.json({ profile: mapProfile(rows[0] || null, email, session.name) });
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireAdminApi();
    const email = normalizeEmail(session.email || adminEmail());
    const body = await readJson<Record<string, unknown>>(request);

    const rows = await query<AdminProfileRow>(
      `SELECT email, name, phone, profile_picture, marital_status, education, father_name, mother_name,
              present_address, permanent_address, blood_group, emergency_contact_name,
              emergency_contact_number, nid_number, gender, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              password_hash, updated_at
       FROM admin_profiles WHERE email = $1`,
      [email]
    );
    const existing = rows[0] || null;

    const currentName = existing?.name || session.name || adminName();
    let name = currentName;
    if (body.name !== undefined) {
      const next = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
      if (next.length < 2) throw new HttpError('Enter your full name.', 400);
      if (next.length > 80) throw new HttpError('Keep your name under 80 characters.', 400);
      name = next;
    }

    let phone = existing?.phone || '';
    if (body.phone !== undefined) {
      const next = typeof body.phone === 'string' ? body.phone.trim() : '';
      if (next.length > 40) throw new HttpError('Keep the phone number under 40 characters.', 400);
      phone = next;
    }

    let profilePicture = existing?.profile_picture || '';
    const nextProfilePicture = validateProfilePicture(body.profilePicture);
    if (nextProfilePicture !== undefined) profilePicture = nextProfilePicture;

    let maritalStatus = existing?.marital_status || '';
    const nextMaritalStatus = validateChoice(body.maritalStatus, MARITAL_STATUS_OPTIONS);
    if (nextMaritalStatus !== undefined) maritalStatus = nextMaritalStatus;

    let education = existing?.education || '';
    const nextEducation = validateChoice(body.education, EDUCATION_OPTIONS);
    if (nextEducation !== undefined) education = nextEducation;

    let fatherName = existing?.father_name || '';
    const nextFatherName = validateText(body.fatherName, 'the father’s name', 80);
    if (nextFatherName !== undefined) fatherName = nextFatherName;

    let motherName = existing?.mother_name || '';
    const nextMotherName = validateText(body.motherName, 'the mother’s name', 80);
    if (nextMotherName !== undefined) motherName = nextMotherName;

    let presentAddress = existing?.present_address || '';
    const nextPresentAddress = validateText(body.presentAddress, 'the present address', 300);
    if (nextPresentAddress !== undefined) presentAddress = nextPresentAddress;

    let permanentAddress = existing?.permanent_address || '';
    const nextPermanentAddress = validateText(body.permanentAddress, 'the permanent address', 300);
    if (nextPermanentAddress !== undefined) permanentAddress = nextPermanentAddress;

    let bloodGroup = existing?.blood_group || '';
    const nextBloodGroup = validateChoice(body.bloodGroup, BLOOD_GROUP_OPTIONS);
    if (nextBloodGroup !== undefined) bloodGroup = nextBloodGroup;

    let emergencyContactName = existing?.emergency_contact_name || '';
    const nextEmergencyContactName = validateText(body.emergencyContactName, 'the emergency contact name', 80);
    if (nextEmergencyContactName !== undefined) emergencyContactName = nextEmergencyContactName;

    let emergencyContactNumber = existing?.emergency_contact_number || '';
    const nextEmergencyContactNumber = validateText(body.emergencyContactNumber, 'the emergency contact number', 40);
    if (nextEmergencyContactNumber !== undefined) emergencyContactNumber = nextEmergencyContactNumber;

    let nidNumber = existing?.nid_number || '';
    const nextNidNumber = validateText(body.nidNumber, 'the NID number', 40);
    if (nextNidNumber !== undefined) nidNumber = nextNidNumber;

    let dateOfBirth = existing?.date_of_birth || null;
    const nextDateOfBirth = validateDateOfBirth(body.dateOfBirth);
    if (nextDateOfBirth !== undefined) dateOfBirth = nextDateOfBirth;

    let gender = existing?.gender || '';
    const nextGender = validateChoice(body.gender, GENDER_OPTIONS);
    if (nextGender !== undefined) gender = nextGender;

    let passwordHash = existing?.password_hash || null;
    let passwordChanged = false;
    if (body.password !== undefined && body.password !== null && body.password !== '') {
      const password = String(body.password);
      if (password.length < 8) throw new HttpError('Password must have at least 8 characters.', 400);
      if (password.length > 72) throw new HttpError('Password must be 72 characters or fewer.', 400);
      passwordHash = await bcrypt.hash(password, 10);
      passwordChanged = true;
    }

    await query(
      `INSERT INTO admin_profiles (email, name, phone, profile_picture, marital_status, education, father_name, mother_name,
        present_address, permanent_address, blood_group, emergency_contact_name, emergency_contact_number,
        nid_number, gender, date_of_birth, password_hash, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW())
       ON CONFLICT (email) DO UPDATE SET
        name = EXCLUDED.name,
        phone = EXCLUDED.phone,
        profile_picture = EXCLUDED.profile_picture,
        marital_status = EXCLUDED.marital_status,
        education = EXCLUDED.education,
        father_name = EXCLUDED.father_name,
        mother_name = EXCLUDED.mother_name,
        present_address = EXCLUDED.present_address,
        permanent_address = EXCLUDED.permanent_address,
        blood_group = EXCLUDED.blood_group,
        emergency_contact_name = EXCLUDED.emergency_contact_name,
        emergency_contact_number = EXCLUDED.emergency_contact_number,
        nid_number = EXCLUDED.nid_number,
        gender = EXCLUDED.gender,
        date_of_birth = EXCLUDED.date_of_birth,
        password_hash = EXCLUDED.password_hash,
        updated_at = NOW()`,
      [email, name, phone, profilePicture, maritalStatus, education, fatherName, motherName, presentAddress,
       permanentAddress, bloodGroup, emergencyContactName, emergencyContactNumber, nidNumber, gender, dateOfBirth, passwordHash]
    );

    // Keep admins added inside the app in sync with the profile.
    await syncAdminAccount(email, {
      name,
      passwordHash: passwordChanged ? passwordHash : null,
    });

    if (name !== currentName) {
      const newSession: Session = {
        role: 'admin',
        id: session.id,
        email: session.email,
        name,
      };
      await setSessionCookie(newSession);
    }

    const updated = await query<AdminProfileRow>(
      `SELECT email, name, phone, profile_picture, marital_status, education, father_name, mother_name,
              present_address, permanent_address, blood_group, emergency_contact_name,
              emergency_contact_number, nid_number, gender, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              password_hash, updated_at
       FROM admin_profiles WHERE email = $1`,
      [email]
    );

    return NextResponse.json({
      ok: true,
      profile: mapProfile(updated[0], email, name),
      message: 'Your profile was updated.',
    });
  } catch (error) {
    return handleError(error);
  }
}
