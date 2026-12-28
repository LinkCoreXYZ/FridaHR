import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { requireAdminPage } from '@/lib/auth';
import { adminEmail, normalizeEmail } from '@/lib/auth';
import { query } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await requireAdminPage();
  const email = normalizeEmail(session.email || adminEmail());
  let image: string | null = null;
  let name = session.name || 'Admin';
  try {
    const rows = await query<{ name: string; profile_picture: string }>(
      'SELECT name, profile_picture FROM admin_profiles WHERE email = $1',
      [email]
    );
    if (rows[0]) {
      if (rows[0].name) name = rows[0].name;
      image = rows[0].profile_picture || null;
    }
  } catch {
    // Fall back to session values if the profile table is unavailable.
  }
  return (
    <AppShell role="admin" user={{ name, email: session.email, id: null, image }}>
      {children}
    </AppShell>
  );
}
