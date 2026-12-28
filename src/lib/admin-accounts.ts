import { query } from '@/lib/db';

type AdminAccountGlobal = typeof globalThis & {
  __fridaAdminsSchema?: Promise<void>;
};

const accountGlobal = globalThis as AdminAccountGlobal;

// Admins added inside the app live here. The primary admin still comes from
// ADMIN_EMAIL / ADMIN_PASSWORD in the environment.
const ADMINS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS admins (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

function cleanEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function ensureAdminsSchema(): Promise<void> {
  if (!accountGlobal.__fridaAdminsSchema) {
    accountGlobal.__fridaAdminsSchema = (async () => {
      await query(ADMINS_SCHEMA_SQL);
    })().catch((error) => {
      accountGlobal.__fridaAdminsSchema = undefined;
      throw error;
    });
  }
  await accountGlobal.__fridaAdminsSchema;
}

export type AdminAccountRow = {
  id: number;
  email: string;
  name: string;
  password_hash: string;
  active: boolean;
};

export type AdminAccountListItem = {
  id: number;
  name: string;
  email: string;
  active: boolean;
  createdAt: string | null;
  image: string | null;
};

export async function findAdminAccount(email: string): Promise<AdminAccountRow | null> {
  await ensureAdminsSchema();
  const rows = await query<AdminAccountRow>(
    'SELECT id, email, name, password_hash, active FROM admins WHERE email = $1',
    [cleanEmail(email)]
  );
  return rows[0] || null;
}

export async function getAdminAccountById(id: number): Promise<AdminAccountRow | null> {
  await ensureAdminsSchema();
  const rows = await query<AdminAccountRow>(
    'SELECT id, email, name, password_hash, active FROM admins WHERE id = $1',
    [id]
  );
  return rows[0] || null;
}

export async function isActiveAdminAccount(email: string): Promise<boolean> {
  const account = await findAdminAccount(email);
  return Boolean(account?.active);
}

export async function listAdminAccounts(): Promise<AdminAccountListItem[]> {
  await ensureAdminsSchema();
  const rows = await query<{
    id: number;
    name: string;
    email: string;
    active: boolean;
    created_at: string | null;
    profile_picture: string | null;
  }>(
    `SELECT a.id, COALESCE(NULLIF(p.name, ''), a.name) AS name, a.email, a.active,
            to_char(a.created_at, 'YYYY-MM-DD') AS created_at,
            NULLIF(p.profile_picture, '') AS profile_picture
     FROM admins a
     LEFT JOIN admin_profiles p ON p.email = a.email
     ORDER BY a.created_at ASC, a.id ASC`
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    active: row.active,
    createdAt: row.created_at,
    image: row.profile_picture,
  }));
}

export async function createAdminAccount(input: {
  name: string;
  email: string;
  passwordHash: string;
}): Promise<AdminAccountListItem> {
  await ensureAdminsSchema();
  const rows = await query<{
    id: number;
    name: string;
    email: string;
    active: boolean;
    created_at: string;
  }>(
    `INSERT INTO admins (email, name, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, name, email, active, to_char(created_at, 'YYYY-MM-DD') AS created_at`,
    [cleanEmail(input.email), input.name, input.passwordHash]
  );
  const row = rows[0];
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    active: row.active,
    createdAt: row.created_at,
    image: null,
  };
}

export async function deleteAdminAccount(id: number): Promise<boolean> {
  await ensureAdminsSchema();
  const rows = await query<{ id: number }>('DELETE FROM admins WHERE id = $1 RETURNING id', [id]);
  return rows.length > 0;
}

export async function syncAdminAccount(
  email: string,
  updates: { name: string; passwordHash: string | null }
): Promise<void> {
  await ensureAdminsSchema();
  await query(
    `UPDATE admins
     SET name = $2, password_hash = COALESCE($3, password_hash), updated_at = NOW()
     WHERE email = $1`,
    [cleanEmail(email), updates.name, updates.passwordHash]
  );
}
